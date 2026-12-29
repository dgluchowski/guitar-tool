import { Note } from 'tonal';
import { notesForChord } from './engine';
import { midiOf } from './notes';

/** Playback feels a bass can use in Progressions. Guitar stays on strum. */
export type BassFeel = 'bassline' | 'root-fifth' | 'arpeggio' | 'strum';

export const BASS_FEELS: { id: BassFeel; label: string }[] = [
  { id: 'bassline', label: 'Bassline' },
  { id: 'root-fifth', label: 'Root–5th' },
  { id: 'arpeggio', label: 'Arpeggio' },
  { id: 'strum', label: 'Chord' },
];

export function defaultFeelFor(instrument: 'guitar' | 'bass'): BassFeel {
  return instrument === 'bass' ? 'bassline' : 'strum';
}

function orderedNotes(notes: string[]): string[] {
  return [...notes].sort((a, b) => (midiOf(a) ?? 0) - (midiOf(b) ?? 0));
}

function notesWithChroma(notes: string[], chroma: number | null): string[] {
  if (chroma == null) return [];
  return notes.filter((note) => Note.chroma(note) === chroma);
}

/**
 * One note per beat for a bass feel. `strum` returns an empty list so the
 * player keeps the existing chord attack.
 */
export function bassFeelBeats(notes: string[], symbol: string, feel: BassFeel, beats: number): string[] {
  if (feel === 'strum' || !notes.length || beats <= 0) return [];
  const ordered = orderedNotes(notes);
  const chord = notesForChord(symbol);
  const rootChroma = Note.chroma(chord.root);
  const fifth = chord.pitches.find((pitch) => pitch.degree === '5' || pitch.degree === 'b5' || pitch.degree === '#5');
  const third = chord.pitches.find((pitch) => pitch.degree === '3' || pitch.degree === 'b3');
  const roots = notesWithChroma(ordered, rootChroma);
  const fifths = notesWithChroma(ordered, fifth ? Note.chroma(fifth.pc) : null);
  const thirds = notesWithChroma(ordered, third ? Note.chroma(third.pc) : null);
  const root = roots[0] ?? ordered[0];
  const fifthNote = fifths[0] ?? ordered[Math.min(1, ordered.length - 1)] ?? root;
  const octave = roots[1] ?? fifthNote;
  const thirdNote = thirds[0] ?? fifthNote;

  if (feel === 'root-fifth') {
    return Array.from({ length: beats }, (_, i) => (i % 2 === 0 ? root : fifthNote));
  }
  if (feel === 'arpeggio') {
    const tones = ordered.length ? ordered : [root];
    return Array.from({ length: beats }, (_, i) => tones[i % tones.length]);
  }
  const cycle = [root, fifthNote, octave, thirdNote === root ? fifthNote : thirdNote];
  return Array.from({ length: beats }, (_, i) => cycle[i % cycle.length]);
}

/** Low-to-high chord tones for a Dictionary or Chord view bass arpeggio. */
export function bassArpeggioNotes(notes: string[]): string[] {
  return orderedNotes(notes);
}
