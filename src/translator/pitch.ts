import type { Accidental, NoteType, ScorePitch } from './types';

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_SPELL: { step: string; alter: number }[] = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];
const FLAT_SPELL: { step: string; alter: number }[] = [
  { step: 'C', alter: 0 },
  { step: 'D', alter: -1 },
  { step: 'D', alter: 0 },
  { step: 'E', alter: -1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'G', alter: -1 },
  { step: 'G', alter: 0 },
  { step: 'A', alter: -1 },
  { step: 'A', alter: 0 },
  { step: 'B', alter: -1 },
  { step: 'B', alter: 0 },
];

const KEY_SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const KEY_FLATS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function midiOfPitch(step: string, alter: number, octave: number): number {
  return (octave + 1) * 12 + (STEP_PC[step] ?? 0) + alter;
}

export function pitchFromMidi(midi: number, fifths = 0): ScorePitch {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const spell = fifths < 0 ? FLAT_SPELL[pc] : SHARP_SPELL[pc];
  return { midi, step: spell.step, alter: spell.alter, octave };
}

export function pitchFromParts(step: string, alter: number, octave: number): ScorePitch {
  return { midi: midiOfPitch(step, alter, octave), step, alter, octave };
}

/** Guitar music is written an octave above sounding pitch. */
export function writtenPitch(pitch: ScorePitch): ScorePitch {
  return { ...pitch, midi: pitch.midi + 12, octave: pitch.octave + 1 };
}

export function midiFromNoteName(name: string): number | null {
  const match = /^([A-Ga-g])([#b]{0,2})(-?\d+)$/.exec(name.trim());
  if (!match) return null;
  const alter = [...match[2]].reduce((sum, mark) => sum + (mark === '#' ? 1 : -1), 0);
  return midiOfPitch(match[1].toUpperCase(), alter, Number(match[3]));
}

/** Sounding pitch of a natural harmonic at `fret` above an open string. */
export function harmonicMidi(openMidi: number, fret: number): number {
  const interval: Record<number, number> = {
    12: 12,
    24: 24,
    7: 19,
    19: 19,
    5: 24,
    9: 28,
    16: 28,
    4: 28,
    3: 31,
    15: 31,
    2: 36,
  };
  return openMidi + (interval[fret] ?? fret);
}

/** Tapped/artificial harmonic sounds at the tap-node fret. */
export function tappedHarmonicMidi(openMidi: number, tapNode: number): number {
  return openMidi + tapNode;
}

export function noteNameFromMidi(midi: number, fifths = 0): string {
  const pitch = pitchFromMidi(midi, fifths);
  const acc = pitch.alter > 0 ? '#'.repeat(pitch.alter) : pitch.alter < 0 ? 'b'.repeat(-pitch.alter) : '';
  return `${pitch.step}${acc}${pitch.octave}`;
}

export function keyAlterForStep(step: string, fifths: number): number {
  if (fifths > 0 && KEY_SHARPS.slice(0, fifths).includes(step)) return 1;
  if (fifths < 0 && KEY_FLATS.slice(0, -fifths).includes(step)) return -1;
  return 0;
}

export function accidentalFor(pitch: ScorePitch, fifths: number, shown: number | null): Accidental | null {
  if (shown != null && shown === pitch.alter) return null;
  const expected = shown ?? keyAlterForStep(pitch.step, fifths);
  if (pitch.alter === expected) return null;
  if (pitch.alter === 2) return 'double-sharp';
  if (pitch.alter === -2) return 'double-flat';
  if (pitch.alter === 1) return 'sharp';
  if (pitch.alter === -1) return 'flat';
  return 'natural';
}

const TYPE_QUARTERS: Record<NoteType, number> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
};

export function quartersOf(type: NoteType, dots: number): number {
  let value = TYPE_QUARTERS[type];
  let add = value;
  for (let i = 0; i < dots; i++) {
    add /= 2;
    value += add;
  }
  return value;
}

export function typeFromQuarters(quarters: number): { type: NoteType; dots: number } {
  const candidates: { type: NoteType; dots: number; q: number }[] = [];
  (Object.keys(TYPE_QUARTERS) as NoteType[]).forEach((type) => {
    for (const dots of [0, 1, 2]) {
      candidates.push({ type, dots, q: quartersOf(type, dots) });
    }
  });
  let best = candidates[0];
  let bestDiff = Math.abs(quarters - best.q);
  for (const item of candidates) {
    const diff = Math.abs(quarters - item.q);
    if (diff < bestDiff - 1e-6) {
      best = item;
      bestDiff = diff;
    }
  }
  return { type: best.type, dots: best.dots };
}

export function durationDivisions(type: NoteType, dots: number, divisions: number): number {
  return Math.max(1, Math.round(quartersOf(type, dots) * divisions));
}

/** Diatonic staff steps from C0, used to place noteheads. */
export function diatonicIndex(step: string, octave: number): number {
  const order = 'CDEFGAB';
  return octave * 7 + order.indexOf(step);
}

/** Treble staff: 0 is the bottom line (E4). Positive goes up. */
export function trebleStaffPos(step: string, octave: number): number {
  return diatonicIndex(step, octave) - diatonicIndex('E', 4);
}

/** Bass staff: 0 is the bottom line (G2). Positive goes up. Line 4 is F3. */
export function bassStaffPos(step: string, octave: number): number {
  return diatonicIndex(step, octave) - diatonicIndex('G', 2);
}

export type ScoreClef = 'treble' | 'bass';

/** Staff position of a written pitch on the active clef. */
export function staffPosForClef(step: string, octave: number, clef: ScoreClef): number {
  return clef === 'bass' ? bassStaffPos(step, octave) : trebleStaffPos(step, octave);
}
