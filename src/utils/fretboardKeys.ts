/** One fretboard cell. `string` is 0 at the lowest (thickest) string. */
export type FretCell = {
  string: number;
  fret: number;
};

/** Frets the board draws, matching Fretboard's open-string plus finger-fret columns. */
export function fretNumbersBetween(lo: number, hi: number): number[] {
  const firstFinger = Math.max(lo, 1);
  const lastFinger = Math.max(hi, firstFinger);
  const frets: number[] = [];
  if (lo <= 0) frets.push(0);
  for (let fret = firstFinger; fret <= lastFinger; fret++) frets.push(fret);
  return frets;
}

/**
 * First cell in reading order: the top string, at the visual left edge.
 * Left-handed boards mirror, so that edge is the highest fret.
 */
export function initialFretboardCell(
  stringCount: number,
  frets: readonly number[],
  leftHanded: boolean,
): FretCell {
  const string = Math.max(0, stringCount - 1);
  const fret = frets[leftHanded ? frets.length - 1 : 0] ?? 0;
  return { string, fret };
}

export function clampFretCell(cell: FretCell, stringCount: number, frets: readonly number[]): FretCell {
  const string = Math.min(Math.max(0, cell.string), Math.max(0, stringCount - 1));
  const fret = frets.includes(cell.fret) ? cell.fret : (frets[0] ?? 0);
  return { string, fret };
}

type MoveOptions = {
  stringCount: number;
  /** Ascending fret numbers, left to right for a right-handed board. */
  frets: readonly number[];
  leftHanded: boolean;
};

/**
 * Move one cell. Arrow keys follow the picture: left-handed flips left/right,
 * Home, and End. Up moves toward the highest string. Returns null when `key`
 * is not a move, and the same cell when the move would leave the grid.
 */
export function moveFretboardCell(current: FretCell, key: string, options: MoveOptions): FretCell | null {
  const { stringCount, frets, leftHanded } = options;
  const fretIndex = frets.indexOf(current.fret);
  if (fretIndex < 0 || frets.length === 0) return null;

  const atFret = (index: number): FretCell => {
    const next = Math.min(Math.max(0, index), frets.length - 1);
    return { string: current.string, fret: frets[next] };
  };

  // Visual right walks up the fret numbers, except on a mirrored board.
  const visualDelta = (direction: -1 | 1) => fretIndex + (leftHanded ? -direction : direction);

  switch (key) {
    case 'ArrowLeft':
      return atFret(visualDelta(-1));
    case 'ArrowRight':
      return atFret(visualDelta(1));
    case 'ArrowUp':
      return { string: Math.min(stringCount - 1, current.string + 1), fret: current.fret };
    case 'ArrowDown':
      return { string: Math.max(0, current.string - 1), fret: current.fret };
    case 'Home':
      return atFret(leftHanded ? frets.length - 1 : 0);
    case 'End':
      return atFret(leftHanded ? 0 : frets.length - 1);
    default:
      return null;
  }
}
