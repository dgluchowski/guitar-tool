import { describe, expect, it } from 'vitest';
import { parseChordSymbol } from './chordSymbol';
import {
  analyzeChordInKey,
  analyzeProgression,
  inferKeys,
  resolveMixedProgression,
  resolveProgressionToken,
  suggestNextChords,
} from './harmonicAnalysis';
import { resolveNumeral } from './keys';

describe('resolveNumeral secondary functions', () => {
  it('resolves secondary dominants and leading-tone chords', () => {
    expect(resolveNumeral('V7/ii', 'C', 'major')).toBe('A7');
    expect(resolveNumeral('V7/vi', 'C', 'major')).toBe('E7');
    expect(resolveNumeral('V/ii', 'C', 'major')).toBe('A');
    expect(resolveNumeral('vii°/IV', 'C', 'major')).toBe('Edim');
    expect(resolveNumeral('vii°/V', 'C', 'major')).toBe('F#dim');
  });
});

describe('resolveMixedProgression', () => {
  it('keeps absolute chord names while resolving numerals', () => {
    expect(resolveMixedProgression(['I', 'Dm', 'Edim', 'V7'], 'C', 'major')).toEqual([
      'C',
      'Dm',
      'Edim',
      'G7',
    ]);
  });

  it('resolves slash chords and secondary numerals', () => {
    expect(resolveProgressionToken('Am/F#', 'C', 'major')).toBe('Am/F#');
    expect(resolveProgressionToken('C/G', 'C', 'major')).toBe('C/G');
    expect(resolveProgressionToken('V7/ii', 'C', 'major')).toBe('A7');
  });
});

describe('analyzeChordInKey — Dm → Edim contexts', () => {
  it('labels Dm and Edim in C major', () => {
    expect(analyzeChordInKey('Dm', 'C', 'major')).toMatchObject({
      numeral: 'ii',
      kind: 'diatonic',
    });
    const edim = analyzeChordInKey('Edim', 'C', 'major');
    expect(edim.numeral).toMatch(/vii°\/IV|#ii°|vii°\/iv/i);
    expect(['leading-tone', 'chromatic', 'diatonic']).toContain(edim.kind);
  });

  it('labels Dm and Edim in A minor', () => {
    expect(analyzeChordInKey('Dm', 'A', 'minor')).toMatchObject({
      numeral: 'iv',
      kind: 'diatonic',
    });
    const edim = analyzeChordInKey('Edim', 'A', 'minor');
    // E is scale degree 5; Edim is not the natural v — often vii°/F (VI) or chromatic.
    expect(edim.numeral).not.toBe('?');
  });

  it('labels Dm and Edim in F major as vi → vii°', () => {
    expect(analyzeChordInKey('Dm', 'F', 'major')).toMatchObject({
      numeral: 'vi',
      kind: 'diatonic',
    });
    expect(analyzeChordInKey('Edim', 'F', 'major')).toMatchObject({
      numeral: 'vii°',
      kind: 'diatonic',
    });
  });

  it('detects secondary dominants', () => {
    expect(analyzeChordInKey('A7', 'C', 'major')).toMatchObject({
      numeral: 'V7/ii',
      kind: 'secondary',
    });
    expect(analyzeChordInKey('E7', 'C', 'major')).toMatchObject({
      numeral: 'V7/vi',
      kind: 'secondary',
    });
  });

  it('detects borrowed modal-interchange chords in major', () => {
    expect(analyzeChordInKey('Fm', 'C', 'major').numeral.toLowerCase()).toContain('iv');
    expect(analyzeChordInKey('Fm', 'C', 'major').kind).toBe('borrowed');
    expect(analyzeChordInKey('Bb', 'C', 'major').numeral.toLowerCase()).toMatch(/bvii|vii/);
    expect(analyzeChordInKey('Bb', 'C', 'major').kind).toBe('borrowed');
    expect(analyzeChordInKey('Ab', 'C', 'major').kind).toBe('borrowed');
  });

  it('analyzes slash chords without dropping the bass figure', () => {
    const slash = analyzeChordInKey('C/G', 'C', 'major');
    expect(slash.numeral.startsWith('I')).toBe(true);
    expect(slash.numeral).toContain('/');
  });
});

describe('inferKeys', () => {
  it('surfaces C major, A minor, and F major for Dm → Edim', () => {
    const keys = inferKeys(['Dm', 'Edim']);
    const labels = keys.map((k) => k.label);
    expect(labels.some((l) => /F major/i.test(l))).toBe(true);
    expect(labels.some((l) => /C major/i.test(l))).toBe(true);
    expect(labels.some((l) => /A minor/i.test(l))).toBe(true);
    // F major is a clean vi–vii° fit and should rank near the top.
    expect(keys[0].label).toMatch(/F major|C major|A minor/);
  });
});

describe('analyzeProgression', () => {
  it('returns per-chord numerals for a mixed progression', () => {
    const rows = analyzeProgression(['Dm', 'Edim'], 'C', 'major');
    expect(rows).toHaveLength(2);
    expect(rows[0].symbol).toBe('Dm');
    expect(rows[0].analysis.numeral).toBe('ii');
    expect(rows[1].symbol).toBe('Edim');
    expect(rows[1].analysis.numeral).toBeTruthy();
  });
});

describe('suggestNextChords', () => {
  it('after Dm → Edim, suggests F as a natural passing-diminished resolution', () => {
    const suggestions = suggestNextChords(['Dm', 'Edim'], 'C', 'major', 20);
    const symbols = suggestions.map((s) => s.symbol);
    expect(symbols).toContain('F');
    const f = suggestions.find((s) => s.symbol === 'F');
    expect(f?.category).toBe('diatonic');
    expect(f?.reason.toLowerCase()).toMatch(/dim|iv|passing|\+½|vii/);
  });

  it('includes secondary dominant and borrowed options', () => {
    const suggestions = suggestNextChords(['Dm', 'Edim'], 'C', 'major', 24);
    const symbols = suggestions.map((s) => s.symbol);
    expect(symbols.some((s) => s === 'A7' || s === 'E7')).toBe(true);
    expect(suggestions.some((s) => s.category === 'secondary')).toBe(true);
    expect(suggestions.some((s) => s.category === 'borrowed')).toBe(true);
    expect(symbols.some((s) => s === 'Fm' || s === 'Bb' || s === 'Abmaj7' || s === 'Dm6')).toBe(true);
  });

  it('also works when the active key is F major', () => {
    const suggestions = suggestNextChords(['Dm', 'Edim'], 'F', 'major', 16);
    expect(suggestions.map((s) => s.symbol)).toContain('F');
  });
});

describe('real-world fixture: Em7 A7 Em7 A7 D Bm7 D Bm7', () => {
  const PROG = ['Em7', 'A7', 'Em7', 'A7', 'D', 'Bm7', 'D', 'Bm7'] as const;

  it('parses every chord and analyzes as ii7–V7–ii7–V7–I–vi7–I–vi7 in D major', () => {
    for (const symbol of PROG) {
      expect(parseChordSymbol(symbol).ok).toBe(true);
    }
    const rows = analyzeProgression([...PROG], 'D', 'major');
    expect(rows.map((r) => r.analysis.numeral)).toEqual([
      'ii7',
      'V7',
      'ii7',
      'V7',
      'I',
      'vi7',
      'I',
      'vi7',
    ]);
  });

  it('infers D major as the best-matching key', () => {
    const keys = inferKeys([...PROG]);
    expect(keys[0]?.label).toMatch(/D major/i);
    expect(keys.some((k) => /B minor/i.test(k.label))).toBe(true);
  });

  it('after Em7 → A7, strongly suggests I / Imaj7, deceptive vi7, and IV', () => {
    const suggestions = suggestNextChords(['Em7', 'A7'], 'D', 'major', 24);
    const bySymbol = Object.fromEntries(suggestions.map((s) => [s.symbol, s]));
    expect(bySymbol.D?.reason).toMatch(/ii–V–I/i);
    expect(bySymbol.Dmaj7?.reason).toMatch(/ii–V–I|Imaj7/i);
    expect(bySymbol.Bm7?.reason.toLowerCase()).toMatch(/deceptive|vi/);
    expect(bySymbol.G).toBeTruthy();
    expect(bySymbol.Gmaj7).toBeTruthy();
  });

  it('after D → Bm7, suggests ii7–V turnaround, IV, iii7, V/V, and borrowed iv', () => {
    const suggestions = suggestNextChords(['D', 'Bm7'], 'D', 'major', 24);
    const symbols = suggestions.map((s) => s.symbol);
    expect(symbols).toContain('Em7');
    expect(symbols).toContain('G');
    expect(symbols).toContain('Gmaj7');
    expect(symbols).toContain('A7');
    expect(symbols).toContain('F#m7');
    expect(symbols).toContain('E7');
    expect(symbols).toContain('Gm');
    const e7 = suggestions.find((s) => s.symbol === 'E7');
    expect(e7?.reason).toMatch(/V7\/V/i);
    const gm = suggestions.find((s) => s.symbol === 'Gm');
    expect(gm?.category).toBe('borrowed');
  });
});
