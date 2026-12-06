// Critic Agent (devil's advocate on Gemini 4 Hydrogen) + Confidence Gate (deck slide 10 #4, #6).
import { z } from 'zod';
import { geminiEnabled, geminiObject } from '../gemini.js';

export type GateDecision = 'act_and_readback' | 'ask_clarify' | 'send_to_inbox';

export interface CriticInput {
  question: string;
  proposedAction: string;
  confidence: number;
  agreeingSources?: number;
  totalSources?: number;
  expectedQty?: number;
  observedQty?: number;
  hasGroundedEvidence: boolean;
  mathVerifiedInCode: boolean;
}

export interface CriticVerdict {
  approved: boolean;
  gate: GateDecision;
  issues: string[];
  clarifyQuestion?: string;
  inboxReason?: string;
  checkedByModel: boolean;
}

const CriticModelSchema = z.object({
  approved: z.boolean(),
  weakness: z.string().nullable(),
  clarifyQuestion: z.string().nullable(),
});

export function evaluateConfidenceGate(input: {
  confidence: number;
  expectedQty?: number;
  observedQty?: number;
  anomalyNote?: string;
}): GateDecision {
  if (
    input.expectedQty !== undefined &&
    input.observedQty !== undefined &&
    input.expectedQty !== input.observedQty
  ) {
    return 'send_to_inbox';
  }
  if (input.anomalyNote) return 'send_to_inbox';
  if (input.confidence >= 0.75) return 'act_and_readback';
  if (input.confidence >= 0.45) return 'ask_clarify';
  return 'send_to_inbox';
}

export async function runCriticCheck(input: CriticInput): Promise<CriticVerdict> {
  const issues: string[] = [];
  if (!input.hasGroundedEvidence) {
    issues.push('Claim lacks a grounded citation or ledger record.');
  }
  if (!input.mathVerifiedInCode) {
    issues.push('Numeric calculation was not verified by tested code.');
  }
  if (input.totalSources && input.agreeingSources !== undefined && input.agreeingSources < 2) {
    issues.push(`Only ${input.agreeingSources} of ${input.totalSources} sources agree (risk of single-post spike).`);
  }
  if (
    input.expectedQty !== undefined &&
    input.observedQty !== undefined &&
    input.expectedQty !== input.observedQty
  ) {
    issues.push(`Quantity mismatch: expected ${input.expectedQty}, observed ${input.observedQty}.`);
  }

  let checkedByModel = false;
  let modelClarify: string | undefined;
  if (geminiEnabled() && !issues.length) {
    const review = await geminiObject({
      schema: CriticModelSchema,
      name: 'critic_devils_advocate',
      role: 'fast',
      system: `You are CLAIRE's Critic agent (devil's advocate). Challenge the proposed answer before the garment unit owner hears it: check if it rests on a single viral post, ungrounded number, or missing size/lot detail.`,
      user: JSON.stringify({
        question: input.question,
        proposedAction: input.proposedAction,
        confidence: input.confidence,
        agreeingSources: input.agreeingSources,
        totalSources: input.totalSources,
      }),
      maxTokens: 256,
    });
    if (review) {
      checkedByModel = true;
      if (!review.approved && review.weakness) {
        issues.push(review.weakness);
        modelClarify = review.clarifyQuestion ?? undefined;
      }
    }
  }

  const hasMismatch =
    input.expectedQty !== undefined &&
    input.observedQty !== undefined &&
    input.expectedQty !== input.observedQty;

  const gate = evaluateConfidenceGate({
    confidence: issues.length && !hasMismatch ? Math.min(input.confidence, 0.6) : input.confidence,
    expectedQty: input.expectedQty,
    observedQty: input.observedQty,
  });

  return {
    approved: issues.length === 0 && gate === 'act_and_readback',
    gate,
    issues,
    clarifyQuestion:
      gate === 'ask_clarify'
        ? modelClarify || 'Could you confirm the exact quantity, size or partner unit?'
        : undefined,
    inboxReason:
      gate === 'send_to_inbox'
        ? issues[0] || 'Unusual discrepancy requires owner review in Inbox.'
        : undefined,
    checkedByModel,
  };
}
