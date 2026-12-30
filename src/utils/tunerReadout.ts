/** |cents| inside this band counts as in tune. */
export const IN_TUNE_CENTS = 5;
/** The on-screen needle only draws this far either side of center. */
export const METER_CENTS = 50;

export interface PitchStatus {
  /** True semitone distance, in cents. Can exceed the meter. */
  cents: number;
  rawSemis: number;
  inTune: boolean;
  offScale: boolean;
  /** Cents clamped to the meter. */
  needleCents: number;
  message: string;
}

/**
 * Locked-mode offset from a target frequency.
 * Octave errors stay octave errors: a pitch 12 semitones off is not "in tune".
 */
export function pitchStatus(freq: number, targetFreq: number): PitchStatus | null {
  if (!Number.isFinite(freq) || !Number.isFinite(targetFreq) || freq <= 0 || targetFreq <= 0) return null;
  const rawSemis = 12 * Math.log2(freq / targetFreq);
  const cents = Math.round(rawSemis * 100);
  const offScale = Math.abs(cents) > METER_CENTS;
  const octaveOff = Math.abs(rawSemis) >= 6 - 1e-9;
  const inTune = !octaveOff && Math.abs(cents) <= IN_TUNE_CENTS;
  return {
    cents,
    rawSemis,
    inTune,
    offScale,
    needleCents: Math.max(-METER_CENTS, Math.min(METER_CENTS, cents)),
    message: pitchMessage(rawSemis, cents, inTune, offScale),
  };
}

function pitchMessage(rawSemis: number, cents: number, inTune: boolean, offScale: boolean): string {
  if (inTune) return 'In tune ✓';
  if (Math.abs(rawSemis) >= 6 - 1e-9) {
    const direction = rawSemis < 0 ? 'Tune up ↑' : 'Tune down ↓';
    const nearest = Math.round(rawSemis / 12);
    const nearOctave = Math.abs(nearest) >= 1 && Math.abs(rawSemis - nearest * 12) <= 1;
    let detail: string;
    if (!nearOctave) detail = rawSemis < 0 ? 'too low' : 'too high';
    else if (nearest === -1) detail = '1 octave low';
    else if (nearest === 1) detail = '1 octave high';
    else if (nearest < 0) detail = `${Math.abs(nearest)} octaves low`;
    else detail = `${nearest} octaves high`;
    return offScale ? `${direction} (${detail}). Needle is off scale` : `${direction} (${detail})`;
  }
  if (offScale) {
    return cents > 0 ? 'Off scale — too sharp, tune down ↓' : 'Off scale — too flat, tune up ↑';
  }
  return cents > 0 ? 'Too sharp — tune down ↓' : 'Too flat — tune up ↑';
}

/** 0 at −50 cents, 50 at center, 100 at +50 cents. */
export function needlePercent(needleCents: number): number {
  const clamped = Math.max(-METER_CENTS, Math.min(METER_CENTS, needleCents));
  return ((clamped + METER_CENTS) / (METER_CENTS * 2)) * 100;
}
