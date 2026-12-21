import { describe, expect, it } from 'vitest';
import {
  isChordSymbolToken,
  parseChordSymbol,
  suggestChordCompletions,
} from './chordSymbol';

describe('parseChordSymbol', () => {
  it('parses major, minor, and accidental roots', () => {
    expect(parseChordSymbol('C')).toMatchObject({ ok: true, chord: { symbol: 'C', quality: '' } });
    expect(parseChordSymbol('F#')).toMatchObject({ ok: true, chord: { root: 'F#', quality: '' } });
    expect(parseChordSymbol('Bb')).toMatchObject({ ok: true, chord: { root: 'Bb', rootCanonical: 'A#' } });
    expect(parseChordSymbol('Dm')).toMatchObject({ ok: true, chord: { symbol: 'Dm', quality: 'm' } });
    expect(parseChordSymbol('F#m')).toMatchObject({ ok: true, chord: { symbol: 'F#m' } });
    expect(parseChordSymbol('Am')).toMatchObject({ ok: true, chord: { symbol: 'Am' } });
  });

  it('parses diminished, half-diminished, and augmented aliases', () => {
    expect(parseChordSymbol('Edim')).toMatchObject({ ok: true, chord: { quality: 'dim' } });
    expect(parseChordSymbol('E°')).toMatchObject({ ok: true, chord: { quality: 'dim', symbol: 'Edim' } });
    expect(parseChordSymbol('Cdim7')).toMatchObject({ ok: true, chord: { quality: 'dim7' } });
    expect(parseChordSymbol('C°7')).toMatchObject({ ok: true, chord: { quality: 'dim7' } });
    expect(parseChordSymbol('Bm7b5')).toMatchObject({ ok: true, chord: { quality: 'm7b5' } });
    expect(parseChordSymbol('Bø7')).toMatchObject({ ok: true, chord: { quality: 'm7b5', symbol: 'Bm7b5' } });
    expect(parseChordSymbol('Caug')).toMatchObject({ ok: true, chord: { quality: 'aug' } });
    expect(parseChordSymbol('C+')).toMatchObject({ ok: true, chord: { quality: 'aug', symbol: 'Caug' } });
  });

  it('parses sevenths, sixths, sus, add, ninths, and power chords', () => {
    for (const [raw, quality] of [
      ['G7', '7'],
      ['Cmaj7', 'maj7'],
      ['Dm7', 'm7'],
      ['C6', '6'],
      ['Cm6', 'm6'],
      ['Csus2', 'sus2'],
      ['Csus4', 'sus4'],
      ['Cadd9', 'add9'],
      ['C9', '9'],
      ['Cm9', 'm9'],
      ['Cmaj9', 'maj9'],
      ['C5', '5'],
    ] as const) {
      expect(parseChordSymbol(raw)).toMatchObject({ ok: true, chord: { quality } });
    }
  });

  it('parses slash chords', () => {
    expect(parseChordSymbol('Am/F#')).toMatchObject({
      ok: true,
      chord: { root: 'A', quality: 'm', bass: 'F#', symbol: 'Am/F#' },
    });
    expect(parseChordSymbol('C/G')).toMatchObject({ ok: true, chord: { bass: 'G', symbol: 'C/G' } });
    expect(parseChordSymbol('Dm/F')).toMatchObject({ ok: true, chord: { bass: 'F', symbol: 'Dm/F' } });
  });

  it('handles enharmonic roots cleanly', () => {
    expect(parseChordSymbol('Db')).toMatchObject({ ok: true, chord: { root: 'Db', rootCanonical: 'C#' } });
    expect(parseChordSymbol('C#m')).toMatchObject({ ok: true, chord: { root: 'C#', rootCanonical: 'C#' } });
    expect(parseChordSymbol('A#')).toMatchObject({ ok: true, chord: { rootCanonical: 'A#' } });
  });

  it('returns helpful errors for invalid input', () => {
    expect(parseChordSymbol('')).toMatchObject({ ok: false });
    expect(parseChordSymbol('Hmin')).toMatchObject({ ok: false });
    expect(parseChordSymbol('Cxxyz')).toMatchObject({ ok: false });
    expect(parseChordSymbol('C/')).toMatchObject({ ok: false });
    expect(parseChordSymbol('C/H')).toMatchObject({ ok: false });
  });
});

describe('isChordSymbolToken', () => {
  it('distinguishes absolute chords from Roman numerals', () => {
    expect(isChordSymbolToken('Dm')).toBe(true);
    expect(isChordSymbolToken('Edim')).toBe(true);
    expect(isChordSymbolToken('Am/F#')).toBe(true);
    expect(isChordSymbolToken('I')).toBe(false);
    expect(isChordSymbolToken('ii')).toBe(false);
    expect(isChordSymbolToken('V7')).toBe(false);
    expect(isChordSymbolToken('bVII')).toBe(false);
    expect(isChordSymbolToken('V7/ii')).toBe(false);
    expect(isChordSymbolToken('vii°/IV')).toBe(false);
  });
});

describe('suggestChordCompletions', () => {
  it('offers quality completions after a root', () => {
    const suggestions = suggestChordCompletions('D');
    expect(suggestions).toContain('D');
    expect(suggestions).toContain('Dm');
    expect(suggestions.some((s) => s.startsWith('D'))).toBe(true);
  });

  it('narrows when a quality prefix is typed', () => {
    const suggestions = suggestChordCompletions('Dm');
    expect(suggestions[0]).toBe('Dm');
  });
});
