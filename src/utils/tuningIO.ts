import { Note } from 'tonal';
import { midiOf, spellPitchClass } from './notes';

/** Most strings the editor will add and the importer will accept. */
export const MAX_TUNING_STRINGS = 12;

/** Human-readable text for a tuning, low → high, e.g. "E2 A2 D3 G3 B3 E4". */
export function tuningToText(tuning: string[]): string {
  return tuning.join(' ');
}

/**
 * Keep the written accidental: a `b` in the token stays a flat name, a `#`
 * stays a sharp name. The octave is adjusted when a theoretical spelling
 * (B#3) would otherwise land on the wrong octave of its enharmonic name.
 */
function spelledNote(token: string): string | null {
  const midi = midiOf(token);
  if (midi == null) return null;
  const pc = spellPitchClass(token, token.includes('b'));
  const oct = Note.octave(token);
  if (oct == null) return null;
  const direct = `${pc}${oct}`;
  if (midiOf(direct) === midi) return direct;
  for (const delta of [1, -1, 2, -2]) {
    const candidate = `${pc}${oct + delta}`;
    if (midiOf(candidate) === midi) return candidate;
  }
  return null;
}

/**
 * Parse exported tuning text back into note names. Accepts space- or
 * comma-separated note names (with octave), e.g. "D2, G2, C3 F3 A3 D4".
 * Returns null unless there are 2–12 real notes. Input spelling is kept:
 * "Gb3" stays "Gb3" and "F#3" stays "F#3".
 */
export function parseTuningText(text: string): string[] | null {
  const tokens = text.trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length < 2 || tokens.length > MAX_TUNING_STRINGS) return null;
  const notes: string[] = [];
  for (const tok of tokens) {
    const note = spelledNote(tok);
    if (note == null) return null; // must be a real note *with* an octave
    notes.push(note);
  }
  return notes;
}
