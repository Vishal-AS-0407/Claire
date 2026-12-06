import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBom, splitQtyBySizes } from '../../../shared/sc/bom.js';
import { assertLotTransition, canTransitionLot } from '../../../shared/sc/lotState.js';
import { assessLateRisk, computeP90Days } from '../sc/p90.js';
import { clearGeminiCacheForTest, setGeminiClientForTest } from '../gemini.js';
import {
  analyzeTrend,
  expandSearchTerms,
  generateWeeklyTrendBrief,
  planLotFromTrend,
} from './trendsEngine.js';
import {
  computeSourceConfidence,
  linearRegressionSlope,
  multiHorizonMomentum,
} from './trendsMath.js';

afterEach(() => {
  setGeminiClientForTest(null);
  clearGeminiCacheForTest();
});

test('linearRegressionSlope & multiHorizonMomentum compute deterministic slopes and forecasts', () => {
  const rising = linearRegressionSlope([40, 50, 60, 70, 80]);
  assert.equal(rising.slope, 10);
  assert.equal(rising.growthPct, 100);
  assert.equal(rising.r2, 1);

  const flat = linearRegressionSlope([50]);
  assert.equal(flat.slope, 0);

  const mom = multiHorizonMomentum([50, 54, 58, 62, 66, 70, 74, 78, 82, 86, 90, 94]);
  assert.equal(mom.demandIndex, 94);
  assert.equal(mom.forecastNext4.length, 4);
  assert.ok(mom.forecastNext4[0] >= 94);
});

test('computeSourceConfidence requires cross-source agreement', () => {
  const high = computeSourceConfidence([
    { source: 'Google Trends', agrees: true, note: 'up' },
    { source: 'Marketplaces', agrees: true, note: 'up' },
    { source: 'Reddit', agrees: true, note: 'up' },
    { source: 'Fashion News', agrees: false, note: 'flat' },
  ]);
  assert.equal(high.level, 'High');
  assert.equal(high.score, 75);

  const low = computeSourceConfidence([
    { source: 'Google Trends', agrees: false, note: 'flat' },
    { source: 'Marketplaces', agrees: false, note: 'flat' },
    { source: 'Reddit', agrees: true, note: 'single spike' },
    { source: 'Fashion News', agrees: false, note: 'flat' },
  ]);
  assert.equal(low.level, 'Low');
});

test('expandSearchTerms limits loops to 3 and deduplicates terms', () => {
  const expanded = expandSearchTerms('polo t-shirt', ['polo tee', 'polo t-shirt', 'pique polo', 'collared tee', 'cotton polo'], 5);
  assert.equal(expanded[0], 'polo t-shirt');
  assert.equal(new Set(expanded).size, expanded.length);
  assert.ok(expanded.includes('pique polo'));
});

test('analyzeTrend works deterministically offline and integrates mocked Gemini grounding + Embedding 2', async () => {
  const offline = await analyzeTrend("Men's polo T-shirts", { horizonWeeks: 12, useSearchGrounding: false });
  assert.equal(offline.groundedWithGemini, false);
  assert.equal(offline.weeklySeries.length, 12);
  assert.equal(offline.forecastSeries.length, 5);
  assert.equal(offline.colours[0]?.name, 'Navy');

  setGeminiClientForTest({
    models: {
      async generateContent() {
        return {
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      surgeNote: 'Festival restocking across Pune & Surat for 240 GSM combed cotton pique.',
                      topColours: ['Navy', 'Bottle Green'],
                      demandSummary: 'Strong retail reorder curve.',
                      agreesWithRisingDemand: true,
                    }),
                  },
                ],
              },
            },
          ],
        };
      },
      async embedContent() {
        return { embeddings: [{ values: [0.8, 0.2, 0.1] }] };
      },
    },
  });

  const grounded = await analyzeTrend("Men's polo T-shirts", { horizonWeeks: 8, useSearchGrounding: true });
  assert.equal(grounded.groundedWithGemini, true);
  assert.equal(grounded.weeklySeries.length, 8);
  assert.ok(grounded.surgeNote.includes('Pune & Surat'));
  assert.ok(grounded.clusters.length > 0);

  const brief = await generateWeeklyTrendBrief();
  assert.ok(brief.items.length >= 2);
});

test('computeBom, lot state machine, p90 lead time, and planLotFromTrend behave accurately', async () => {
  const bom = computeBom({ garment: "Men's polo T-shirt", qty: 1000 });
  assert.equal(bom.garmentKey, 'polo');
  assert.equal(bom.yarnKg, 300);
  assert.equal(bom.polyBags, 1000);
  assert.equal(bom.labels, 2000);
  assert.equal(bom.buttons, 3000);
  assert.deepEqual(bom.sizeSplit, { S: 160, M: 340, L: 300, XL: 200 });

  const split = splitQtyBySizes(500, { S: 1, M: 2, L: 2 });
  assert.equal(Object.values(split).reduce((a, b) => a + b, 0), 500);

  const plan = await planLotFromTrend({ garment: 'polo', qty: 1000 });
  assert.equal(plan.qty, 1000);
  assert.equal(plan.bom.yarnKg, 300);

  assert.equal(canTransitionLot('planned', 'material_in'), true);
  assert.equal(canTransitionLot('planned', 'dispatched'), false);
  assert.throws(() => assertLotTransition('planned', 'dispatched'), /Invalid lot transition/);

  assert.equal(computeP90Days([3, 4, 5, 5, 6, 7, 8, 9, 10, 14]), 10);
  assert.equal(computeP90Days([]), null);
  assert.equal(assessLateRisk({ daysHeld: 8, daysPromised: 7, partnerP90Days: 6 }).status, 'late');
  assert.equal(assessLateRisk({ daysHeld: 7, daysPromised: 9, partnerP90Days: 6 }).status, 'at_risk');
  assert.equal(assessLateRisk({ daysHeld: 4, daysPromised: 9, partnerP90Days: 6 }).status, 'on_track');
});
