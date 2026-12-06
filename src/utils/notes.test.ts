import { describe, it, expect } from 'vitest';
import {
  findTuningPreset,
  sameTuning,
  frequencyToNote,
  midiOf,
  noteToFrequency,
  pitchClassesInWindow,
  prefersFlatKey,
  scaleUsesFlats,
  spellChordSymbol,
  spellKeyRoot,
  spellPitchClass,
  tuningUsesFlats,
  TUNINGS,
} from './notes';

describe('frequencyToNote', () => {
  it('maps A4 = 440Hz to A4 with 0 cents', () => {
    const d = frequencyToNote(440);
    expect(d).not.toBeNull();
    expect(d!.name).toBe('A4');
    expect(d!.pc).toBe('A');
    expect(d!.octave).toBe(4);
    expect(d!.midi).toBe(69);
    expect(d!.cents).toBe(0);
  });

  it('maps standard low E (82.41Hz) to E2', () => {
    const d = frequencyToNote(82.41);
    expect(d!.pc).toBe('E');
    expect(d!.octave).toBe(2);
    expect(Math.abs(d!.cents)).toBeLessThanOrEqual(1);
  });

  it('reports a slightly sharp pitch as positive cents', () => {
    // ~quarter tone above A4
    const d = frequencyToNote(440 * Math.pow(2, 25 / 1200));
    expect(d!.name).toBe('A4');
    expect(d!.cents).toBeGreaterThan(20);
    expect(d!.cents).toBeLessThan(30);
  });

  it('reports a slightly flat pitch as negative cents', () => {
    const d = frequencyToNote(440 * Math.pow(2, -25 / 1200));
    expect(d!.name).toBe('A4');
    expect(d!.cents).toBeLessThan(-20);
    expect(d!.cents).toBeGreaterThan(-30);
  });

  it('rejects invalid input', () => {
    expect(frequencyToNote(0)).toBeNull();
    expect(frequencyToNote(-100)).toBeNull();
    expect(frequencyToNote(NaN)).toBeNull();
  });
});

describe('noteToFrequency', () => {
  it('gives 440Hz for A4', () => {
    expect(noteToFrequency('A4')).toBeCloseTo(440, 1);
  });
  it('round-trips with frequencyToNote', () => {
    const f = noteToFrequency('E2')!;
    expect(frequencyToNote(f)!.name).toBe('E2');
  });
});

describe('extended-range tunings', () => {
  it('uses the documented 7- and 8-string pitches', () => {
    const byId = Object.fromEntries(TUNINGS.map((t) => [t.id, t]));
    expect(byId['standard-7'].strings).toEqual(['B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(byId['drop-a'].strings).toEqual(['A1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(byId['high-a-7'].strings).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4', 'A4']);
    expect(byId['standard-8'].strings).toEqual(['F#1', 'B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(byId['drop-e'].strings).toEqual(['E1', 'B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(byId.facgce.strings).toEqual(['F2', 'A2', 'C3', 'G3', 'C4', 'E4']);
    for (const id of ['standard-7', 'drop-a', 'high-a-7', 'standard-8', 'drop-e', 'facgce']) {
      expect(byId[id].sources?.length, id).toBeGreaterThan(0);
      for (const open of byId[id].strings) expect(midiOf(open), open).not.toBeNull();
    }
  });

  it('recognises a preset when the pitches and octaves match', () => {
    expect(findTuningPreset(['B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4'])?.id).toBe('standard-7');
    expect(findTuningPreset(['E1', 'B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4'])?.id).toBe('drop-e');
  });

  it('treats enharmonic spellings with the same octave as the same tuning', () => {
    const flats = ['Db2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];
    const sharps = ['C#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4'];
    expect(sameTuning(flats, sharps)).toBe(true);
    expect(sameTuning(['Db2'], ['C#3'])).toBe(false);
    expect(sameTuning(['E2', 'A2'], ['E2'])).toBe(false);
    expect(findTuningPreset(sharps)?.id).toBe('drop-db');
  });
});

describe('pitchClassesInWindow', () => {
  it('limits a drill to naturals on the low string', () => {
    const standard = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
    expect(pitchClassesInWindow(standard, [0, 0], [0, 4], true)).toEqual(['E', 'F', 'G']);
    expect(pitchClassesInWindow(standard, [4, 5], [0, 0], false)).toEqual(['E', 'B']);
  });
});

describe('flat spelling', () => {
  it('uses flats for F, Bb, Eb, Ab, and Db, including their sharp names', () => {
    for (const root of ['F', 'Bb', 'A#', 'Eb', 'D#', 'Ab', 'G#', 'Db', 'C#']) {
      expect(prefersFlatKey(root), root).toBe(true);
    }
    expect(prefersFlatKey('G')).toBe(false);
    expect(prefersFlatKey('F#')).toBe(false);
    expect(spellPitchClass('A#', true)).toBe('Bb');
    expect(spellPitchClass('D#', true)).toBe('Eb');
    expect(spellPitchClass('C#', true)).toBe('Db');
    expect(spellPitchClass('F#', false)).toBe('F#');
    expect(spellChordSymbol('A#maj7', true)).toBe('Bbmaj7');
  });

  it('treats a flat-spelled tuning as a flat board', () => {
    expect(tuningUsesFlats(['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'])).toBe(true);
    expect(tuningUsesFlats(['E2', 'A2', 'D3', 'G3', 'B3', 'E4'])).toBe(false);
  });

  it('keeps C# sharp and respells A#, D#, and G# on their own', () => {
    expect(spellKeyRoot('C#')).toBe('C#');
    expect(spellKeyRoot('A#')).toBe('Bb');
    expect(spellKeyRoot('D#')).toBe('Eb');
    expect(spellKeyRoot('G#')).toBe('Ab');
    expect(spellKeyRoot('F#')).toBe('F#');
    expect(spellKeyRoot('F')).toBe('F');
    expect(spellKeyRoot('B')).toBe('B');
  });
});

describe('scaleUsesFlats', () => {
  const standard = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
  const halfStep = ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];

  it('keeps C# sharp and spells Bb, Eb, Ab, and F with flats', () => {
    expect(scaleUsesFlats('C#', standard)).toBe(false);
    expect(scaleUsesFlats('F#', standard)).toBe(false);
    expect(scaleUsesFlats('G', standard)).toBe(false);
    expect(scaleUsesFlats('A#', standard)).toBe(true);
    expect(scaleUsesFlats('Bb', standard)).toBe(true);
    expect(scaleUsesFlats('D#', standard)).toBe(true);
    expect(scaleUsesFlats('Eb', standard)).toBe(true);
    expect(scaleUsesFlats('G#', standard)).toBe(true);
    expect(scaleUsesFlats('Ab', standard)).toBe(true);
    expect(scaleUsesFlats('F', standard)).toBe(true);
  });

  it('lets a flat-spelled tuning force flats, including C#', () => {
    expect(scaleUsesFlats('C#', halfStep)).toBe(true);
    expect(scaleUsesFlats('G', halfStep)).toBe(true);
  });
});
