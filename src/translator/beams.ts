/** Beam thickness stacking, stem caps, and fractional secondary/tertiary hooks. */

export const STEM_STROKE = 1.2;
export const BEAM_STACK = 4.2;
export const BEAM_STUB = 9;

export interface BeamStem {
  x: number;
  /** 1 = eighth, 2 = 16th, 3 = 32nd. */
  level: number;
}

export interface BeamStroke {
  x1: number;
  x2: number;
  /** 0 = primary eighth beam, 1 = 16th, 2 = 32nd. */
  level: number;
  stub: boolean;
}

export function durationBeamLevel(type: string): number {
  if (type === '32nd' || type === '64th') return 3;
  if (type === '16th') return 2;
  if (type === 'eighth') return 1;
  return 0;
}

function stubPointsRight(index: number, count: number): boolean {
  if (index <= 0) return true;
  if (index >= count - 1) return false;
  return index < count / 2;
}

/**
 * Draw each beam level only across consecutive stems that actually carry it.
 * A lone 16th/32nd next to longer notes gets an inward stub of `BEAM_STUB` px.
 * Every stroke is extended by half the stem stroke so the beam caps the stem.
 */
export function beamStrokes(stems: BeamStem[], stubLen = BEAM_STUB): BeamStroke[] {
  if (stems.length < 2) return [];
  const half = STEM_STROKE / 2;
  const maxLevel = Math.max(...stems.map((stem) => stem.level));
  const strokes: BeamStroke[] = [];

  for (let level = 1; level <= maxLevel; level++) {
    let index = 0;
    while (index < stems.length) {
      if (stems[index].level < level) {
        index += 1;
        continue;
      }
      let end = index;
      while (end + 1 < stems.length && stems[end + 1].level >= level) end += 1;
      if (end > index) {
        strokes.push({
          x1: stems[index].x - half,
          x2: stems[end].x + half,
          level: level - 1,
          stub: false,
        });
      } else {
        const x = stems[index].x;
        if (stubPointsRight(index, stems.length)) {
          strokes.push({ x1: x - half, x2: x + stubLen, level: level - 1, stub: true });
        } else {
          strokes.push({ x1: x - stubLen, x2: x + half, level: level - 1, stub: true });
        }
      }
      index = end + 1;
    }
  }
  return strokes;
}

/** Collapse chord tones that share a stem x, keeping the shortest duration's beam level. */
export function uniqueBeamStems(stems: BeamStem[]): BeamStem[] {
  const unique: BeamStem[] = [];
  for (const stem of stems) {
    const last = unique[unique.length - 1];
    if (last && Math.abs(last.x - stem.x) < 0.05) {
      last.level = Math.max(last.level, stem.level);
      continue;
    }
    unique.push({ x: stem.x, level: stem.level });
  }
  return unique;
}
