// Gemini native function-calling tool picker for personal Claire.
// Tier 1: Gemini 4 Hydrogen (fast); Tier 2: Gemini 4 Carbon (reasoning).
import type { FunctionDeclaration, Schema } from '@google/genai';
import { geminiEnabled, geminiFunctionCall } from '../../gemini.js';
import { SYSTEM_PROMPT, TOOL_DEFS, validateCall, type ToolCall } from './tools.js';

export interface TierResult {
  call: ToolCall | null;
  model: string;
  ms: number;
  outcome: 'ok' | 'no_tool' | 'invalid' | 'http' | 'timeout' | 'budget' | 'off';
}

const DECLARATIONS: FunctionDeclaration[] = TOOL_DEFS.map((t) => ({
  name: t.name,
  description: t.description,
  parametersJsonSchema: t.input_schema as unknown as Schema,
}));

export async function geminiPick(
  text: string,
  opts: { role?: 'fast' | 'reasoning'; budgetMs?: number; extraContext?: string } = {},
): Promise<TierResult> {
  if (!geminiEnabled() || process.env.SC_LLM_OFF === '1') {
    return { call: null, model: '-', ms: 0, outcome: 'off' };
  }
  const system = opts.extraContext ? `${SYSTEM_PROMPT}\n\nUnit context:\n${opts.extraContext}` : SYSTEM_PROMPT;
  const r = await geminiFunctionCall({
    system,
    user: text,
    tools: DECLARATIONS,
    role: opts.role ?? 'fast',
    mode: 'AUTO',
    timeoutMs: opts.budgetMs ?? 4500,
  });
  if (r.outcome !== 'ok') return { call: null, model: r.model, ms: r.ms, outcome: r.outcome };
  const call = validateCall(r.name, r.args);
  return { call, model: r.model, ms: r.ms, outcome: call ? 'ok' : 'invalid' };
}
