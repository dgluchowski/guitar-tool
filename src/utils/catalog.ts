import { Note } from 'tonal';

export { prefersFlatKey, spellPitchClass, tuningUsesFlats } from './notes';

export const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Pitch class spelled the same way as `ROOTS` (sharps).
 * Returns null when `note` is not a real pitch class.
 */
export function canonicalRoot(note: string): string | null {
  const chroma = Note.chroma(note);
  if (chroma == null || !Number.isInteger(chroma)) return null;
  return ROOTS[chroma] ?? null;
}

export interface ChordQuality {
  label: string;
  /** Suffix appended to the root, e.g. "m7". */
  suffix: string;
  /** Beginner-friendly qualities are shown by default. */
  beginner: boolean;
}

export const CHORD_QUALITIES: ChordQuality[] = [
  { label: 'Major', suffix: '', beginner: true },
  { label: 'Minor', suffix: 'm', beginner: true },
  { label: 'Dominant 7', suffix: '7', beginner: true },
  { label: 'Major 7', suffix: 'maj7', beginner: true },
  { label: 'Major 7♯11', suffix: 'maj7#11', beginner: false },
  { label: 'Minor 7', suffix: 'm7', beginner: true },
  { label: 'Minor-major 7', suffix: 'mmaj7', beginner: false },
  { label: 'Sus2', suffix: 'sus2', beginner: true },
  { label: 'Sus4', suffix: 'sus4', beginner: true },
  { label: 'Power (5)', suffix: '5', beginner: true },
  { label: 'Diminished', suffix: 'dim', beginner: false },
  { label: 'Augmented', suffix: 'aug', beginner: false },
  { label: 'Add9', suffix: 'add9', beginner: false },
  { label: 'Minor add9', suffix: 'm(add9)', beginner: false },
  { label: 'Half-dim 7', suffix: 'm7b5', beginner: false },
  { label: '6', suffix: '6', beginner: false },
  { label: '6/9', suffix: '6/9', beginner: false },
  { label: 'Minor 6', suffix: 'm6', beginner: false },
  { label: '9', suffix: '9', beginner: false },
  { label: 'Minor 9', suffix: 'm9', beginner: false },
  { label: 'Minor 11', suffix: 'm11', beginner: false },
  { label: 'Major 9', suffix: 'maj9', beginner: false },
  { label: '11', suffix: '11', beginner: false },
  { label: '13', suffix: '13', beginner: false },
  { label: '7♯9', suffix: '7#9', beginner: false },
  { label: '7♭9', suffix: '7b9', beginner: false },
  { label: '7sus4', suffix: '7sus4', beginner: false },
  { label: 'Diminished 7', suffix: 'dim7', beginner: false },
  { label: 'Quartal', suffix: 'quartal', beginner: false },
];

export const SCALE_TYPES = [
  'major',
  'minor',
  'harmonic minor',
  'melodic minor',
  'major pentatonic',
  'minor pentatonic',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
  'blues',
];

/** Split a chord symbol into root + quality suffix, e.g. "Bdim" -> {root:"B", quality:"dim"}. */
export function splitChordSymbol(symbol: string): { root: string; quality: string } {
  const m = symbol.match(/^([A-G](?:[#b]){0,2})(.*)$/);
  if (!m) return { root: 'C', quality: '' };
  // Dropdowns only list sharp spellings, so Bb must become A# or the select shows a blank value.
  return { root: canonicalRoot(m[1]) ?? 'C', quality: m[2] };
}
