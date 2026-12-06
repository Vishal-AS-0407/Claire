// Deterministic trend math in tested code (deck slide 8): linear regression slope y = mx + b,
// multi-horizon momentum (2d / 1m / 3m / 6m), and cross-source confidence scoring.

export interface RegressionResult {
  slope: number;
  intercept: number;
  growthPct: number;
  r2: number;
}

/** Ordinary least squares y = m*x + b over evenly spaced points. */
export function linearRegressionSlope(values: number[]): RegressionResult {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0, growthPct: 0, r2: 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const pred = slope * i + intercept;
    ssTot += (values[i] - meanY) ** 2;
    ssRes += (values[i] - pred) ** 2;
  }
  const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  const startVal = values[0] > 0 ? values[0] : 1;
  const growthPct = Math.round(((values[n - 1] - values[0]) / startVal) * 100);
  return {
    slope: Math.round(slope * 1000) / 1000,
    intercept: Math.round(intercept * 100) / 100,
    growthPct,
    r2: Math.round(r2 * 1000) / 1000,
  };
}

export interface HorizonMomentum {
  d2: RegressionResult;
  m1: RegressionResult;
  m3: RegressionResult;
  m6: RegressionResult;
  forecastNext4: number[];
  demandIndex: number;
}

/** Measures 2-day, 1-month, 3-month and 6-month slopes plus a 4-week projection. */
export function multiHorizonMomentum(weekly26: number[]): HorizonMomentum {
  const series = weekly26.length >= 2 ? weekly26 : [50, 52];
  const tail = (k: number) => series.slice(-Math.min(series.length, k));
  const m6 = linearRegressionSlope(series);
  const m3 = linearRegressionSlope(tail(12));
  const m1 = linearRegressionSlope(tail(4));
  const d2 = linearRegressionSlope(tail(2));

  const last = series[series.length - 1];
  const stepSlope = m3.slope * 0.65 + m1.slope * 0.35;
  const forecastNext4 = [1, 2, 3, 4].map((k) => Math.max(5, Math.min(100, Math.round(last + stepSlope * k))));
  const demandIndex = Math.max(1, Math.min(100, Math.round(last)));
  return { d2, m1, m3, m6, forecastNext4, demandIndex };
}

export interface SourceSignal {
  source: 'Google Trends' | 'Marketplaces' | 'Reddit' | 'Fashion News';
  agrees: boolean;
  note: string;
}

export interface ConfidenceSummary {
  level: 'High' | 'Medium' | 'Low';
  agreeing: number;
  total: number;
  score: number;
  label: string;
}

/** Confidence = share of sources that agree (deck slide 8 & 10). */
export function computeSourceConfidence(signals: SourceSignal[]): ConfidenceSummary {
  const total = Math.max(1, signals.length);
  const agreeing = signals.filter((s) => s.agrees).length;
  const score = Math.round((agreeing / total) * 100);
  const level: ConfidenceSummary['level'] =
    agreeing >= 3 && score >= 75 ? 'High' : agreeing >= 2 ? 'Medium' : 'Low';
  return {
    level,
    agreeing,
    total,
    score,
    label: `${agreeing} of ${total} sources agree`,
  };
}
