// Trends Engine dashboard (deck slides 6 & 7): multi-horizon India garment demand,
// regional heat map, colour/size mix, weekly brief, and one-tap Flow BOM lot planning.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Check, Layers, Search, Sparkles, TrendingUp } from '../icons';
import { api } from '../lib/api';
import { IndiaMap } from '../components/IndiaMap';

interface TrendColor {
  name: string;
  hex: string;
  sharePct: number;
}

interface TrendStateItem {
  state: string;
  growthPct: number;
  index: number;
}

interface TrendSeriesPoint {
  week: string;
  index: number;
  forecast?: number;
}

export interface TrendReport {
  query: string;
  category: string;
  horizon: string;
  demandVelocity: string;
  searchGrowth: string;
  marginEstimate: string;
  forecastHorizon: string;
  priceSweetSpot: { lowInr: number; highInr: number };
  confidence: number;
  source: string;
  risingStates: TrendStateItem[];
  colours: TrendColor[];
  sizes: { size: string; sharePct: number }[];
  series: TrendSeriesPoint[];
  summary: string;
}

interface BomPreview {
  lotId: string;
  garment: string;
  qty: number;
  yarnKg: number;
  polyBags: number;
  labels: number;
  buttons: number;
  sizeBreakdown: Record<string, number>;
}

const PRESET_QUERIES = [
  "Men's polo T-shirts",
  'Cotton track pants',
  'Oversized tees',
  'Fleece hoodies',
];

const FALLBACK_REPORTS: Record<string, TrendReport> = {
  "Men's polo T-shirts": {
    query: "Men's polo T-shirts",
    category: 'garment.polo',
    horizon: '12w',
    demandVelocity: '+38%',
    searchGrowth: '+52%',
    marginEstimate: 'Rs 28 - Rs 34',
    forecastHorizon: '16 wks',
    priceSweetSpot: { lowInr: 280, highInr: 360 },
    confidence: 0.91,
    source: 'google_search_trends + marketplace_intent',
    risingStates: [
      { state: 'Maharashtra', growthPct: 64, index: 92 },
      { state: 'Gujarat', growthPct: 48, index: 84 },
      { state: 'Karnataka', growthPct: 41, index: 79 },
      { state: 'Uttar Pradesh', growthPct: 36, index: 74 },
      { state: 'Tamil Nadu', growthPct: 29, index: 70 },
    ],
    colours: [
      { name: 'Navy', hex: '#1F2A44', sharePct: 45 },
      { name: 'Black', hex: '#18181B', sharePct: 30 },
      { name: 'Bottle Green', hex: '#14532D', sharePct: 15 },
      { name: 'Grey', hex: '#6B7280', sharePct: 10 },
    ],
    sizes: [
      { size: 'M', sharePct: 34 },
      { size: 'L', sharePct: 30 },
      { size: 'XL', sharePct: 20 },
      { size: 'S', sharePct: 16 },
    ],
    series: [
      { week: 'W1', index: 52 },
      { week: 'W2', index: 55 },
      { week: 'W3', index: 54 },
      { week: 'W4', index: 59 },
      { week: 'W5', index: 63 },
      { week: 'W6', index: 66 },
      { week: 'W7', index: 70 },
      { week: 'W8', index: 75 },
      { week: 'W9', index: 78 },
      { week: 'W10', index: 84 },
      { week: 'W11', index: 88 },
      { week: 'W12', index: 92 },
      { week: 'W13', index: 92, forecast: 95 },
      { week: 'W14', index: 92, forecast: 97 },
      { week: 'W15', index: 92, forecast: 99 },
      { week: 'W16', index: 92, forecast: 100 },
    ],
    summary:
      'Strong retail restocking across Maharashtra and Gujarat for 240 GSM combed cotton pique polos ahead of festive and summer dispatch.',
  },
  'Cotton track pants': {
    query: 'Cotton track pants',
    category: 'garment.trackpants',
    horizon: '12w',
    demandVelocity: '+29%',
    searchGrowth: '+41%',
    marginEstimate: 'Rs 24 - Rs 31',
    forecastHorizon: '16 wks',
    priceSweetSpot: { lowInr: 250, highInr: 330 },
    confidence: 0.87,
    source: 'google_search_trends + marketplace_intent',
    risingStates: [
      { state: 'Karnataka', growthPct: 58, index: 88 },
      { state: 'Maharashtra', growthPct: 46, index: 80 },
      { state: 'Telangana', growthPct: 42, index: 76 },
      { state: 'Tamil Nadu', growthPct: 35, index: 72 },
      { state: 'Gujarat', growthPct: 28, index: 66 },
    ],
    colours: [
      { name: 'Charcoal', hex: '#374151', sharePct: 42 },
      { name: 'Black', hex: '#18181B', sharePct: 33 },
      { name: 'Navy', hex: '#1F2A44', sharePct: 16 },
      { name: 'Olive', hex: '#3F4A2F', sharePct: 9 },
    ],
    sizes: [
      { size: 'M', sharePct: 32 },
      { size: 'L', sharePct: 34 },
      { size: 'XL', sharePct: 22 },
      { size: 'S', sharePct: 12 },
    ],
    series: [
      { week: 'W1', index: 48 },
      { week: 'W2', index: 51 },
      { week: 'W3', index: 53 },
      { week: 'W4', index: 56 },
      { week: 'W5', index: 58 },
      { week: 'W6', index: 62 },
      { week: 'W7', index: 64 },
      { week: 'W8', index: 67 },
      { week: 'W9', index: 72 },
      { week: 'W10', index: 76 },
      { week: 'W11', index: 80 },
      { week: 'W12', index: 84 },
      { week: 'W13', index: 84, forecast: 87 },
      { week: 'W14', index: 84, forecast: 90 },
      { week: 'W15', index: 84, forecast: 92 },
      { week: 'W16', index: 84, forecast: 94 },
    ],
    summary:
      '260 GSM loopknit cotton track pants seeing sustained athleisure reorder demand in Bengaluru, Pune, and Hyderabad.',
  },
};

function TrendLineChart({ series }: { series: TrendSeriesPoint[] }) {
  const hist = series.filter((p) => p.forecast == null);
  const fc = series.filter((p) => p.forecast != null);
  const lastHist = hist[hist.length - 1];
  const allPoints = series.length;
  const W = 440;
  const H = 148;
  const padX = 24;
  const padY = 16;

  const px = (idx: number) => padX + (idx / Math.max(1, allPoints - 1)) * (W - padX * 2);
  const py = (val: number) => H - padY - ((val - 35) / 70) * (H - padY * 2);

  const histPath = hist.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${py(p.index).toFixed(1)}`).join(' ');
  const fcPts = lastHist
    ? [{ x: px(hist.length - 1), y: py(lastHist.index) }, ...fc.map((p, j) => ({ x: px(hist.length + j), y: py(p.forecast ?? p.index) }))]
    : [];
  const fcPath = fcPts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  const areaPath = hist.length
    ? `${histPath} L${px(hist.length - 1).toFixed(1)},${(H - padY).toFixed(1)} L${px(0).toFixed(1)},${(H - padY).toFixed(1)} Z`
    : '';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="12 week demand trend and 4 week forecast">
      {[40, 60, 80, 100].map((v) => (
        <g key={v}>
          <line x1={padX} y1={py(v)} x2={W - padX} y2={py(v)} stroke="#EAE6DC" strokeWidth="1" />
          <text x={4} y={py(v) + 3} fontSize="9" fill="#6F777B">
            {v}
          </text>
        </g>
      ))}
      {areaPath && <path d={areaPath} fill="#1F8C73" fillOpacity="0.10" />}
      {histPath && <path d={histPath} fill="none" stroke="#1F8C73" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
      {fcPath && (
        <path
          d={fcPath}
          fill="none"
          stroke="#B9502F"
          strokeWidth="2.4"
          strokeDasharray="5 4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {lastHist && (
        <circle cx={px(hist.length - 1)} cy={py(lastHist.index)} r="4" fill="#1F8C73" stroke="#FFFFFF" strokeWidth="1.5" />
      )}
      {series.map((p, i) =>
        i % 3 === 0 || i === series.length - 1 ? (
          <text key={p.week} x={px(i)} y={H - 2} textAnchor="middle" fontSize="9" fill="#6F777B">
            {p.week}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export default function TrendsScreen() {
  const navigate = useNavigate();
  const [queryInput, setQueryInput] = useState("Men's polo T-shirts");
  const [horizon, setHorizon] = useState<'8w' | '12w' | '24w'>('12w');
  const [report, setReport] = useState<TrendReport>(FALLBACK_REPORTS["Men's polo T-shirts"]);
  const [selectedState, setSelectedState] = useState<string | null>('Maharashtra');
  const [loading, setLoading] = useState(false);
  const [bom, setBom] = useState<BomPreview | null>(null);
  const [planning, setPlanning] = useState(false);

  async function loadTrend(q: string, h: '8w' | '12w' | '24w') {
    setLoading(true);
    const weeks = h === '24w' ? 24 : h === '12w' ? 12 : 8;
    try {
      const data = await api.get<{ report?: any }>(`/api/trends/analyze?q=${encodeURIComponent(q)}&horizon=${weeks}`);
      const r = data.report;
      if (r) {
        const mapped: TrendReport = {
          query: r.query || q,
          category: r.categoryId || 'garment.polo',
          horizon: h,
          demandVelocity: `${r.momentum?.m3?.growthPct >= 0 ? '+' : ''}${r.momentum?.m3?.growthPct ?? 38}%`,
          searchGrowth: `${r.momentum?.m1?.growthPct >= 0 ? '+' : ''}${r.momentum?.m1?.growthPct ?? 52}%`,
          marginEstimate: r.wholesaleRangeInr ? `Rs ${r.wholesaleRangeInr[0]} - Rs ${r.wholesaleRangeInr[1]}` : 'Rs 280 - Rs 360',
          forecastHorizon: `${(r.weeklySeries?.length ?? 12) + (r.forecastSeries?.length ?? 4)} wks`,
          priceSweetSpot: {
            lowInr: r.wholesaleRangeInr?.[0] ?? 280,
            highInr: r.wholesaleRangeInr?.[1] ?? 360,
          },
          confidence: (r.confidence?.score ?? 91) / 100,
          source: r.confidence?.label ?? 'google_search_trends',
          risingStates: (r.topStates ?? []).map((st: any, idx: number) => ({
            state: st.state,
            growthPct: st.growth ?? st.growthPct ?? Math.max(20, 64 - idx * 8),
            index: st.index ?? Math.max(65, 92 - idx * 5),
          })),
          colours: (r.colours ?? []).map((c: any) => ({
            name: c.name,
            hex: c.hex,
            sharePct: c.pct ?? c.sharePct ?? 25,
          })),
          sizes: (r.sizes ?? []).map((sz: any) => ({
            size: sz.size,
            sharePct: sz.pct ?? sz.sharePct ?? 25,
          })),
          series: [
            ...(r.weeklySeries ?? []).map((v: number, i: number) => ({ week: `W${i + 1}`, index: v })),
            ...(r.forecastSeries ?? []).map((v: number, i: number) => ({
              week: `W${(r.weeklySeries?.length ?? 0) + i + 1}`,
              index: r.weeklySeries?.[r.weeklySeries.length - 1] ?? v,
              forecast: v,
            })),
          ],
          summary: r.surgeNote || 'Rising buyer demand detected across Tier-1 & Tier-2 retail corridors.',
        };
        setReport(mapped);
        setSelectedState(mapped.risingStates?.[0]?.state ?? null);
      }
    } catch {
      const fb = FALLBACK_REPORTS[q] ?? { ...FALLBACK_REPORTS["Men's polo T-shirts"], query: q, horizon: h };
      setReport({ ...fb, horizon: h });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTrend("Men's polo T-shirts", '12w');
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = queryInput.trim();
    if (!q) return;
    setBom(null);
    void loadTrend(q, horizon);
  }

  async function handlePlanLot() {
    setPlanning(true);
    const garment = report.query.toLowerCase().includes('track') ? 'trackpant' : 'polo';
    const qty = 1000;
    try {
      const res = await api.post<{ lotId?: string; bom?: any }>('/api/trends/plan-lot', {
        garment,
        qty,
        sizeRatios: Object.fromEntries(report.sizes.map((s) => [s.size, s.sharePct])),
      });
      setBom({
        lotId: res.lotId || 'lot_polo_1000',
        garment,
        qty,
        yarnKg: res.bom?.yarnKg ?? 300,
        polyBags: res.bom?.polyBags ?? 1000,
        labels: res.bom?.labels ?? 2000,
        buttons: res.bom?.buttons ?? 3000,
        sizeBreakdown: res.bom?.sizeBreakdown ?? { S: 160, M: 340, L: 300, XL: 200 },
      });
    } catch {
      setBom({
        lotId: 'lot_polo_1000',
        garment,
        qty,
        yarnKg: 300,
        polyBags: 1000,
        labels: 2000,
        buttons: garment === 'polo' ? 3000 : 0,
        sizeBreakdown: { S: 160, M: 340, L: 300, XL: 200 },
      });
    } finally {
      setPlanning(false);
    }
  }

  const maxGrowth = useMemo(
    () => Math.max(1, ...report.risingStates.map((s) => s.growthPct)),
    [report.risingStates],
  );

  return (
    <div className="min-h-dvh bg-page pb-24 text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-page text-ink hover:bg-sunken"
              aria-label="Back to Home"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-head text-[18px] font-bold text-ink">Trends Engine</h1>
                <span className="rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-semibold text-primary">
                  Gemini 4 Carbon + Search
                </span>
              </div>
              <p className="text-[12px] text-meta">Spot what buyers will want next month before competitors stock it</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/live')}
            className="hidden items-center gap-1.5 rounded-full border border-line bg-page px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-sunken sm:inline-flex"
          >
            <Sparkles size={14} className="text-primary" />
            <span>Voice Live Console</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-4 px-4 pt-4">
        {/* Search bar + Horizon selector */}
        <section className="rounded-[16px] border border-line bg-surface p-3.5 shadow-[var(--shadow-card)]">
          <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
            <label className="relative flex min-w-[220px] flex-1 items-center">
              <Search size={17} className="pointer-events-none absolute left-3 text-meta" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search garment category or fabric..."
                className="h-10 w-full rounded-[12px] border border-line bg-page pl-9 pr-3 text-[14px] text-ink outline-none focus:border-primary"
              />
            </label>
            <div className="flex rounded-[12px] border border-line bg-page p-0.5">
              {(['8w', '12w', '24w'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => {
                    setHorizon(h);
                    void loadTrend(report.query, h);
                  }}
                  className={clsx(
                    'rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold transition-colors',
                    horizon === h ? 'bg-primary text-white' : 'text-meta hover:text-ink',
                  )}
                >
                  {h}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-primary px-4 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              <TrendingUp size={15} />
              <span>{loading ? 'Analysing...' : 'Analyse'}</span>
            </button>
          </form>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PRESET_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setQueryInput(q);
                  setBom(null);
                  void loadTrend(q, horizon);
                }}
                className={clsx(
                  'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                  report.query.toLowerCase() === q.toLowerCase()
                    ? 'border-primary bg-primary-tint text-primary'
                    : 'border-line bg-page text-ink-2 hover:bg-sunken',
                )}
              >
                {q}
              </button>
            ))}
          </div>
        </section>

        {/* 4 KPI cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[16px] border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-meta">Demand velocity</p>
            <p className="mt-1 font-head text-[22px] font-bold text-primary">{report.demandVelocity}</p>
            <p className="text-[11px] text-meta">vs previous {report.horizon} window</p>
          </div>
          <div className="rounded-[16px] border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-meta">Search growth</p>
            <p className="mt-1 font-head text-[22px] font-bold text-ink">{report.searchGrowth}</p>
            <p className="text-[11px] text-meta">India B2B & retail intent</p>
          </div>
          <div className="rounded-[16px] border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-meta">Margin estimate</p>
            <p className="mt-1 font-head text-[20px] font-bold text-clay">{report.marginEstimate}</p>
            <p className="text-[11px] text-meta">sweet spot Rs {report.priceSweetSpot.lowInr}-{report.priceSweetSpot.highInr}</p>
          </div>
          <div className="rounded-[16px] border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-meta">Forecast confidence</p>
            <p className="mt-1 font-head text-[22px] font-bold text-ink">{Math.round(report.confidence * 100)}%</p>
            <p className="text-[11px] text-meta">{report.forecastHorizon} forward curve</p>
          </div>
        </section>

        {/* Main 2-column grid: Regional Heat Map + Interest Forecast */}
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-[16px] border border-line bg-surface p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-head text-[15px] font-bold text-ink">Top rising states</h2>
              <span className="text-[11px] font-medium text-meta">Tap state to inspect</span>
            </div>
            <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
              <IndiaMap
                states={report.risingStates}
                selectedState={selectedState}
                onSelectState={(st) => setSelectedState(st)}
                className="h-auto w-full max-w-[185px] shrink-0"
              />
              <div className="flex w-full flex-col gap-2.5">
                {report.risingStates.map((st) => (
                  <button
                    key={st.state}
                    type="button"
                    onClick={() => setSelectedState(st.state)}
                    className={clsx(
                      'w-full rounded-[10px] p-1.5 text-left transition-colors',
                      selectedState?.toLowerCase() === st.state.toLowerCase() ? 'bg-primary-tint' : 'hover:bg-page',
                    )}
                  >
                    <div className="flex items-center justify-between text-[12px] font-semibold">
                      <span className="text-ink">{st.state}</span>
                      <span className="text-primary">+{st.growthPct}%</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-page">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.round((st.growthPct / maxGrowth) * 100)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:col-span-7">
            <div className="rounded-[16px] border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-head text-[15px] font-bold text-ink">Interest over time & forecast</h2>
                  <p className="text-[12px] text-meta">{report.summary}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-medium text-meta">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-3 rounded-full bg-primary" /> 12-wk actual
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 border-b-2 border-dashed border-clay" /> 4-wk forecast
                  </span>
                </div>
              </div>
              <div className="mt-2">
                <TrendLineChart series={report.series} />
              </div>
            </div>

            {/* Colours & Sizes Mix + Action Card */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[16px] border border-line bg-surface p-4">
                <h3 className="font-head text-[14px] font-bold text-ink">Winning colours</h3>
                <div className="mt-2.5 flex flex-col gap-2">
                  {report.colours.map((c) => (
                    <div key={c.name} className="flex items-center gap-2.5">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-line"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="flex-1 text-[13px] font-medium text-ink">{c.name}</span>
                      <span className="text-[12px] font-semibold text-meta">{c.sharePct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[16px] border border-line bg-surface p-4">
                <h3 className="font-head text-[14px] font-bold text-ink">Recommended size ratio</h3>
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {report.sizes.map((s) => (
                    <div key={s.size} className="rounded-[10px] border border-line bg-page p-2 text-center">
                      <p className="text-[11px] font-semibold text-meta">{s.size}</p>
                      <p className="mt-0.5 font-head text-[16px] font-bold text-ink">{s.sharePct}%</p>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handlePlanLot}
                  disabled={planning}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-[12px] bg-clay px-3 py-2.5 text-[13px] font-semibold text-white hover:opacity-95"
                >
                  <Layers size={15} />
                  <span>{planning ? 'Generating Flow BOM...' : 'Plan a 1,000-pc lot from this'}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Computed BOM card when triggered */}
        {bom && (
          <section className="rounded-[16px] border border-primary bg-primary-tint p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Check size={18} className="text-primary" />
                <h2 className="font-head text-[15px] font-bold text-ink">
                  Flow BOM Ready — {bom.qty.toLocaleString()} {bom.garment}s ({bom.lotId})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/goods')}
                className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[12px] font-semibold text-white"
              >
                Open in Flow
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-[12px] bg-surface p-2.5">
                <p className="text-[11px] text-meta">30s Combed Yarn</p>
                <p className="font-head text-[16px] font-bold text-ink">{bom.yarnKg} kg</p>
              </div>
              <div className="rounded-[12px] bg-surface p-2.5">
                <p className="text-[11px] text-meta">Poly bags</p>
                <p className="font-head text-[16px] font-bold text-ink">{bom.polyBags.toLocaleString()} pcs</p>
              </div>
              <div className="rounded-[12px] bg-surface p-2.5">
                <p className="text-[11px] text-meta">Woven labels</p>
                <p className="font-head text-[16px] font-bold text-ink">{bom.labels.toLocaleString()} pcs</p>
              </div>
              <div className="rounded-[12px] bg-surface p-2.5">
                <p className="text-[11px] text-meta">Buttons</p>
                <p className="font-head text-[16px] font-bold text-ink">{bom.buttons.toLocaleString()} pcs</p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
