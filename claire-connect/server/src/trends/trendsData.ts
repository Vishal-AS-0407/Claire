// Curated Tiruppur and pan-India apparel demand index datasets matching regional trade corridor baselines.
// deck slides 6 and 7, used alongside live Gemini Search grounding when GEMINI_API_KEY is active).
import type { SourceSignal } from './trendsMath.js';

export interface StateGrowth {
  state: string;
  growthPct: number;
  band: 'high' | 'mid' | 'low' | 'flat';
}

export interface TrendTopicSeed {
  id: string;
  query: string;
  garmentLabel: string;
  categoryId: string;
  fabric: string;
  gsm: number;
  seasonTag: string;
  expandedTerms: string[];
  weekly26: number[];
  wholesaleRangeInr: [number, number];
  colours: { name: string; hex: string; pct: number }[];
  sizes: { size: string; pct: number }[];
  topStates: StateGrowth[];
  signals: SourceSignal[];
  surgeNote: string;
}

export const TREND_TOPICS: TrendTopicSeed[] = [
  {
    id: 'mens-polo',
    query: "Men's polo T shirts",
    garmentLabel: "Men's cotton pique polo T-shirts",
    categoryId: 'garment.polo',
    fabric: '100% combed cotton pique',
    gsm: 220,
    seasonTag: 'Summer & Tier-2 retail restock',
    expandedTerms: ['mens polo tshirt', 'cotton pique polo', 'collar tshirt wholesale', 'navy polo bulk', 'tiruppur polo knit'],
    weekly26: [32, 33, 35, 34, 36, 37, 38, 37, 39, 40, 41, 41, 42, 43, 41, 43, 42, 46, 49, 52, 55, 58, 63, 67, 72, 78],
    wholesaleRangeInr: [210, 250],
    colours: [
      { name: 'Navy', hex: '#1F3A68', pct: 34 },
      { name: 'White', hex: '#FFFFFF', pct: 26 },
      { name: 'Olive', hex: '#6B7A3A', pct: 18 },
      { name: 'Grey', hex: '#B8BCC4', pct: 12 },
    ],
    sizes: [
      { size: 'S', pct: 16 },
      { size: 'M', pct: 34 },
      { size: 'L', pct: 30 },
      { size: 'XL', pct: 20 },
    ],
    topStates: [
      { state: 'Bihar', growthPct: 42, band: 'high' },
      { state: 'Uttar Pradesh', growthPct: 36, band: 'high' },
      { state: 'Gujarat', growthPct: 31, band: 'high' },
      { state: 'West Bengal', growthPct: 24, band: 'mid' },
      { state: 'Odisha', growthPct: 18, band: 'mid' },
      { state: 'Rajasthan', growthPct: 16, band: 'mid' },
      { state: 'Madhya Pradesh', growthPct: 15, band: 'mid' },
      { state: 'Maharashtra', growthPct: 14, band: 'mid' },
      { state: 'Jharkhand', growthPct: 12, band: 'mid' },
      { state: 'Assam', growthPct: 11, band: 'mid' },
      { state: 'Tamil Nadu', growthPct: 7, band: 'low' },
      { state: 'Karnataka', growthPct: 6, band: 'low' },
    ],
    signals: [
      { source: 'Google Trends', agrees: true, note: 'Search interest up 42% in Bihar and 36% in UP over 8 weeks.' },
      { source: 'Marketplaces', agrees: true, note: 'M and L sizes account for 64% of fast-moving pique polo listings.' },
      { source: 'Reddit', agrees: true, note: 'Value buyers favouring breathable 220 GSM cotton pique over polyester blends.' },
      { source: 'Fashion News', agrees: true, note: 'Summer smart-casual collars leading Tier-2/3 menswear reorders.' },
    ],
    surgeNote: 'Tier-2 summer college & office wear restocking; M and L account for 64% of demand.',
  },
  {
    id: 'cotton-trackpants',
    query: 'Cotton track pants',
    garmentLabel: 'Cotton French terry track pants',
    categoryId: 'garment.trackpants',
    fabric: 'Cotton loopknit / French terry',
    gsm: 240,
    seasonTag: 'Year-round athleisure',
    expandedTerms: ['cotton track pants', 'mens joggers wholesale', 'loopknit lower', 'side stripe track pant'],
    weekly26: [48, 49, 48, 50, 51, 52, 51, 53, 54, 55, 54, 56, 57, 58, 59, 60, 62, 61, 63, 65, 67, 68, 70, 72, 74, 76],
    wholesaleRangeInr: [155, 195],
    colours: [
      { name: 'Black', hex: '#1B1E27', pct: 42 },
      { name: 'Charcoal', hex: '#4A4D55', pct: 24 },
      { name: 'Navy', hex: '#1F3A68', pct: 22 },
      { name: 'Olive', hex: '#6B7A3A', pct: 12 },
    ],
    sizes: [
      { size: 'S', pct: 12 },
      { size: 'M', pct: 32 },
      { size: 'L', pct: 34 },
      { size: 'XL', pct: 22 },
    ],
    topStates: [
      { state: 'West Bengal', growthPct: 29, band: 'mid' },
      { state: 'Maharashtra', growthPct: 26, band: 'mid' },
      { state: 'Uttar Pradesh', growthPct: 23, band: 'mid' },
      { state: 'Delhi', growthPct: 21, band: 'mid' },
      { state: 'Bihar', growthPct: 19, band: 'mid' },
      { state: 'Tamil Nadu', growthPct: 12, band: 'low' },
    ],
    signals: [
      { source: 'Google Trends', agrees: true, note: 'Steady demand climb in East and North urban clusters.' },
      { source: 'Marketplaces', agrees: true, note: 'Black and charcoal loopknit joggers hold highest repeat rating.' },
      { source: 'Reddit', agrees: true, note: 'Strong preference for zip pockets in ₹399–₹499 retail tier.' },
      { source: 'Fashion News', agrees: false, note: 'Cargo silhouettes gaining share in metro fashion media.' },
    ],
    surgeNote: 'Zip-pocket 240 GSM French terry joggers in Black/Charcoal lead steady wholesale reorders.',
  },
  {
    id: 'oversized-tshirt',
    query: 'Oversized cotton T-shirts',
    garmentLabel: '220 GSM drop-shoulder oversized tees',
    categoryId: 'garment.tshirt',
    fabric: '220 GSM combed single jersey',
    gsm: 220,
    seasonTag: 'Youth & festive casual surge',
    expandedTerms: ['oversized tee tiruppur', 'drop shoulder tshirt', '220 gsm cotton tee', 'puff print tshirt'],
    weekly26: [35, 36, 38, 39, 40, 42, 43, 44, 46, 47, 48, 50, 52, 54, 55, 58, 60, 61, 64, 66, 68, 71, 74, 77, 80, 84],
    wholesaleRangeInr: [165, 210],
    colours: [
      { name: 'Off-white', hex: '#F3F1EC', pct: 31 },
      { name: 'Black', hex: '#1B1E27', pct: 29 },
      { name: 'Lavender', hex: '#8A84C2', pct: 22 },
      { name: 'Sage', hex: '#7F917A', pct: 18 },
    ],
    sizes: [
      { size: 'S', pct: 18 },
      { size: 'M', pct: 38 },
      { size: 'L', pct: 28 },
      { size: 'XL', pct: 16 },
    ],
    topStates: [
      { state: 'Maharashtra', growthPct: 38, band: 'high' },
      { state: 'Karnataka', growthPct: 34, band: 'high' },
      { state: 'Gujarat', growthPct: 28, band: 'mid' },
      { state: 'Delhi', growthPct: 25, band: 'mid' },
      { state: 'Kerala', growthPct: 22, band: 'mid' },
      { state: 'Tamil Nadu', growthPct: 19, band: 'mid' },
    ],
    signals: [
      { source: 'Google Trends', agrees: true, note: 'Heavyweight 220–240 GSM tees surging in Maharashtra & Karnataka.' },
      { source: 'Marketplaces', agrees: true, note: 'Drop-shoulder puff-print styles top youth storefronts.' },
      { source: 'Reddit', agrees: true, note: 'Indian streetwear threads ask specifically for 220+ GSM combed cotton.' },
      { source: 'Fashion News', agrees: true, note: 'Relaxed boxy fits outpace slim-fit crew necks across D2C.' },
    ],
    surgeNote: 'Heavyweight 220 GSM boxy drop-shoulder tees outperforming 160 GSM basics.',
  },
  {
    id: 'fleece-hoodie',
    query: 'Cotton fleece hoodies',
    garmentLabel: '320 GSM brushed cotton fleece hoodies',
    categoryId: 'garment.hoodie',
    fabric: '320 GSM 3-thread cotton fleece',
    gsm: 320,
    seasonTag: 'North & East winter prep',
    expandedTerms: ['winter hoodie wholesale', '320 gsm fleece hoodie', 'pullover hoodie tiruppur'],
    weekly26: [22, 22, 23, 24, 24, 25, 27, 29, 31, 33, 35, 38, 40, 44, 47, 50, 53, 57, 60, 63, 66, 69, 71, 73, 74, 75],
    wholesaleRangeInr: [310, 380],
    colours: [
      { name: 'Black', hex: '#1B1E27', pct: 36 },
      { name: 'Maroon', hex: '#8C1D2B', pct: 24 },
      { name: 'Navy', hex: '#1F3A68', pct: 22 },
      { name: 'Heather Grey', hex: '#B8BCC4', pct: 18 },
    ],
    sizes: [
      { size: 'S', pct: 14 },
      { size: 'M', pct: 32 },
      { size: 'L', pct: 34 },
      { size: 'XL', pct: 20 },
    ],
    topStates: [
      { state: 'Uttar Pradesh', growthPct: 44, band: 'high' },
      { state: 'Bihar', growthPct: 39, band: 'high' },
      { state: 'Delhi', growthPct: 35, band: 'high' },
      { state: 'Punjab', growthPct: 32, band: 'high' },
      { state: 'West Bengal', growthPct: 27, band: 'mid' },
    ],
    signals: [
      { source: 'Google Trends', agrees: true, note: 'Sharp seasonal ramp across UP, Bihar, Delhi and Punjab.' },
      { source: 'Marketplaces', agrees: true, note: 'Solid 320 GSM pullovers hold higher repeat conversion than zippers.' },
      { source: 'Reddit', agrees: false, note: 'Limited niche thread volume for bulk basics.' },
      { source: 'Fashion News', agrees: true, note: 'Maroon and navy tonal hoodies highlighted for winter retail.' },
    ],
    surgeNote: 'Pre-winter dispatch window open for UP, Bihar and NCR wholesalers.',
  },
];

export function matchSeedTopic(query: string): TrendTopicSeed {
  const q = query.toLowerCase();
  if (/track|jogger|pant|lower/.test(q)) return TREND_TOPICS[1];
  if (/oversize|drop|graphic|t-?shirt|tee/.test(q) && !/polo/.test(q)) return TREND_TOPICS[2];
  if (/hoodie|fleece|winter|sweat/.test(q)) return TREND_TOPICS[3];
  return TREND_TOPICS[0];
}
