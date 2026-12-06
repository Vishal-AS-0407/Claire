// Partner P90 lead-time computation and late-risk watcher (deck slide 8).
// All math is deterministic in tested code, never estimated by an LLM.

export function computeP90Days(durations: number[]): number | null {
  const valid = durations.filter((d) => Number.isFinite(d) && d > 0).sort((a, b) => a - b);
  if (!valid.length) return null;
  const idx = Math.min(valid.length - 1, Math.ceil(0.9 * valid.length) - 1);
  return Math.round(valid[idx] * 10) / 10;
}

export interface LateRiskAssessment {
  status: 'late' | 'at_risk' | 'on_track';
  daysHeld: number;
  thresholdDays: number;
  reason: 'past_promised' | 'past_partner_p90' | 'on_track';
}

export function assessLateRisk(input: {
  daysHeld: number;
  daysPromised: number;
  partnerP90Days?: number | null;
}): LateRiskAssessment {
  const held = Math.max(0, input.daysHeld);
  const promised = Math.max(1, input.daysPromised);
  const p90 = input.partnerP90Days && input.partnerP90Days > 0 ? input.partnerP90Days : null;

  if (held > promised) {
    return { status: 'late', daysHeld: held, thresholdDays: promised, reason: 'past_promised' };
  }
  if (p90 !== null && held > p90) {
    return { status: 'at_risk', daysHeld: held, thresholdDays: p90, reason: 'past_partner_p90' };
  }
  return { status: 'on_track', daysHeld: held, thresholdDays: p90 ?? promised, reason: 'on_track' };
}
