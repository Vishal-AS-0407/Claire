// Lot state machine (deck slide 8): a move is saved only if the transition is allowed.
export const LOT_STATES = [
  'planned',
  'material_in',
  'cut',
  'at_unit',
  'returned',
  'packed',
  'dispatched',
] as const;

export type LotState = (typeof LOT_STATES)[number];

export const ALLOWED_LOT_TRANSITIONS: Record<LotState, readonly LotState[]> = {
  planned: ['material_in'],
  material_in: ['cut', 'at_unit'],
  cut: ['at_unit', 'packed'],
  at_unit: ['returned', 'at_unit'],
  returned: ['packed', 'at_unit'],
  packed: ['dispatched'],
  dispatched: [],
};

export function canTransitionLot(from: LotState, to: LotState): boolean {
  return ALLOWED_LOT_TRANSITIONS[from].includes(to);
}

export function assertLotTransition(from: LotState, to: LotState): void {
  if (!canTransitionLot(from, to)) {
    throw new Error(`Invalid lot transition: ${from} -> ${to}`);
  }
}
