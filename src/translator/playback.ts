import { noteNameFromMidi } from './pitch';
import type { Score, ScoreNote } from './types';
import type { GuitarNote } from '../audio/types';
import type { TimedChord } from '../utils/audio';

function techniquesOf(note: ScoreNote): string[] {
  const techniques: string[] = [];
  if (note.dead) techniques.push('dead-note');
  if (note.ghost) techniques.push('ghost-note');
  if (note.palmMute) techniques.push('palm-mute');
  if (note.letRing) techniques.push('let-ring');
  if (note.harmonic != null) techniques.push('harmonic');
  if (note.bendSemitones) techniques.push('bend');
  if (note.bendRelease) techniques.push('release');
  if (note.percussive === 'S') techniques.push('slap');
  if (note.percussive === 'Th') techniques.push('thump');
  if (note.percussive === 'Pop') techniques.push('pop');
  for (const tech of note.techniques) {
    if (tech === 'h') techniques.push('hammer-on');
    if (tech === 'p') techniques.push('pull-off');
    if (tech === '/' || tech === '\\') techniques.push('slide');
    if (tech === 'b') techniques.push('bend');
    if (tech === '~') techniques.push('vibrato');
    if (tech === 'x') techniques.push('dead-note');
    if (tech === 't') techniques.push('tap');
  }
  return [...new Set(techniques)];
}

function voiceFromScoreNote(note: ScoreNote, secondsHint: number): GuitarNote | null {
  if (!note.pitch && !note.dead) return null;
  const midi = note.pitch?.midi ?? 0;
  return {
    hz: midi > 0 ? 440 * 2 ** ((midi - 69) / 12) : 0,
    midi,
    duration: secondsHint,
    velocity: note.ghost ? 64 : 104,
    string: note.string == null ? undefined : note.string + 1,
    dead: note.dead,
    techniques: techniquesOf(note),
    harmonic_type: note.harmonicKind,
    bend_amount: note.bendSemitones,
    color: note.dead ? 'thud' : note.palmMute ? 'damped' : note.ghost ? 'ghost' : note.harmonic != null ? 'harmonic' : 'pluck',
  };
}

/** Flatten a score into timed chords for the shared audio engine. */
export function scoreToTimedChords(score: Score, fifths = score.keyFifths): TimedChord[] {
  const events: TimedChord[] = [];
  for (const measure of score.measures) {
    const byOnset = new Map<number, { notes: string[]; voices: GuitarNote[]; duration: number }>();
    let measureEnd = 0;
    for (const note of measure.notes) {
      measureEnd = Math.max(measureEnd, note.onset + note.duration);
      const slot = byOnset.get(note.onset) ?? { notes: [], voices: [], duration: note.duration };
      slot.duration = Math.max(slot.duration, note.duration);
      if (note.pitch && !note.unplayable) slot.notes.push(noteNameFromMidi(note.pitch.midi, fifths));
      else if (note.pitch) slot.notes.push(noteNameFromMidi(note.pitch.midi, fifths));
      const voice = voiceFromScoreNote(note, note.duration / score.divisions);
      if (voice) slot.voices.push(voice);
      byOnset.set(note.onset, slot);
    }
    const onsets = [...byOnset.keys()].sort((a, b) => a - b);
    if (!onsets.length) {
      events.push({ notes: [], quarters: measure.beats * (4 / measure.beatType) });
      continue;
    }
    onsets.forEach((onset, index) => {
      const slot = byOnset.get(onset)!;
      const next = onsets[index + 1] ?? measureEnd;
      const ticks = Math.max(slot.duration, next - onset);
      events.push({
        notes: [...new Set(slot.notes)],
        quarters: ticks / score.divisions,
        voices: slot.voices,
      });
    });
  }
  return events;
}
