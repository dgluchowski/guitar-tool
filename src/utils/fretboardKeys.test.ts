import { describe, expect, it } from 'vitest';
import { initialFretboardCell, moveFretboardCell, type FretCell } from './fretboardKeys';

const frets = [0, 1, 2, 3];
const right = { stringCount: 6, frets, leftHanded: false };
const left = { stringCount: 6, frets, leftHanded: true };
const here: FretCell = { string: 2, fret: 1 };

describe('fretboard roving keys', () => {
  it('walks right-handed arrows toward higher frets and the higher string', () => {
    expect(moveFretboardCell(here, 'ArrowRight', right)).toEqual({ string: 2, fret: 2 });
    expect(moveFretboardCell(here, 'ArrowLeft', right)).toEqual({ string: 2, fret: 0 });
    expect(moveFretboardCell(here, 'ArrowUp', right)).toEqual({ string: 3, fret: 1 });
    expect(moveFretboardCell(here, 'ArrowDown', right)).toEqual({ string: 1, fret: 1 });
    expect(moveFretboardCell(here, 'Home', right)).toEqual({ string: 2, fret: 0 });
    expect(moveFretboardCell(here, 'End', right)).toEqual({ string: 2, fret: 3 });
  });

  it('mirrors left, right, Home, and End when the board is left-handed', () => {
    expect(moveFretboardCell(here, 'ArrowRight', left)).toEqual({ string: 2, fret: 0 });
    expect(moveFretboardCell(here, 'ArrowLeft', left)).toEqual({ string: 2, fret: 2 });
    expect(moveFretboardCell(here, 'Home', left)).toEqual({ string: 2, fret: 3 });
    expect(moveFretboardCell(here, 'End', left)).toEqual({ string: 2, fret: 0 });
    expect(moveFretboardCell(here, 'ArrowUp', left)).toEqual({ string: 3, fret: 1 });
    expect(moveFretboardCell(here, 'ArrowDown', left)).toEqual({ string: 1, fret: 1 });
  });

  it('stays on the edge cell instead of wrapping', () => {
    expect(moveFretboardCell({ string: 0, fret: 0 }, 'ArrowDown', right)).toEqual({ string: 0, fret: 0 });
    expect(moveFretboardCell({ string: 0, fret: 0 }, 'ArrowLeft', right)).toEqual({ string: 0, fret: 0 });
    expect(moveFretboardCell({ string: 5, fret: 3 }, 'ArrowUp', right)).toEqual({ string: 5, fret: 3 });
    expect(moveFretboardCell({ string: 5, fret: 3 }, 'ArrowRight', right)).toEqual({ string: 5, fret: 3 });
    expect(moveFretboardCell({ string: 2, fret: 3 }, 'ArrowLeft', left)).toEqual({ string: 2, fret: 3 });
    expect(moveFretboardCell({ string: 2, fret: 0 }, 'ArrowRight', left)).toEqual({ string: 2, fret: 0 });
  });

  it('leaves Enter and Space for the cell click handler', () => {
    expect(moveFretboardCell(here, 'Enter', right)).toBeNull();
    expect(moveFretboardCell(here, ' ', right)).toBeNull();
    expect(moveFretboardCell(here, 'Tab', left)).toBeNull();
  });

  it('starts on the visual top-left cell', () => {
    expect(initialFretboardCell(6, frets, false)).toEqual({ string: 5, fret: 0 });
    expect(initialFretboardCell(6, frets, true)).toEqual({ string: 5, fret: 3 });
  });
});
