// Domain Memory Bank (per-unit structured schema, not chat history) + Garment Knowledge Graph
// using Gemini Embedding 2 (deck slide 10 innovations #1, #2, #7).
import { col } from '../db/index.js';
import { cosineSimilarity, geminiEmbed, geminiEnabled } from '../gemini.js';

export interface UnitDomainMemory {
  businessId: string;
  partners: { name: string; process: string; p90Days: number; rating?: number }[];
  rates: { item: string; priceInr: number; unit: string }[];
  sizeRatios: Record<string, number>;
  wastageNorms: Record<string, number>;
  seasons: string[];
  customVocab: string[];
  corrections: { heard: string; corrected: string; at: number }[];
  updatedAt: number;
}

const DEFAULT_VOCAB = ['kaja', 'overlock', 'interlock', 'pique', 'single jersey', 'GSM', 'combed', 'Lot 14'];

const memFallback = new Map<string, UnitDomainMemory>();

export function defaultUnitMemory(businessId: string): UnitDomainMemory {
  return {
    businessId,
    partners: [
      { name: 'Unit B Stitching', process: 'stitching', p90Days: 6, rating: 4.6 },
      { name: 'Noyyal Dyeing', process: 'dyeing', p90Days: 7, rating: 4.5 },
    ],
    rates: [
      { item: '30s combed cotton yarn', priceInr: 285, unit: 'kg' },
      { item: 'Polo stitching job work', priceInr: 22, unit: 'pc' },
    ],
    sizeRatios: { S: 16, M: 34, L: 30, XL: 20 },
    wastageNorms: { knitting: 2, dyeing: 7, cutting: 8, stitching: 2 },
    seasons: ['Pongal', 'Summer polos', 'Diwali festive'],
    customVocab: [...DEFAULT_VOCAB],
    corrections: [],
    updatedAt: Date.now(),
  };
}

export async function getUnitMemory(businessId: string): Promise<UnitDomainMemory> {
  try {
    const doc = await col('agent_memory_bank').findOne({ _id: businessId } as any);
    if (doc) return doc as unknown as UnitDomainMemory;
  } catch {
    // DB offline (unit test / local mode)
  }
  return memFallback.get(businessId) ?? defaultUnitMemory(businessId);
}

/** Innovation #7: learns from spoken/text corrections ("No, 600") into unit vocabulary & memory. */
export async function learnFromCorrection(
  businessId: string,
  heard: string,
  corrected: string,
): Promise<UnitDomainMemory> {
  const mem = await getUnitMemory(businessId);
  const cleanCorrected = corrected.trim().slice(0, 60);
  const cleanHeard = heard.trim().slice(0, 60);
  if (cleanCorrected && !mem.customVocab.includes(cleanCorrected)) {
    mem.customVocab = [...mem.customVocab, cleanCorrected].slice(-1000);
  }
  mem.corrections = [...mem.corrections, { heard: cleanHeard, corrected: cleanCorrected, at: Date.now() }].slice(-50);
  mem.updatedAt = Date.now();
  memFallback.set(businessId, mem);
  try {
    await col('agent_memory_bank').updateOne(
      { _id: businessId } as any,
      { $set: { ...mem, _id: businessId } },
      { upsert: true },
    );
  } catch {
    // Ignore when DB is offline
  }
  return mem;
}

export interface KnowledgeNode {
  id: string;
  kind: 'trend' | 'lot' | 'partner' | 'chat' | 'note';
  label: string;
  text: string;
}

export interface KnowledgeLink {
  from: string;
  to: string;
  similarity: number;
  relation: string;
}

/** Innovation #1: Garment knowledge graph linking chats, listings, lots and voice notes via Embedding 2. */
export async function linkKnowledgeNodes(nodes: KnowledgeNode[]): Promise<KnowledgeLink[]> {
  if (nodes.length < 2) return [];
  const vecs = geminiEnabled()
    ? await Promise.all(nodes.map((n) => geminiEmbed(`${n.kind}: ${n.label} - ${n.text}`)))
    : nodes.map(() => null);

  const links: KnowledgeLink[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      let sim = 0;
      const va = vecs[i];
      const vb = vecs[j];
      if (va && vb) {
        sim = cosineSimilarity(va, vb);
      } else {
        const wa = new Set(`${nodes[i].label} ${nodes[i].text}`.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
        const wb = new Set(`${nodes[j].label} ${nodes[j].text}`.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
        const inter = [...wa].filter((w) => wb.has(w)).length;
        const union = new Set([...wa, ...wb]).size;
        sim = union > 0 ? inter / union : 0;
      }
      if (sim >= 0.25) {
        links.push({
          from: nodes[i].id,
          to: nodes[j].id,
          similarity: Math.round(sim * 1000) / 1000,
          relation: `${nodes[i].kind}_relates_${nodes[j].kind}`,
        });
      }
    }
  }
  return links.sort((a, b) => b.similarity - a.similarity);
}
