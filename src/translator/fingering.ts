import { midiFromNoteName } from './pitch';
import type { PositionPref, Score, ScoreNote } from './types';
import { highestScoreFret, translatorMaxFret } from './types';

interface Placement {
  string: number;
  fret: number;
  midi: number;
}

function openMidis(tuning: string[]): number[] {
  return tuning.map((note) => midiFromNoteName(note) ?? 0);
}

function candidates(midi: number, opens: number[], maxFret: number): Placement[] {
  const found: Placement[] = [];
  for (let string = 0; string < opens.length; string++) {
    const fret = midi - opens[string];
    if (fret >= 0 && fret <= maxFret) found.push({ string, fret, midi });
  }
  return found;
}

function assignments(midis: number[], opens: number[], maxFret: number): Placement[][] {
  const results: Placement[][] = [];
  const walk = (index: number, used: Set<number>, acc: Placement[]) => {
    if (index === midis.length) {
      results.push(acc.map((item) => ({ ...item })));
      return;
    }
    for (const placement of candidates(midis[index], opens, maxFret)) {
      if (used.has(placement.string)) continue;
      used.add(placement.string);
      acc.push(placement);
      walk(index + 1, used, acc);
      acc.pop();
      used.delete(placement.string);
    }
  };
  walk(0, new Set(), []);
  return results;
}

function assignmentCost(placements: Placement[], previousAnchor: number | null, pref: PositionPref): number {
  const frets = placements.filter((item) => item.fret > 0).map((item) => item.fret);
  const anchor = frets.length ? Math.min(...frets) : 0;
  const span = frets.length >= 2 ? Math.max(...frets) - Math.min(...frets) : 0;
  let cost = span * 2 + anchor * 0.04;
  if (span > 4) cost += (span - 4) * 4;
  if (previousAnchor != null) cost += Math.abs(anchor - previousAnchor) * 1.3;
  for (const item of placements) {
    if (item.fret === 0 && anchor > 7) cost += 2.5;
    else if (item.fret === 0) cost -= 0.15;
  }
  if (pref === 'open') cost += anchor * 0.8;
  if (pref === 'mid') cost += Math.abs(anchor - 7) * 0.7;
  return cost;
}

function fingerEvents(events: number[][], tuning: string[], maxFret: number, pref: PositionPref): (Placement[] | null)[] {
  const opens = openMidis(tuning);
  const tables: Placement[][][] = events.map((event) => {
    const options = assignments(event, opens, maxFret);
    const comfortable = options.filter((option) => {
      const frets = option.filter((item) => item.fret > 0).map((item) => item.fret);
      const span = frets.length >= 2 ? Math.max(...frets) - Math.min(...frets) : 0;
      return span <= 5;
    });
    return comfortable.length ? comfortable : options;
  });

  const dp: { cost: number; prev: number | null }[][] = [];
  for (let index = 0; index < tables.length; index++) {
    const options = tables[index];
    const row: { cost: number; prev: number | null }[] = [];
    if (!options.length) {
      dp.push(row);
      continue;
    }
    for (const option of options) {
      if (index === 0 || !dp[index - 1].length) {
        row.push({ cost: assignmentCost(option, null, pref), prev: null });
        continue;
      }
      let best: { cost: number; prev: number | null } | null = null;
      for (let prevIndex = 0; prevIndex < tables[index - 1].length; prevIndex++) {
        const prev = tables[index - 1][prevIndex];
        const prevFrets = prev.filter((item) => item.fret > 0).map((item) => item.fret);
        const anchor = prevFrets.length ? Math.min(...prevFrets) : 0;
        let total = dp[index - 1][prevIndex].cost + assignmentCost(option, anchor, pref);
        if (option.length === 1 && prev.length === 1) {
          const jump = Math.abs(option[0].fret - prev[0].fret);
          const hop = Math.abs(option[0].string - prev[0].string);
          total += hop * 0.45;
          if (option[0].fret && prev[0].fret) {
            total += jump * 0.35;
            if (jump > 4) total += (jump - 4) * 1.5;
          }
        }
        if (!best || total < best.cost) best = { cost: total, prev: prevIndex };
      }
      row.push(best ?? { cost: 0, prev: null });
    }
    dp.push(row);
  }

  const chosen: (Placement[] | null)[] = events.map(() => null);
  let index = events.length - 1;
  while (index >= 0) {
    if (!tables[index].length) {
      index -= 1;
      continue;
    }
    let cursor = 0;
    for (let i = 1; i < dp[index].length; i++) {
      if (dp[index][i].cost < dp[index][cursor].cost) cursor = i;
    }
    while (index >= 0 && tables[index].length) {
      chosen[index] = tables[index][cursor];
      const prev = dp[index][cursor]?.prev;
      index -= 1;
      if (prev == null) break;
      cursor = prev;
    }
  }
  return chosen;
}

function eventGroups(notes: ScoreNote[]): ScoreNote[][] {
  const groups: ScoreNote[][] = [];
  for (const note of notes) {
    if (note.rest || (!note.pitch && !note.dead)) continue;
    const last = groups[groups.length - 1];
    if (note.chord && last) last.push(note);
    else groups.push([note]);
  }
  return groups;
}

function hasExplicitPlacement(note: ScoreNote): boolean {
  if (note.rest) return false;
  if (note.dead && note.string != null) return true;
  if (note.harmonicKind === 'tapped' && note.string != null && (note.fret != null || note.tapFret != null)) return true;
  return note.string != null && note.fret != null;
}

function placementMatchesTuning(note: ScoreNote, tuning: string[], maxFret: number): boolean {
  if (!hasExplicitPlacement(note)) return false;
  if (note.string == null || note.string < 0 || note.string >= tuning.length) return false;
  if (note.dead) return true;
  if (note.fret == null || note.fret < 0 || note.fret > maxFret) return false;
  if (note.harmonic != null) return true;
  if (!note.pitch) return false;
  const opens = openMidis(tuning);
  return opens[note.string] + note.fret === note.pitch.midi;
}

function existingFingeringsValid(score: Score, tuning: string[], maxFret: number): boolean {
  let any = false;
  for (const measure of score.measures) {
    const used = new Map<string, Set<number>>();
    for (const note of measure.notes) {
      if (note.rest || (!note.pitch && !note.dead)) continue;
      if (!placementMatchesTuning(note, tuning, maxFret)) return false;
      const key = `${note.onset}:${note.voice}`;
      const set = used.get(key) ?? new Set<number>();
      if (note.string != null) {
        if (set.has(note.string)) return false;
        set.add(note.string);
      }
      used.set(key, set);
      any = true;
    }
  }
  return any;
}

export interface FingerOptions {
  maxFret?: number;
  position?: PositionPref;
  /** Keep source string/fret when they already match this tuning. */
  keepExisting?: boolean;
}

function cloneScore(score: Score): Score {
  return {
    ...score,
    measures: score.measures.map((measure) => ({
      ...measure,
      notes: measure.notes.map((note) => ({ ...note, techniques: [...note.techniques] })),
    })),
    warnings: [...score.warnings],
  };
}

/** Assign playable string/fret pairs for the current tuning. */
export function fingerScore(score: Score, tuning: string[], options: FingerOptions = {}): Score {
  const maxFret = translatorMaxFret(options.maxFret, highestScoreFret(score));
  const pref = options.position ?? 'auto';
  const next = cloneScore(score);

  if (options.keepExisting !== false && existingFingeringsValid(next, tuning, maxFret)) {
    next.sourceTuning = [...tuning];
    return next;
  }

  const opens = openMidis(tuning);
  const lowest = Math.min(...opens);
  const warnings = new Set(next.warnings);
  const keepExisting = options.keepExisting !== false;

  for (const measure of next.measures) {
    const groups = eventGroups(measure.notes);
    groups.forEach((group) => {
      const locked = group.filter(
        (note) => note.dead || (keepExisting && placementMatchesTuning(note, tuning, maxFret)),
      );
      const pending = group.filter((note) => !locked.includes(note) && note.pitch);
      const used = new Set(locked.map((note) => note.string).filter((string): string is number => string != null));
      if (!pending.length) return;

      const pitched = pending.map((note) => note.pitch!.midi);
      const fingered = fingerEvents([pitched], tuning, maxFret, pref)[0];
      pending.forEach((note, noteIndex) => {
        if (keepExisting && hasExplicitPlacement(note) && placementMatchesTuning(note, tuning, maxFret)) {
          return;
        }
        const midi = note.pitch!.midi;
        if (midi < lowest) {
          note.unplayable = true;
          note.string = null;
          note.fret = null;
          warnings.add('Some notes sit below the lowest open string in this tuning.');
          return;
        }
        let found = fingered?.[noteIndex];
        if (found && used.has(found.string)) {
          found = candidates(midi, opens, maxFret).find((item) => !used.has(item.string));
        }
        if (!found) {
          note.unplayable = true;
          note.string = null;
          note.fret = null;
          warnings.add('Some notes cannot be played in this tuning and fret range.');
          return;
        }
        used.add(found.string);
        note.string = found.string;
        note.fret = found.fret;
        note.unplayable = false;
      });
    });
  }
  next.warnings = [...warnings];
  next.sourceTuning = [...tuning];
  return next;
}

export function soundingMidis(score: Score): number[] {
  const midis: number[] = [];
  for (const measure of score.measures) {
    for (const note of measure.notes) {
      if (note.pitch) midis.push(note.pitch.midi);
    }
  }
  return midis;
}
