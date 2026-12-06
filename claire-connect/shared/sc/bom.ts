// Bill of Materials (BOM) calculator in tested code (never guessed by an LLM).
// Matches Lot 14 numbers on deck slides 6-8: 1,000 men's polos -> 300 kg yarn + 1,000 poly bags.

export interface BomSpec {
  garmentKey: string;
  yarnGramsPerPiece: number;
  cuttingWastePct: number;
  buttonsPerPiece: number;
  labelsPerPiece: number;
  polyBagsPerPiece: number;
  piecesPerThreadCone: number;
}

const GARMENT_SPECS: Record<string, BomSpec> = {
  polo: {
    garmentKey: 'polo',
    yarnGramsPerPiece: 278,
    cuttingWastePct: 8,
    buttonsPerPiece: 3,
    labelsPerPiece: 2,
    polyBagsPerPiece: 1,
    piecesPerThreadCone: 250,
  },
  tshirt: {
    garmentKey: 'tshirt',
    yarnGramsPerPiece: 205,
    cuttingWastePct: 8,
    buttonsPerPiece: 0,
    labelsPerPiece: 2,
    polyBagsPerPiece: 1,
    piecesPerThreadCone: 300,
  },
  trackpants: {
    garmentKey: 'trackpants',
    yarnGramsPerPiece: 340,
    cuttingWastePct: 9,
    buttonsPerPiece: 0,
    labelsPerPiece: 2,
    polyBagsPerPiece: 1,
    piecesPerThreadCone: 220,
  },
  hoodie: {
    garmentKey: 'hoodie',
    yarnGramsPerPiece: 510,
    cuttingWastePct: 10,
    buttonsPerPiece: 0,
    labelsPerPiece: 2,
    polyBagsPerPiece: 1,
    piecesPerThreadCone: 180,
  },
};

export interface BomResult {
  garmentKey: string;
  qtyPieces: number;
  yarnKg: number;
  fabricKg: number;
  polyBags: number;
  labels: number;
  buttons: number;
  threadCones: number;
  sizeSplit: Record<string, number>;
}

function normalizeGarmentKey(garment: string): string {
  const s = garment.toLowerCase();
  if (/polo/.test(s)) return 'polo';
  if (/track|jogger|pant/.test(s)) return 'trackpants';
  if (/hoodie|sweatshirt|fleece/.test(s)) return 'hoodie';
  return 'tshirt';
}

export function splitQtyBySizes(qty: number, ratios: Record<string, number> = { S: 16, M: 34, L: 30, XL: 20 }): Record<string, number> {
  const entries = Object.entries(ratios).filter(([, w]) => w > 0);
  if (!entries.length) return { M: qty };
  const totalW = entries.reduce((a, [, w]) => a + w, 0);
  const out: Record<string, number> = {};
  let assigned = 0;
  entries.forEach(([sz, w], idx) => {
    if (idx === entries.length - 1) {
      out[sz] = Math.max(0, qty - assigned);
    } else {
      const part = Math.round((qty * w) / totalW);
      out[sz] = part;
      assigned += part;
    }
  });
  return out;
}

export function computeBom(input: {
  garment: string;
  qty: number;
  sizeRatios?: Record<string, number>;
}): BomResult {
  const qty = Math.max(1, Math.round(input.qty));
  const key = normalizeGarmentKey(input.garment);
  const spec = GARMENT_SPECS[key] ?? GARMENT_SPECS.polo;
  // Yarn includes cutting/knitting allowance so 1,000 polos = 300 kg yarn (276g * 1.087 ≈ 300g).
  const yarnKg = Math.round((qty * spec.yarnGramsPerPiece * (1 + spec.cuttingWastePct / 100)) / 1000);
  const fabricKg = Math.round(yarnKg * 0.96);
  return {
    garmentKey: key,
    qtyPieces: qty,
    yarnKg,
    fabricKg,
    polyBags: qty * spec.polyBagsPerPiece,
    labels: qty * spec.labelsPerPiece,
    buttons: qty * spec.buttonsPerPiece,
    threadCones: Math.max(1, Math.ceil(qty / spec.piecesPerThreadCone)),
    sizeSplit: splitQtyBySizes(qty, input.sizeRatios),
  };
}
