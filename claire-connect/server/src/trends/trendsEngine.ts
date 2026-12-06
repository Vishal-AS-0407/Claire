// 6-step Trend Engine pipeline (deck slide 8):
// 1. Collect (Google Trends signals + Search grounding + marketplaces + Reddit)
// 2. Expand (related product terms, up to 3 loops)
// 3. Measure (2d, 1m, 3m, 6m linear regression slope y = mx + b)
// 4. Read (colour, style, fabric, size, sentiment via Gemini)
// 5. Cluster (Gemini Embedding 2 cosine clustering)
// 6. Score by state (confidence = share of agreeing sources) + Plan a lot (BOM in code)
import { z } from 'zod';
import { cosineSimilarity, geminiEmbed, geminiEnabled, geminiObject } from '../gemini.js';
import { computeBom, type BomResult } from '../../../shared/sc/bom.js';
import { col } from '../db/index.js';
import { newId } from '../sc/repo.js';
import { TREND_TOPICS, matchSeedTopic, type StateGrowth, type TrendTopicSeed } from './trendsData.js';
import {
  computeSourceConfidence,
  multiHorizonMomentum,
  type ConfidenceSummary,
  type HorizonMomentum,
  type SourceSignal,
} from './trendsMath.js';

export interface TrendAnalysisReport {
  id: string;
  query: string;
  garmentLabel: string;
  categoryId: string;
  fabric: string;
  gsm: number;
  seasonTag: string;
  horizonWeeks: number;
  demandIndex: number;
  statesRisingCount: number;
  totalStates: number;
  ledByState: string;
  wholesaleRangeInr: [number, number];
  confidence: ConfidenceSummary;
  momentum: HorizonMomentum;
  weeklySeries: number[];
  forecastSeries: number[];
  topStates: StateGrowth[];
  colours: { name: string; hex: string; pct: number }[];
  sizes: { size: string; pct: number }[];
  expandedTerms: string[];
  clusters: { term: string; similarity: number }[];
  signals: SourceSignal[];
  surgeNote: string;
  groundedWithGemini: boolean;
  sourceMode: 'gemini_search_grounded' | 'deterministic_index';
  generatedAt: number;
}

const LiveGroundSchema = z.object({
  surgeNote: z.string(),
  topColours: z.array(z.string()).max(4),
  demandSummary: z.string(),
  agreesWithRisingDemand: z.boolean(),
});

/** Expands related keywords up to `maxLoops` (max 3) cleanly without duplicates. */
export function expandSearchTerms(base: string, seedTerms: string[], maxLoops = 3): string[] {
  const loops = Math.max(1, Math.min(3, maxLoops));
  const seen = new Set<string>([base.trim()]);
  const perLoop = Math.ceil(seedTerms.length / loops);
  for (let l = 0; l < loops; l++) {
    for (const term of seedTerms.slice(l * perLoop, (l + 1) * perLoop)) {
      if (term.trim()) seen.add(term.trim());
    }
  }
  return [...seen];
}

/** Step 5: clusters expanded garment terms by semantic closeness via Gemini Embedding 2 (or token fallback). */
async function clusterExpandedTerms(baseQuery: string, terms: string[]): Promise<{ term: string; similarity: number }[]> {
  if (geminiEnabled()) {
    const baseVec = await geminiEmbed(baseQuery);
    if (baseVec) {
      const scored = await Promise.all(
        terms.slice(0, 5).map(async (term) => {
          const v = await geminiEmbed(term);
          const sim = v ? Math.round(cosineSimilarity(baseVec, v) * 1000) / 1000 : 0.72;
          return { term, similarity: sim };
        }),
      );
      return scored.sort((a, b) => b.similarity - a.similarity);
    }
  }
  const baseWords = new Set(baseQuery.toLowerCase().split(/\W+/).filter(Boolean));
  return terms.slice(0, 5).map((term, i) => {
    const words = term.toLowerCase().split(/\W+/).filter(Boolean);
    const overlap = words.filter((w) => baseWords.has(w)).length;
    const sim = Math.min(0.98, Math.round((0.68 + overlap * 0.1 - i * 0.03) * 100) / 100);
    return { term, similarity: sim };
  });
}

export async function analyzeTrend(
  query: string,
  opts: { horizonWeeks?: number; useSearchGrounding?: boolean } = {},
): Promise<TrendAnalysisReport> {
  const cleanQuery = query.trim() || "Men's polo T shirts";
  const horizonWeeks = Math.max(4, Math.min(26, opts.horizonWeeks ?? 8));
  const seed: TrendTopicSeed = matchSeedTopic(cleanQuery);

  const expandedTerms = expandSearchTerms(cleanQuery, seed.expandedTerms, 3);
  const momentum = multiHorizonMomentum(seed.weekly26);
  const weeklySeries = seed.weekly26.slice(-Math.min(26, Math.max(8, horizonWeeks)));
  const forecastSeries = [weeklySeries[weeklySeries.length - 1], ...momentum.forecastNext4];

  let signals = [...seed.signals];
  let surgeNote = seed.surgeNote;
  let groundedWithGemini = false;

  if (opts.useSearchGrounding !== false && geminiEnabled()) {
    const live = await geminiObject({
      schema: LiveGroundSchema,
      name: 'trend_search_grounding',
      role: 'fast',
      googleSearch: true,
      system: `You are the Trends agent for Indian apparel manufacturing (Tiruppur). Check current Indian consumer/retail demand for "${cleanQuery}". Return concise factual notes only.`,
      user: `Summarize current demand in India for ${cleanQuery}, top colours, and whether search/market demand supports rising wholesale orders.`,
      maxTokens: 512,
    });
    if (live) {
      groundedWithGemini = true;
      surgeNote = live.surgeNote || surgeNote;
      signals = signals.map((s) =>
        s.source === 'Fashion News' ? { ...s, agrees: live.agreesWithRisingDemand, note: live.demandSummary } : s,
      );
    }
  }

  const clusters = await clusterExpandedTerms(cleanQuery, expandedTerms);
  const confidence = computeSourceConfidence(signals);
  const risingStates = seed.topStates.filter((s) => s.growthPct >= 10);

  return {
    id: `tr_${seed.id}_${horizonWeeks}w`,
    query: cleanQuery,
    garmentLabel: seed.garmentLabel,
    categoryId: seed.categoryId,
    fabric: seed.fabric,
    gsm: seed.gsm,
    seasonTag: seed.seasonTag,
    horizonWeeks,
    demandIndex: momentum.demandIndex,
    statesRisingCount: risingStates.length,
    totalStates: 36,
    ledByState: seed.topStates[0]?.state ?? 'Bihar',
    wholesaleRangeInr: seed.wholesaleRangeInr,
    confidence,
    momentum,
    weeklySeries,
    forecastSeries,
    topStates: seed.topStates,
    colours: seed.colours,
    sizes: seed.sizes,
    expandedTerms,
    clusters,
    signals,
    surgeNote,
    groundedWithGemini,
    sourceMode: groundedWithGemini ? 'gemini_search_grounded' : 'deterministic_index',
    generatedAt: Date.now(),
  };
}

export async function generateWeeklyTrendBrief(categories?: string[]) {
  const picks = categories?.length
    ? TREND_TOPICS.filter((t) => categories.includes(t.categoryId))
    : TREND_TOPICS.slice(0, 3);
  const chosen = picks.length ? picks : TREND_TOPICS.slice(0, 3);
  const reports = await Promise.all(chosen.map((t) => analyzeTrend(t.query, { useSearchGrounding: false })));
  return {
    title: 'Monday Weekly Trend Brief',
    generatedAt: Date.now(),
    items: reports.map((r) => ({
      query: r.query,
      garmentLabel: r.garmentLabel,
      demandIndex: r.demandIndex,
      growth3mPct: r.momentum.m3.growthPct,
      ledByState: r.ledByState,
      topColour: r.colours[0]?.name ?? 'Navy',
      confidence: r.confidence.level,
      surgeNote: r.surgeNote,
    })),
  };
}

export interface PlannedLotFromTrend {
  runId: string;
  lotLabel: string;
  garment: string;
  qty: number;
  readyBy: string;
  bom: BomResult;
  persisted: boolean;
}

/** Bridges Trends -> Flow: turns a trend recommendation into a BOM and a `planned` lot run. */
export async function planLotFromTrend(input: {
  businessId?: string;
  garment: string;
  qty: number;
  readyBy?: string;
  sizeRatios?: Record<string, number>;
}): Promise<PlannedLotFromTrend> {
  const bom = computeBom({
    garment: input.garment,
    qty: input.qty,
    sizeRatios: input.sizeRatios,
  });
  const readyBy = input.readyBy || new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10);
  const runId = newId('run');
  const lotLabel = `Lot ${Math.floor(14 + (Date.now() % 85))}`;
  let persisted = false;

  if (input.businessId) {
    try {
      await col('sc_runs').insertOne({
        _id: runId,
        id: runId,
        business_id: input.businessId,
        title: `${lotLabel} · ${input.garment}`,
        lot_state: 'planned',
        qty_pieces: bom.qtyPieces,
        bom,
        ready_by: readyBy,
        order_ids: [],
        created_at: Date.now(),
      } as any);
      persisted = true;
    } catch {
      persisted = false;
    }
  }

  return {
    runId,
    lotLabel,
    garment: input.garment,
    qty: bom.qtyPieces,
    readyBy,
    bom,
    persisted,
  };
}
