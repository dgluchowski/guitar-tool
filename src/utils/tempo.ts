export function metronomeStartLabel(starting: boolean, running: boolean): string {
  if (starting) return 'Starting…';
  return running ? '■ Stop' : '▶ Start';
}

/** Clamp a tempo into the control's range. Non-finite values fall back to the minimum. */
export function clampTempo(value: number, min = 40, max = 240): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

const TAP_WINDOW_MS = 2500;
const TAP_HISTORY = 5;

export interface TapTempoResult {
  taps: number[];
  bpm: number | null;
  /** Set on the first tap, before there is a gap to measure. */
  hint: string | null;
}

/** Fold one tap into the recent history. A lone tap asks for another. */
export function nextTapTempo(previous: readonly number[], now: number): TapTempoResult {
  const taps = previous.filter((tap) => now - tap < TAP_WINDOW_MS).concat(now).slice(-TAP_HISTORY);
  if (taps.length < 2) return { taps, bpm: null, hint: 'Tap again…' };
  let total = 0;
  for (let i = 1; i < taps.length; i++) total += taps[i] - taps[i - 1];
  return { taps, bpm: Math.round(60000 / (total / (taps.length - 1))), hint: null };
}
