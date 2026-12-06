/** Standard guitar number: index 0 is the thickest string, number 1 is the thinnest. */
export function guitarStringNumber(indexFromLow: number, stringCount: number): number {
  return stringCount - indexFromLow;
}

export function trainerStringLabel(indexFromLow: number, open: string, stringCount: number): string {
  return `${guitarStringNumber(indexFromLow, stringCount)} · ${open}`;
}

export const TRAINER_EMPTY_POOL =
  'No notes match this string/fret window with Naturals only enabled. Widen the window or uncheck Naturals only.';

export const TRAINER_EMPTY_WINDOW = 'No notes match this string/fret window. Widen the window.';

export function trainerEmptyMessage(naturalsOnly: boolean): string {
  return naturalsOnly ? TRAINER_EMPTY_POOL : TRAINER_EMPTY_WINDOW;
}

export function trainerIdleCopy(tapMode: boolean): string {
  return tapMode
    ? 'Press Start session and tap the matching fret on the neck.'
    : 'Press Start session and play the note shown. Audio stays on your device.';
}
