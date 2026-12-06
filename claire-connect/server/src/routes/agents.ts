// Gemini Enterprise & Agentic Design routes:
// - POST /api/agents/ask (ADK ParallelAgent cross-domain ask + Critic gate)
// - GET /api/agents/registry
// - GET /api/agents/inbox & POST /api/agents/inbox/:id/decide (Human-in-the-loop approvals)
// - GET /api/agents/memory & POST /api/agents/memory/correct (Learns from corrections)
// - POST /api/agents/watchers/run (Agent Designer scheduled Monday brief + P90 late-lot check)
import { Router } from 'express';
import { z } from 'zod';
import { getUser } from '../biz.js';
import { h, HttpError, requireAuth, type AuthedRequest } from '../util.js';
import type { Ctx } from '../sc/flag.js';
import { AGENT_REGISTRY, runParallelCrossDomainAsk } from '../agents/orchestrator.js';
import { decideInboxItem, listInboxItems, runScheduledWatchers } from '../agents/inbox.js';
import { getUnitMemory, learnFromCorrection } from '../agents/memoryBank.js';

const router = Router();

async function buildCtx(req: AuthedRequest): Promise<Ctx> {
  const user = await getUser(req.uid);
  return {
    businessId: user.business_id || 'b_demo',
    userId: user.id,
    role: user.role === 'staff' ? 'staff' : 'owner',
    language: user.language || 'en',
  };
}

router.get('/agents/registry', requireAuth, (_req, res) => {
  res.json({ agents: AGENT_REGISTRY });
});

const AskSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  garment: z.string().trim().max(120).optional(),
  qty: z.number().int().positive().max(100_000).optional(),
  expectedQty: z.number().nonnegative().optional(),
  observedQty: z.number().nonnegative().optional(),
});

router.post(
  '/agents/ask',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const parsed = AskSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Please enter a valid question.');
    const ctx = await buildCtx(req);
    const result = await runParallelCrossDomainAsk(ctx, parsed.data.question, parsed.data);
    res.json(result);
  }),
);

router.get(
  '/agents/inbox',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const ctx = await buildCtx(req);
    res.json({ items: await listInboxItems(ctx.businessId) });
  }),
);

const DecideSchema = z.object({
  decision: z.enum(['approve', 'reject', 'recount']),
});

router.post(
  '/agents/inbox/:id/decide',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const ctx = await buildCtx(req);
    if (ctx.role === 'staff') throw new HttpError(403, 'Only owners can approve Inbox items.');
    const parsed = DecideSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Invalid decision.');
    const item = await decideInboxItem(ctx.businessId, String(req.params.id), parsed.data.decision, ctx.userId);
    if (!item) throw new HttpError(404, 'Inbox item not found.');
    res.json({ item });
  }),
);

router.get(
  '/agents/memory',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const ctx = await buildCtx(req);
    res.json({ memory: await getUnitMemory(ctx.businessId) });
  }),
);

const CorrectSchema = z.object({
  heard: z.string().trim().min(1).max(120),
  corrected: z.string().trim().min(1).max(120),
});

router.post(
  '/agents/memory/correct',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const parsed = CorrectSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Provide both heard and corrected terms.');
    const ctx = await buildCtx(req);
    const memory = await learnFromCorrection(ctx.businessId, parsed.data.heard, parsed.data.corrected);
    res.json({ memory });
  }),
);

router.post(
  '/agents/watchers/run',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const ctx = await buildCtx(req);
    const lots = Array.isArray(req.body?.lots) ? req.body.lots : [];
    const out = await runScheduledWatchers(ctx.businessId, lots);
    res.json(out);
  }),
);

export default router;
