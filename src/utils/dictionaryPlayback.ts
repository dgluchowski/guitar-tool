import { findChordShapes, notesForChord, voicePitchClasses } from './engine';
import { noteAtFret, type Instrument } from './notes';

/**
 * Notes for a Dictionary preview. Prefer the first playable fretted shape so
 * the preview matches Chord view; fall back to a close-position stack.
 */
export function notesForDictionaryPlayback(symbol: string, tuning: string[], instrument?: Instrument): string[] {
  const shape = findChordShapes(symbol, tuning, { limit: 1, instrument })[0];
  if (shape && shape.positions.length) {
    const fretted = shape.positions
      .slice()
      .sort((a, b) => a.string - b.string)
      .map((position) => noteAtFret(tuning[position.string], position.fret))
      .filter((note) => note.length > 0);
    if (fretted.length) return fretted;
  }
  const set = notesForChord(symbol);
  if (!set.pitches.length) return [];
  return voicePitchClasses(set.pitches.map((pitch) => pitch.pc), instrument === 'bass' ? 1 : 3);
}

/** Layering mode needs an explicit stop. One-at-a-time already cuts the previous chord. */
export function showDictionaryStop(oneAtATime: boolean): boolean {
  return !oneAtATime;
}
