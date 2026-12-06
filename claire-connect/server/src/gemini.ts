// Google Gemini client (@google/genai) with pacing, daily budget, caching, Search grounding,
// structured JSON outputs, native function calling, Gemini Embedding 2, and Nano Banana 2.1 image editing.
import crypto from 'node:crypto';
import { GoogleGenAI, FunctionCallingConfigMode, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import { z } from 'zod';
import { cfg } from './config.js';
import { col } from './db/index.js';

export type GeminiModelRole = 'fast' | 'reasoning' | 'tts' | 'embedding' | 'image';

export function modelFor(role: GeminiModelRole): string {
  return cfg.geminiModels[role];
}

export const geminiEnabled = () => Boolean(cfg.geminiKey || testClientOverride);

export interface GeminiClientLike {
  models: {
    generateContent(params: any): Promise<any>;
    embedContent(params: any): Promise<any>;
  };
}

let realClient: GoogleGenAI | null = null;
let testClientOverride: GeminiClientLike | null = null;

/** Test hook: injects a deterministic mock Gemini client for offline unit tests. */
export function setGeminiClientForTest(client: GeminiClientLike | null): void {
  testClientOverride = client;
}

export function getGeminiClient(): GeminiClientLike | null {
  if (testClientOverride) return testClientOverride;
  if (!cfg.geminiKey) return null;
  if (!realClient) realClient = new GoogleGenAI({ apiKey: cfg.geminiKey });
  return realClient as unknown as GeminiClientLike;
}

const PER_MINUTE = Number(process.env.GEMINI_RPM || 15);
const PER_DAY = Number(process.env.GEMINI_RPD || 1500);
const DAY_RESERVE = 30;

const starts: number[] = [];
let paceChain: Promise<void> = Promise.resolve();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

function paceSlot(): Promise<void> {
  if (testClientOverride) return Promise.resolve();
  const next = paceChain.then(async () => {
    for (;;) {
      const nowMs = Date.now();
      while (starts.length && nowMs - starts[0] > 60_000) starts.shift();
      if (starts.length < PER_MINUTE) {
        starts.push(nowMs);
        return;
      }
      await sleep(60_000 - (nowMs - starts[0]) + 50);
    }
  });
  paceChain = next.catch(() => undefined);
  return next;
}

let memUsageDay = '';
let memUsageCount = 0;

async function takeDailyBudget(bucket = 'gemini'): Promise<boolean> {
  if (testClientOverride) return true;
  const d = today();
  if (memUsageDay !== d) {
    memUsageDay = d;
    memUsageCount = 0;
  }
  try {
    const r = await col('kv').findOneAndUpdate(
      { _id: `${bucket}:${d}` } as any,
      { $inc: { n: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return (r?.n ?? 1) <= PER_DAY - DAY_RESERVE;
  } catch {
    // Allow running unit tests or standalone mode when MongoDB is not connected.
    memUsageCount += 1;
    return memUsageCount <= PER_DAY - DAY_RESERVE;
  }
}

export async function usageToday(): Promise<{ used: number; limit: number }> {
  const d = today();
  try {
    const r = await col('kv').findOne({ _id: `gemini:${d}` } as any);
    return { used: r?.n ?? 0, limit: PER_DAY };
  } catch {
    return { used: memUsageDay === d ? memUsageCount : 0, limit: PER_DAY };
  }
}

const memCache = new Map<string, unknown>();

async function cacheGet(k: string): Promise<unknown> {
  if (memCache.has(k)) return memCache.get(k);
  try {
    const r = await col('llm_cache').findOne({ _id: k } as any);
    if (r) memCache.set(k, r.v);
    return r?.v;
  } catch {
    return undefined;
  }
}

async function cachePut(k: string, v: unknown): Promise<void> {
  memCache.set(k, v);
  try {
    await col('llm_cache').updateOne({ _id: k } as any, { $set: { v, at: Date.now() } }, { upsert: true });
  } catch {
    // Ignore when DB is absent (unit tests / local preview).
  }
}

export function clearGeminiCacheForTest(): void {
  memCache.clear();
}

export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const js: any = z.toJSONSchema(schema, { target: 'draft-7' });
  delete js.$schema;
  return js;
}

export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/g, '').trim();
  const start = cleaned.search(/[{[]/);
  if (start < 0) return null;
  for (let end = cleaned.length; end > start; end--) {
    try {
      return JSON.parse(cleaned.slice(start, end));
    } catch {
      /* keep shrinking */
    }
  }
  return null;
}

/** Converts legacy OpenAI-style multimodal arrays or plain strings into Gemini Content parts. */
export function toGeminiParts(input: string | any[]): Part[] {
  if (typeof input === 'string') return [{ text: input }];
  const parts: Part[] = [];
  for (const item of input) {
    if (!item) continue;
    if (typeof item === 'string') {
      parts.push({ text: item });
    } else if (item.inlineData) {
      parts.push({ inlineData: item.inlineData });
    } else if (item.type === 'text' && typeof item.text === 'string') {
      parts.push({ text: item.text });
    } else if (item.type === 'image_url' && item.image_url?.url) {
      const m = /^data:([^;]+);base64,(.+)$/.exec(String(item.image_url.url));
      if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
    }
  }
  return parts.length ? parts : [{ text: '' }];
}

function isRetryable(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? '');
  const status = Number((err as any)?.status ?? (err as any)?.code ?? 0);
  return status === 429 || status >= 500 || /\b(429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE)\b/i.test(msg);
}

async function withRetries<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await paceSlot();
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryable(err) || attempt === maxAttempts - 1 || testClientOverride) throw err;
      await sleep(1000 * 2 ** attempt + Math.random() * 400);
    }
  }
  throw lastErr;
}

function candidateText(res: any): string {
  if (typeof res?.text === 'string' && res.text) return res.text;
  const parts = res?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p: any) => p?.text ?? '').join('').trim();
}

function isSafetyStop(res: any): boolean {
  const r = res?.candidates?.[0]?.finishReason;
  return r === 'SAFETY' || r === 'RECITATION' || r === 'PROHIBITED_CONTENT' || r === 'BLOCKLIST';
}

export async function geminiObject<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  system: string;
  user: string | any[];
  role?: 'fast' | 'reasoning';
  maxTokens?: number;
  temperature?: number;
  cache?: boolean;
  googleSearch?: boolean;
  accept?: (value: z.infer<T>) => boolean;
}): Promise<z.infer<T> | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const modelChain = opts.role === 'reasoning'
    ? [modelFor('reasoning'), modelFor('fast')]
    : [modelFor('fast'), modelFor('reasoning')];
  const primaryModel = modelChain[0];

  const cacheKey = opts.cache === false
    ? null
    : crypto.createHash('sha1').update(JSON.stringify([primaryModel, opts.name, opts.system, opts.user])).digest('hex');

  if (cacheKey) {
    const hit = await cacheGet(cacheKey);
    if (hit) {
      const ok = opts.schema.safeParse(hit);
      if (ok.success && (!opts.accept || opts.accept(ok.data))) return ok.data;
    }
  }

  if (!(await takeDailyBudget())) {
    console.warn('[gemini] daily budget reached — falling back to deterministic rules');
    return null;
  }

  const jsonSchema = toJsonSchema(opts.schema);
  const contents: Content[] = [{ role: 'user', parts: toGeminiParts(opts.user) }];

  for (const model of [...new Set(modelChain)]) {
    try {
      const res = await withRetries(() =>
        client.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: opts.system,
            temperature: opts.temperature ?? 0.2,
            maxOutputTokens: opts.maxTokens ?? 4000,
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchema,
            ...(opts.googleSearch ? { tools: [{ googleSearch: {} }] } : {}),
          },
        }),
      );
      if (isSafetyStop(res)) {
        console.warn(`[gemini] ${opts.name} (${model}): blocked by safety stop`);
        continue;
      }
      const raw = extractJson(candidateText(res));
      const parsed = opts.schema.safeParse(raw);
      if (parsed.success && (!opts.accept || opts.accept(parsed.data))) {
        if (cacheKey) await cachePut(cacheKey, parsed.data);
        return parsed.data;
      }
      console.warn(`[gemini] ${opts.name} (${model}): schema/accept mismatch`);
    } catch (err) {
      console.warn(`[gemini] ${opts.name} (${model}) failed:`, (err as Error).message);
    }
  }
  return null;
}

export interface GroundedTextResult {
  text: string;
  citations: { title: string; uri: string }[];
}

export async function geminiText(opts: {
  system: string;
  user: string | any[];
  role?: 'fast' | 'reasoning';
  maxTokens?: number;
  temperature?: number;
  googleSearch?: boolean;
}): Promise<GroundedTextResult | null> {
  const client = getGeminiClient();
  if (!client || !(await takeDailyBudget())) return null;

  const model = modelFor(opts.role ?? 'fast');
  try {
    const res = await withRetries(() =>
      client.models.generateContent({
        model,
        contents: [{ role: 'user', parts: toGeminiParts(opts.user) }],
        config: {
          systemInstruction: opts.system,
          temperature: opts.temperature ?? 0.3,
          maxOutputTokens: opts.maxTokens ?? 1500,
          ...(opts.googleSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      }),
    );
    if (isSafetyStop(res)) return null;
    const text = candidateText(res);
    if (!text) return null;
    const chunks = res?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const citations = chunks
      .map((c: any) => ({ title: String(c?.web?.title ?? ''), uri: String(c?.web?.uri ?? '') }))
      .filter((c: { title: string; uri: string }) => c.uri);
    return { text, citations };
  } catch (err) {
    console.warn(`[gemini] text (${model}) failed:`, (err as Error).message);
    return null;
  }
}

export async function geminiFunctionCall(opts: {
  system: string;
  user: string;
  tools: FunctionDeclaration[];
  role?: 'fast' | 'reasoning';
  mode?: 'AUTO' | 'ANY';
  timeoutMs?: number;
}): Promise<{ name: string; args: Record<string, unknown>; model: string; ms: number; outcome: 'ok' | 'no_tool' | 'http' | 'timeout' | 'off' }> {
  const t0 = Date.now();
  const model = modelFor(opts.role ?? 'fast');
  const client = getGeminiClient();
  if (!client) return { name: '', args: {}, model: '-', ms: 0, outcome: 'off' };
  if (!(await takeDailyBudget('sc_llm'))) return { name: '', args: {}, model, ms: Date.now() - t0, outcome: 'off' };

  const ctrl = new AbortController();
  const timer = opts.timeoutMs ? setTimeout(() => ctrl.abort(), opts.timeoutMs) : null;
  try {
    const res = await client.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: opts.user }] }],
      config: {
        systemInstruction: opts.system,
        temperature: 0,
        maxOutputTokens: 512,
        abortSignal: ctrl.signal,
        tools: [{ functionDeclarations: opts.tools }],
        toolConfig: {
          functionCallingConfig: {
            mode: opts.mode === 'ANY' ? FunctionCallingConfigMode.ANY : FunctionCallingConfigMode.AUTO,
          },
        },
      },
    });
    if (isSafetyStop(res)) return { name: '', args: {}, model, ms: Date.now() - t0, outcome: 'no_tool' };
    const calls = res?.functionCalls ?? res?.candidates?.[0]?.content?.parts?.map((p: any) => p?.functionCall).filter(Boolean) ?? [];
    const fc = calls[0];
    if (!fc?.name) return { name: '', args: {}, model, ms: Date.now() - t0, outcome: 'no_tool' };
    return { name: String(fc.name), args: (fc.args ?? {}) as Record<string, unknown>, model, ms: Date.now() - t0, outcome: 'ok' };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError' || err?.name === 'TimeoutError';
    return { name: '', args: {}, model, ms: Date.now() - t0, outcome: isTimeout ? 'timeout' : 'http' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function geminiEmbed(text: string): Promise<number[] | null> {
  const client = getGeminiClient();
  if (!client || !text.trim() || !(await takeDailyBudget())) return null;
  try {
    const res = await withRetries(() =>
      client.models.embedContent({
        model: modelFor('embedding'),
        contents: text.slice(0, 4000),
      }),
    );
    const values = res?.embeddings?.[0]?.values ?? res?.embedding?.values;
    return Array.isArray(values) ? values.map(Number) : null;
  } catch (err) {
    console.warn('[gemini] embedding failed:', (err as Error).message);
    return null;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/** Enhances a raw phone photo of a garment into a clean marketplace listing photo via Nano Banana 2.1. */
export async function geminiEditImage(opts: {
  mediaType: string;
  base64: string;
  prompt: string;
}): Promise<{ base64: string; mimeType: string } | null> {
  const client = getGeminiClient();
  if (!client || !(await takeDailyBudget())) return null;
  try {
    const res = await withRetries(() =>
      client.models.generateContent({
        model: modelFor('image'),
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: opts.mediaType, data: opts.base64 } },
              { text: opts.prompt },
            ],
          },
        ],
        config: {
          responseModalities: ['IMAGE'],
        },
      }),
    );
    const parts = res?.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((p: any) => p?.inlineData?.data);
    if (!img?.inlineData?.data) return null;
    return { base64: img.inlineData.data, mimeType: img.inlineData.mimeType || 'image/png' };
  } catch (err) {
    console.warn('[gemini] image edit failed:', (err as Error).message);
    return null;
  }
}
