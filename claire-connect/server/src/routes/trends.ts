// Trends Engine API routes: analyze demand by garment & state, Monday weekly brief, and Plan a lot -> BOM.
import { Router } from 'express';
import { z } from 'zod';
import { h, HttpError, requireAuth, type AuthedRequest } from '../util.js';
import { getUser } from '../biz.js';
import { analyzeTrend, generateWeeklyTrendBrief, planLotFromTrend } from '../trends/trendsEngine.js';

const router = Router();

router.get(
  '/trends/analyze',
  requireAuth,
  h(async (req, res) => {
    const q = String(req.query.q ?? "Men's polo T shirts").slice(0, 120);
    const horizon = Number(req.query.horizon ?? 8);
    const ground = req.query.ground !== '0';
    const report = await analyzeTrend(q, {
      horizonWeeks: Number.isFinite(horizon) ? horizon : 8,
      useSearchGrounding: ground,
    });
    res.json({ report });
  }),
);

router.get(
  '/trends/brief',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const user = await getUser(req.uid).catch(() => null);
    void user;
    const brief = await generateWeeklyTrendBrief();
    res.json({ brief });
  }),
);

const PlanLotSchema = z.object({
  garment: z.string().trim().min(2).max(120),
  qty: z.number().int().positive().max(100_000),
  readyBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sizeRatios: z.record(z.string(), z.number().nonnegative()).optional(),
});

router.post(
  '/trends/plan-lot',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const parsed = PlanLotSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Please enter a valid garment name and quantity.');
    const user = await getUser(req.uid).catch(() => null);
    const plan = await planLotFromTrend({
      businessId: user?.business_id ?? undefined,
      garment: parsed.data.garment,
      qty: parsed.data.qty,
      readyBy: parsed.data.readyBy,
      sizeRatios: parsed.data.sizeRatios,
    });
    res.status(201).json({ plan });
  }),
);

export default router;
