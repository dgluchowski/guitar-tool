import { findChordShapes, notesForChord, voicePitchClasses } from './engine';
import { bassArpeggioNotes } from './bassPlayback';
import { noteAtFret, type Instrument } from './notes';

function frettedNotesFromShape(
  shape: { positions: { string: number; fret: number }[] },
  tuning: string[],
): string[] {
  return shape.positions
    .slice()
    .sort((a, b) => a.string - b.string)
    .map((position) => noteAtFret(tuning[position.string], position.fret))
    .filter((note) => note.length > 0);
}

/**
 * Notes for a Dictionary preview. Prefer the first playable fretted shape so
 * the preview matches Chord view; fall back to a close-position stack.
 * Bass returns a low-to-high shell so playback can arpeggiate it.
 */
export function notesForDictionaryPlayback(symbol: string, tuning: string[], instrument?: Instrument): string[] {
  const shape = findChordShapes(symbol, tuning, { limit: 1, instrument })[0];
  if (shape && shape.positions.length) {
    const fretted = frettedNotesFromShape(shape, tuning);
    if (fretted.length) return instrument === 'bass' ? bassArpeggioNotes(fretted) : fretted;
  }
  const set = notesForChord(symbol);
  if (!set.pitches.length) return [];
  const stacked = voicePitchClasses(set.pitches.map((pitch) => pitch.pc), instrument === 'bass' ? 1 : 3);
  return instrument === 'bass' ? bassArpeggioNotes(stacked) : stacked;
}

/** Layering mode needs an explicit stop. One-at-a-time already cuts the previous chord. */
export function showDictionaryStop(oneAtATime: boolean): boolean {
  return !oneAtATime;
}
