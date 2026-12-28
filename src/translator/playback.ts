import { noteNameFromMidi } from './pitch';
import type { Score } from './types';
import type { TimedChord } from '../utils/audio';

/** Flatten a score into timed chords for the shared audio engine. */
export function scoreToTimedChords(score: Score, fifths = score.keyFifths): TimedChord[] {
  const events: TimedChord[] = [];
  for (const measure of score.measures) {
    const byOnset = new Map<number, { notes: string[]; duration: number }>();
    let measureEnd = 0;
    for (const note of measure.notes) {
      measureEnd = Math.max(measureEnd, note.onset + note.duration);
      const slot = byOnset.get(note.onset) ?? { notes: [], duration: note.duration };
      slot.duration = Math.max(slot.duration, note.duration);
      if (note.pitch && !note.unplayable) slot.notes.push(noteNameFromMidi(note.pitch.midi, fifths));
      else if (note.pitch) slot.notes.push(noteNameFromMidi(note.pitch.midi, fifths));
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
      });
    });
  }
  return events;
}
