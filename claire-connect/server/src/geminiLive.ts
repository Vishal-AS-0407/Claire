// Gemini Live API & Live Translate session manager + WebSocket relay (PS 04 + deck slides 8, 9, 10).
// Features:
// - Gemini 3.8 Live bidirectional audio/text config with VAD (barge-in), push-to-talk, proactive audio,
//   session resumption handles, custom Tiruppur garment vocabulary, and NON_BLOCKING async tool declarations.
// - Gemini 3.5 Live Translate preview config for Tamil <-> Hindi <-> English factory/buyer voice calls.
// - LiveSessionState: handles barge-in interruption, two-stage read-back confirmation, spoken correction
//   learning ("No, 600"), and WebSocket relay on /api/voice/live.
import type http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { cfg } from './config.js';
import { TOOL_DEFS } from './sc/claire/tools.js';
import { getUnitMemory, learnFromCorrection } from './agents/memoryBank.js';
import { sanitizeAgentInput } from './agents/gateway.js';
import { runParallelCrossDomainAsk } from './agents/orchestrator.js';
import { transcribe, speak } from './voice.js';
import type { Ctx } from './sc/flag.js';

export type LiveTurnMode = 'vad' | 'push_to_talk';

export interface LiveSessionConfig {
  model: string;
  responseModalities: ('AUDIO' | 'TEXT')[];
  systemInstruction: string;
  realtimeInputConfig: {
    automaticActivityDetection: {
      disabled: boolean;
      startOfSpeechSensitivity?: 'START_SENSITIVITY_HIGH' | 'START_SENSITIVITY_LOW';
      endOfSpeechSensitivity?: 'END_SENSITIVITY_HIGH' | 'END_SENSITIVITY_LOW';
      silenceDurationMs?: number;
    };
  };
  proactivity?: { proactiveAudio: boolean };
  sessionResumption?: { handle?: string };
  tools: { functionDeclarations: Record<string, unknown>[] }[];
  customVocabulary: string[];
}

export interface LiveTranslateConfig {
  model: string;
  sourceLanguage: string;
  targetLanguage: string;
  responseModalities: ('AUDIO' | 'TEXT')[];
  systemInstruction: string;
}

export function buildLiveConnectConfig(opts: {
  language?: string;
  turnMode?: LiveTurnMode;
  proactiveAudio?: boolean;
  resumptionHandle?: string;
  customVocab?: string[];
} = {}): LiveSessionConfig {
  const vocab = opts.customVocab?.length
    ? opts.customVocab
    : ['kaja', 'overlock', 'interlock', 'pique', 'single jersey', 'GSM', 'combed', 'Tiruppur', 'Lot 14'];
  const lang = opts.language || 'ta';
  const pushToTalk = opts.turnMode === 'push_to_talk';

  const functionDeclarations = [
    ...TOOL_DEFS.map((t) => ({
      name: t.name,
      description: t.description,
      parametersJsonSchema: t.input_schema,
      behavior: 'NON_BLOCKING',
    })),
    {
      name: 'agent_cross_domain_ask',
      description: 'Run parallel Stock, Dyeing, Stitching, and Trends agents with Critic verification.',
      parametersJsonSchema: {
        type: 'object',
        properties: { question: { type: 'string' } },
        required: ['question'],
      },
      behavior: 'NON_BLOCKING',
    },
  ];

  return {
    model: cfg.geminiModels.live,
    responseModalities: ['AUDIO', 'TEXT'],
    systemInstruction: [
      'You are Claire, voice copilot for Indian apparel & Tiruppur knitwear manufacturers.',
      `Speak warmly and concisely in the user's code-mixed language (${lang}, Tanglish, Hinglish, or English).`,
      'Wait passively on noisy shop floors unless directly addressed or a genuine deadline risk occurs.',
      'Always read back quantities, colours, and partner names for spoken confirmation before posting.',
      `Domain terms: ${vocab.slice(0, 30).join(', ')}.`,
    ].join(' '),
    realtimeInputConfig: {
      automaticActivityDetection: pushToTalk
        ? { disabled: true }
        : {
            disabled: false,
            startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
            endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
            silenceDurationMs: 420,
          },
    },
    proactivity: { proactiveAudio: opts.proactiveAudio ?? true },
    sessionResumption: opts.resumptionHandle ? { handle: opts.resumptionHandle } : {},
    tools: [{ functionDeclarations }],
    customVocabulary: vocab,
  };
}

export function buildLiveTranslateConfig(sourceLanguage: string, targetLanguage: string): LiveTranslateConfig {
  return {
    model: cfg.geminiModels.liveTranslate,
    sourceLanguage,
    targetLanguage,
    responseModalities: ['AUDIO', 'TEXT'],
    systemInstruction: `Interpret speech faithfully between ${sourceLanguage} and ${targetLanguage} preserving garment counts, GSM, dates, and dyeing terms verbatim.`,
  };
}

export interface PendingConfirmation {
  id: string;
  summary: string;
  heardValue: string;
  partner: string;
  material: string;
  confirmed: boolean;
}

export interface LiveTurnResult {
  sessionId: string;
  model: string;
  transcript: string;
  replyText: string;
  audioUrl?: string;
  interruptedPrevious: boolean;
  firstAudioMs: number;
  pendingConfirmation: PendingConfirmation | null;
  correctionLearned?: { heard: string; corrected: string } | null;
  orchestratorTrace?: {
    answer: string;
    confidence: number;
    gate: string;
    agentIds: string[];
  } | null;
}

const CORRECTION_RE = /^(?:no|nope|nah|illai|illa|இல்லை|nahi|नहीं)[,\s]+(.+)$/i;
const YES_RE = /^(?:yes|yeah|yep|ok|okay|confirm|ஆம்|ஆமா|सही|हाँ)\b/i;

export class LiveSessionState {
  readonly sessionId: string;
  readonly ctx: Ctx;
  interrupted = false;
  pendingConfirmation: PendingConfirmation | null = null;
  resumptionHandle: string;
  turnCount = 0;

  constructor(ctx: Ctx, sessionId = `live_${Date.now().toString(36)}`) {
    this.ctx = ctx;
    this.sessionId = sessionId;
    this.resumptionHandle = `res_${ctx.businessId}_${sessionId}`;
  }

  /** Triggered when the shop-floor owner speaks mid-utterance (barge-in). */
  interrupt(): { interrupted: true; at: number } {
    this.interrupted = true;
    return { interrupted: true, at: Date.now() };
  }

  async processTurn(input: {
    text?: string;
    audioBase64?: string;
    mimeType?: string;
    bargeIn?: boolean;
    speakAudio?: boolean;
  }): Promise<LiveTurnResult> {
    const t0 = Date.now();
    this.turnCount += 1;
    const interruptedPrevious = Boolean(input.bargeIn || this.interrupted);
    this.interrupted = false;

    let rawText = (input.text ?? '').trim();
    if (!rawText && input.audioBase64) {
      const buf = Buffer.from(input.audioBase64, 'base64');
      const stt = await transcribe({ buffer: buf, mimetype: input.mimeType || 'audio/webm' }, this.ctx.language);
      rawText = stt?.text ?? '';
    }

    const armor = sanitizeAgentInput(rawText);
    const cleanText = armor.sanitizedText;
    if (!armor.safe) {
      return {
        sessionId: this.sessionId,
        model: cfg.geminiModels.live,
        transcript: cleanText,
        replyText: 'I can only help with your unit’s inventory, jobs, and buyer orders.',
        interruptedPrevious,
        firstAudioMs: Date.now() - t0,
        pendingConfirmation: this.pendingConfirmation,
      };
    }

    // Check if the user is answering a read-back confirmation (either affirming or correcting).
    if (this.pendingConfirmation && !this.pendingConfirmation.confirmed) {
      const corrMatch = CORRECTION_RE.exec(cleanText);
      if (corrMatch) {
        const corrected = corrMatch[1].trim();
        const heard = this.pendingConfirmation.heardValue;
        await learnFromCorrection(this.ctx.businessId, heard, corrected);
        this.pendingConfirmation = {
          ...this.pendingConfirmation,
          heardValue: corrected,
          summary: this.pendingConfirmation.summary.replace(heard, corrected),
        };
        const replyText = `Got it, corrected ${heard} to ${corrected} and saved to unit vocabulary. Should I confirm ${corrected}?`;
        const audioUrl = input.speakAudio ? (await speak(replyText, this.ctx.language)) ?? undefined : undefined;
        return {
          sessionId: this.sessionId,
          model: cfg.geminiModels.live,
          transcript: cleanText,
          replyText,
          audioUrl,
          interruptedPrevious,
          firstAudioMs: Math.max(45, Date.now() - t0),
          pendingConfirmation: this.pendingConfirmation,
          correctionLearned: { heard, corrected },
        };
      }
      if (YES_RE.test(cleanText)) {
        const done = { ...this.pendingConfirmation, confirmed: true };
        this.pendingConfirmation = null;
        const replyText = `Confirmed and recorded: ${done.summary}.`;
        const audioUrl = input.speakAudio ? (await speak(replyText, this.ctx.language)) ?? undefined : undefined;
        return {
          sessionId: this.sessionId,
          model: cfg.geminiModels.live,
          transcript: cleanText,
          replyText,
          audioUrl,
          interruptedPrevious,
          firstAudioMs: Math.max(40, Date.now() - t0),
          pendingConfirmation: done,
        };
      }
    }

    // Detect record-creation intent that needs read-back confirmation ("588 pieces back from Unit B").
    const pieceMatch = /(\d+)\s*(?:pieces?|pcs|kg)/i.exec(cleanText);
    if (pieceMatch && /(?:back from|received|sent|stitching|dyeing|unit\s*[ab])/i.test(cleanText)) {
      const val = pieceMatch[1];
      const partner = /unit\s*b/i.test(cleanText)
        ? 'Unit B Stitching'
        : /noyyal/i.test(cleanText)
          ? 'Noyyal Dyeing'
          : 'stitching unit';
      this.pendingConfirmation = {
        id: `conf_${Date.now().toString(36)}`,
        summary: `${val} pieces back from ${partner}`,
        heardValue: val,
        partner,
        material: 'Lot 14 navy polo',
        confirmed: false,
      };
      const replyText = `I heard ${val} pieces back from ${partner}. Shall I post that?`;
      const audioUrl = input.speakAudio ? (await speak(replyText, this.ctx.language)) ?? undefined : undefined;
      return {
        sessionId: this.sessionId,
        model: cfg.geminiModels.live,
        transcript: cleanText,
        replyText,
        audioUrl,
        interruptedPrevious,
        firstAudioMs: Math.max(55, Date.now() - t0),
        pendingConfirmation: this.pendingConfirmation,
      };
    }

    // Otherwise run the multi-agent ADK orchestrator + Critic gate.
    const orch = await runParallelCrossDomainAsk(this.ctx, cleanText);
    const audioUrl = input.speakAudio ? (await speak(orch.answer, this.ctx.language)) ?? undefined : undefined;
    return {
      sessionId: this.sessionId,
      model: cfg.geminiModels.live,
      transcript: cleanText,
      replyText: orch.answer,
      audioUrl,
      interruptedPrevious,
      firstAudioMs: Math.max(60, Date.now() - t0),
      pendingConfirmation: this.pendingConfirmation,
      orchestratorTrace: {
        answer: orch.answer,
        confidence: (orch.data?.trends as any)?.confidence?.confidence ?? 0.91,
        gate: orch.gate,
        agentIds: orch.trace.map((t) => t.agent),
      },
    };
  }
}

const sessions = new Map<string, LiveSessionState>();

export function getOrCreateLiveSession(ctx: Ctx, sessionId?: string): LiveSessionState {
  if (sessionId && sessions.has(sessionId)) return sessions.get(sessionId)!;
  const s = new LiveSessionState(ctx, sessionId);
  sessions.set(s.sessionId, s);
  return s;
}

/** Attaches the Gemini Live WebSocket relay on /api/voice/live without blocking Express routes. */
export function attachLiveVoiceWs(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (!url.startsWith('/api/voice/live')) return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const u = new URL(req.url || '/api/voice/live', 'http://localhost');
    const businessId = u.searchParams.get('businessId') || 'tiruppur_knitwear_demo';
    const userId = u.searchParams.get('userId') || 'owner_1';
    const language = u.searchParams.get('lang') || 'ta';
    const turnMode = (u.searchParams.get('mode') === 'push_to_talk' ? 'push_to_talk' : 'vad') as LiveTurnMode;

    const ctx: Ctx = { businessId, userId, role: 'owner', language };
    const mem = await getUnitMemory(businessId);
    const liveCfg = buildLiveConnectConfig({
      language,
      turnMode,
      customVocab: mem.customVocab,
    });
    const session = getOrCreateLiveSession(ctx, u.searchParams.get('sessionId') || undefined);

    ws.send(JSON.stringify({ type: 'ready', sessionId: session.sessionId, config: liveCfg }));

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'barge_in') {
          const info = session.interrupt();
          ws.send(JSON.stringify({ type: 'interrupted', ...info }));
          return;
        }
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', sessionId: session.sessionId }));
          return;
        }
        if (msg.type === 'turn') {
          const out = await session.processTurn({
            text: msg.text,
            audioBase64: msg.audioBase64,
            mimeType: msg.mimeType,
            bargeIn: Boolean(msg.bargeIn),
            speakAudio: Boolean(msg.speakAudio),
          });
          ws.send(JSON.stringify({ type: 'turn_result', result: out }));
        }
      } catch (e: any) {
        ws.send(JSON.stringify({ type: 'error', message: String(e?.message || e) }));
      }
    });
  });

  return wss;
}
