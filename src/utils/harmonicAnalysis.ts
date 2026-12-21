import { Note } from 'tonal';
import { ROOTS, canonicalRoot } from './catalog';
import {
  chordPitchClasses,
  isChordSymbolToken,
  parseChordSymbol,
  samePitchClassSet,
  spellChordInKey,
} from './chordSymbol';
import {
  MAJOR_NUMERALS,
  MINOR_NUMERALS,
  diatonicChords,
  resolveNumeral,
  type KeyMode,
} from './keys';
import { prefersFlatKey, spellPitchClass } from './notes';

export interface KeyCandidate {
  tonic: string;
  mode: KeyMode;
  /** Higher is a better fit for the entered chords. */
  score: number;
  label: string;
}

export interface ChordFunctionAnalysis {
  /** Roman numeral / function label in the active key (e.g. ii, V7/vi, bVII). */
  numeral: string;
  /** Short tag: diatonic | secondary | leading-tone | borrowed | chromatic */
  kind: 'diatonic' | 'secondary' | 'leading-tone' | 'borrowed' | 'chromatic' | 'unknown';
  /** Concise reason suitable for UI tags. */
  label: string;
}

export interface NextChordSuggestion {
  symbol: string;
  /** Category for grouping in the panel. */
  category: 'diatonic' | 'secondary' | 'borrowed';
  /** Short musical reason shown on the chip. */
  reason: string;
}

const DEGREE_ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function degreeRoots(tonic: string, mode: KeyMode): string[] {
  return diatonicChords(tonic, mode).map((c) => {
    const parsed = parseChordSymbol(c.symbol);
    return parsed.ok ? parsed.chord.root : c.symbol.replace(/[^A-G#b].*$/, '');
  });
}

function spellRoot(pc: number, flats: boolean): string {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[pc];
}

function chromaOf(note: string): number | null {
  const c = Note.chroma(note);
  return c == null ? null : c;
}

/** Quality family used for Roman casing / suffix. */
function qualityFamily(quality: string): {
  triad: 'major' | 'minor' | 'dim' | 'aug' | 'sus' | 'power' | 'other';
  seventh: '' | '7' | 'maj7' | 'm7' | 'dim7' | 'm7b5' | 'other';
  extra: string;
} {
  const q = quality;
  if (q === 'dim7') return { triad: 'dim', seventh: 'dim7', extra: '' };
  if (q === 'm7b5') return { triad: 'dim', seventh: 'm7b5', extra: '' };
  if (q === 'dim' || q === 'o' || q === '°') return { triad: 'dim', seventh: '', extra: '' };
  if (q === 'aug' || q === '+') return { triad: 'aug', seventh: '', extra: '' };
  if (q === 'sus2' || q === 'sus4') return { triad: 'sus', seventh: '', extra: q };
  if (q === '5') return { triad: 'power', seventh: '', extra: '5' };
  if (q === 'maj7' || q === 'maj9' || q === 'maj7#11') return { triad: 'major', seventh: 'maj7', extra: q === 'maj7' ? '' : q };
  if (q === 'm7' || q === 'm9' || q === 'm11' || q === 'm6') return { triad: 'minor', seventh: 'm7', extra: q === 'm7' ? '' : q };
  if (q === '7' || q === '9' || q === '11' || q === '13' || q === '7#9' || q === '7b9' || q === '7sus4') {
    return { triad: 'major', seventh: '7', extra: q === '7' ? '' : q };
  }
  if (q === '6') return { triad: 'major', seventh: '', extra: '6' };
  if (q === 'm' || q === 'm(add9)') return { triad: 'minor', seventh: '', extra: q === 'm' ? '' : q };
  if (q === '' || q === 'add9') return { triad: 'major', seventh: '', extra: q };
  if (q.startsWith('m')) return { triad: 'minor', seventh: '', extra: q };
  return { triad: 'other', seventh: 'other', extra: q };
}

function romanForDegree(
  degree: number,
  accidental: number,
  family: ReturnType<typeof qualityFamily>,
): string {
  const base = DEGREE_ROMANS[degree - 1];
  let roman: string = base;
  if (family.triad === 'minor' || family.triad === 'dim') roman = base.toLowerCase();
  const acc = accidental < 0 ? 'b'.repeat(-accidental) : accidental > 0 ? '#'.repeat(accidental) : '';
  let suffix = '';
  if (family.triad === 'dim' && family.seventh === 'dim7') suffix = '°7';
  else if (family.triad === 'dim' && family.seventh === 'm7b5') suffix = 'ø7';
  else if (family.triad === 'dim') suffix = '°';
  else if (family.triad === 'aug') suffix = '+';
  else if (family.seventh === 'maj7') suffix = 'maj7';
  else if (family.seventh === 'm7') suffix = family.triad === 'minor' ? '7' : 'm7';
  else if (family.seventh === '7') suffix = '7';
  else if (family.extra) suffix = family.extra;
  return `${acc}${roman}${suffix}`;
}

function parallelMode(mode: KeyMode): KeyMode {
  return mode === 'major' ? 'minor' : 'major';
}

/** Map a chord root onto a scale degree + accidental in the key. */
function locateDegree(
  root: string,
  tonic: string,
  mode: KeyMode,
): { degree: number; accidental: number } | null {
  const roots = degreeRoots(tonic, mode);
  const rootChroma = chromaOf(root);
  if (rootChroma == null) return null;

  // Prefer an exact diatonic degree (F is IV, not #iii).
  for (let i = 0; i < roots.length; i++) {
    const dChroma = chromaOf(roots[i]);
    if (dChroma == null) continue;
    if (dChroma === rootChroma) return { degree: i + 1, accidental: 0 };
  }

  // Chromatic tones: spell from the tonic with flat-side preference (bVII not #vi).
  const tonicChroma = chromaOf(tonic);
  if (tonicChroma == null) return null;
  const semitones = (rootChroma - tonicChroma + 12) % 12;
  const majorMap: Record<number, { degree: number; accidental: number }> = {
    0: { degree: 1, accidental: 0 },
    1: { degree: 2, accidental: -1 },
    2: { degree: 2, accidental: 0 },
    3: { degree: 3, accidental: -1 },
    4: { degree: 3, accidental: 0 },
    5: { degree: 4, accidental: 0 },
    6: { degree: 4, accidental: 1 },
    7: { degree: 5, accidental: 0 },
    8: { degree: 6, accidental: -1 },
    9: { degree: 6, accidental: 0 },
    10: { degree: 7, accidental: -1 },
    11: { degree: 7, accidental: 0 },
  };
  return majorMap[semitones] ?? null;
}

function diatonicMatch(
  symbol: string,
  tonic: string,
  mode: KeyMode,
): ChordFunctionAnalysis | null {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return null;
  const family = qualityFamily(parsed.chord.quality);
  // Dominant sevenths on a non-V degree are secondary/chromatic, not diatonic.
  if (family.seventh === '7') {
    const located = locateDegree(parsed.chord.root, tonic, mode);
    const isDiatonicV =
      located &&
      located.accidental === 0 &&
      located.degree === 5 &&
      (mode === 'major' || family.triad === 'major');
    if (!isDiatonicV) return null;
  }

  const pcs = chordPitchClasses(symbol);
  const numerals = mode === 'major' ? MAJOR_NUMERALS : MINOR_NUMERALS;
  for (const roman of numerals) {
    const resolved = resolveNumeral(roman, tonic, mode);
    if (!resolved) continue;
    if (samePitchClassSet(pcs, chordPitchClasses(resolved))) {
      const located = locateDegree(parsed.chord.root, tonic, mode);
      if (located && located.accidental === 0) {
        return { numeral: romanForDegree(located.degree, 0, family), kind: 'diatonic', label: 'diatonic' };
      }
      return { numeral: roman, kind: 'diatonic', label: 'diatonic' };
    }
  }
  // Soft match: same degree root and compatible triad quality (extensions OK).
  for (const { symbol: dia } of diatonicChords(tonic, mode)) {
    const diaRoot = parseChordSymbol(dia);
    if (!diaRoot.ok) continue;
    if (chromaOf(diaRoot.chord.root) !== chromaOf(parsed.chord.root)) continue;
    const diaFamily = qualityFamily(diaRoot.chord.quality);
    const compatible =
      family.triad === diaFamily.triad ||
      (family.triad === 'power' && (diaFamily.triad === 'major' || diaFamily.triad === 'minor')) ||
      (family.seventh === 'maj7' && diaFamily.triad === 'major') ||
      (family.seventh === 'm7' && diaFamily.triad === 'minor');
    if (!compatible) continue;
    const located = locateDegree(parsed.chord.root, tonic, mode);
    if (!located || located.accidental !== 0) continue;
    return {
      numeral: romanForDegree(located.degree, 0, family),
      kind: 'diatonic',
      label: 'diatonic',
    };
  }
  return null;
}

/** V / V7 of a diatonic target degree. */
function secondaryDominantMatch(
  symbol: string,
  tonic: string,
  mode: KeyMode,
): ChordFunctionAnalysis | null {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return null;
  const family = qualityFamily(parsed.chord.quality);
  if (family.triad !== 'major' && family.seventh !== '7') return null;
  if (!(family.seventh === '7' || family.triad === 'major' || parsed.chord.quality === '')) return null;
  // Must look dominant-ish: major triad or dominant 7 (not maj7).
  if (family.seventh === 'maj7') return null;

  const rootChroma = chromaOf(parsed.chord.root);
  if (rootChroma == null) return null;

  for (let degree = 1; degree <= 7; degree++) {
    if (degree === 1) continue; // V/I is just V
    const target = resolveNumeral(DEGREE_ROMANS[degree - 1], tonic, mode);
    const targetParsed = parseChordSymbol(target);
    if (!targetParsed.ok) continue;
    const targetChroma = chromaOf(targetParsed.chord.root);
    if (targetChroma == null) continue;
    const expectedV = (targetChroma + 7) % 12;
    if (expectedV !== rootChroma) continue;
    // Quality: dominant 7 preferred; major triad OK as V/x
    if (family.seventh === '7' || parsed.chord.quality === '' || parsed.chord.quality === '9') {
      const targetRoman = (mode === 'major' ? MAJOR_NUMERALS : MINOR_NUMERALS)[degree - 1].replace(/°/g, '');
      const numeral = family.seventh === '7' || parsed.chord.quality === '9'
        ? `V7/${targetRoman}`
        : `V/${targetRoman}`;
      return {
        numeral,
        kind: 'secondary',
        label: `secondary dominant → ${targetRoman}`,
      };
    }
  }
  return null;
}

/** vii° / vii°7 of a diatonic target (leading-tone / passing diminished). */
function leadingToneMatch(
  symbol: string,
  tonic: string,
  mode: KeyMode,
): ChordFunctionAnalysis | null {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return null;
  const family = qualityFamily(parsed.chord.quality);
  if (family.triad !== 'dim') return null;
  const rootChroma = chromaOf(parsed.chord.root);
  if (rootChroma == null) return null;

  for (let degree = 1; degree <= 7; degree++) {
    const targetRoman = (mode === 'major' ? MAJOR_NUMERALS : MINOR_NUMERALS)[degree - 1];
    const target = resolveNumeral(targetRoman, tonic, mode);
    const targetParsed = parseChordSymbol(target);
    if (!targetParsed.ok) continue;
    const targetChroma = chromaOf(targetParsed.chord.root);
    if (targetChroma == null) continue;
    const expectedLt = (targetChroma + 11) % 12; // half step below target
    if (expectedLt !== rootChroma) continue;
    const cleanTarget = targetRoman.replace(/°/g, '');
    const suffix = family.seventh === 'dim7' ? '°7' : family.seventh === 'm7b5' ? 'ø7' : '°';
    if (degree === 1) {
      // vii° of the tonic is diatonic in major — handled elsewhere; still label clearly.
      return {
        numeral: `vii${suffix}`,
        kind: 'diatonic',
        label: 'leading-tone',
      };
    }
    return {
      numeral: `vii${suffix}/${cleanTarget}`,
      kind: 'leading-tone',
      label: `passing dim → ${cleanTarget}`,
    };
  }
  return null;
}

/** Modal interchange / borrowed from the parallel key. */
function borrowedMatch(
  symbol: string,
  tonic: string,
  mode: KeyMode,
): ChordFunctionAnalysis | null {
  const parallel = parallelMode(mode);
  const asParallel = diatonicMatch(symbol, tonic, parallel);
  if (!asParallel) return null;
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return null;
  const located = locateDegree(parsed.chord.root, tonic, mode);
  const family = qualityFamily(parsed.chord.quality);
  if (!located) {
    return {
      numeral: asParallel.numeral,
      kind: 'borrowed',
      label: mode === 'major' ? 'borrowed (parallel minor)' : 'borrowed (parallel major)',
    };
  }
  // Common borrowed labels in major: bVII, bVI, bIII, iv, etc.
  const numeral = romanForDegree(located.degree, located.accidental, family);
  return {
    numeral,
    kind: 'borrowed',
    label: `${numeral} borrowed`,
  };
}

function appendBass(numeral: string, symbol: string, tonic: string, mode: KeyMode): string {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok || !parsed.chord.bass) return numeral;
  const bassLocate = locateDegree(parsed.chord.bass, tonic, mode);
  if (!bassLocate) {
    return `${numeral}/${spellPitchClass(parsed.chord.bass, prefersFlatKey(tonic))}`;
  }
  const bassRoman = romanForDegree(bassLocate.degree, bassLocate.accidental, {
    triad: 'major',
    seventh: '',
    extra: '',
  });
  // Use uppercase degree for bass figure.
  return `${numeral}/${bassRoman}`;
}

/**
 * Analyze a chord symbol (or already-resolved symbol) in a key.
 * Covers diatonic, secondary dominants, passing/leading-tone diminished, and borrowed chords.
 */
export function analyzeChordInKey(symbol: string, tonic: string, mode: KeyMode): ChordFunctionAnalysis {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return { numeral: '?', kind: 'unknown', label: 'unrecognized' };

  // Prefer secondary / leading-tone readings before a generic chromatic degree label.
  const chain: Array<() => ChordFunctionAnalysis | null> = [
    () => diatonicMatch(symbol, tonic, mode),
    () => secondaryDominantMatch(symbol, tonic, mode),
    () => leadingToneMatch(symbol, tonic, mode),
    () => borrowedMatch(symbol, tonic, mode),
  ];
  for (const step of chain) {
    const hit = step();
    if (hit) {
      return { ...hit, numeral: appendBass(hit.numeral, symbol, tonic, mode) };
    }
  }

  const located = locateDegree(parsed.chord.root, tonic, mode);
  const family = qualityFamily(parsed.chord.quality);
  if (located) {
    const numeral = appendBass(romanForDegree(located.degree, located.accidental, family), symbol, tonic, mode);
    return { numeral, kind: 'chromatic', label: 'chromatic' };
  }
  return { numeral: '?', kind: 'unknown', label: 'unknown' };
}

/** Score how well a chord fits a candidate key. */
function scoreChordInKey(symbol: string, tonic: string, mode: KeyMode): number {
  const analysis = analyzeChordInKey(symbol, tonic, mode);
  switch (analysis.kind) {
    case 'diatonic':
      return 4;
    case 'leading-tone':
      return 3.5;
    case 'secondary':
      return 3;
    case 'borrowed':
      return 2;
    case 'chromatic':
      return 0.5;
    default:
      return 0;
  }
}

/**
 * Infer best-matching major/minor keys for a list of chord symbols.
 * Returns top candidates sorted by score (descending).
 */
export function inferKeys(chordSymbols: string[], limit = 6): KeyCandidate[] {
  const chords = chordSymbols
    .map((s) => parseChordSymbol(s))
    .filter((p): p is { ok: true; chord: import('./chordSymbol').ParsedChordSymbol } => p.ok)
    .map((p) => p.chord.symbol);
  if (chords.length === 0) return [];

  const out: KeyCandidate[] = [];
  for (const tonic of ROOTS) {
    for (const mode of ['major', 'minor'] as KeyMode[]) {
      let score = 0;
      let diatonicHits = 0;
      for (const chord of chords) {
        const part = scoreChordInKey(chord, tonic, mode);
        score += part;
        if (part >= 3.5) diatonicHits += 1;
      }
      // Prefer keys where more chords are solidly in-key / functional.
      score += diatonicHits * 0.35;
      const last = analyzeChordInKey(chords[chords.length - 1], tonic, mode);
      if (last.kind === 'diatonic') score += 0.5;
      if (last.kind === 'leading-tone') score += 0.85;
      // Passing dim resolving to the tonic (vii° → I) is a strong key cue.
      if (last.kind === 'diatonic' && /^vii/.test(last.numeral) && mode === 'major') score += 0.6;
      const spelled = spellPitchClass(tonic, prefersFlatKey(tonic) && chromaOf(tonic) !== 1);
      out.push({
        tonic,
        mode,
        score,
        label: `${spelled} ${mode}`,
      });
    }
  }
  out.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  const best = out[0]?.score ?? 0;
  // Keep near-ties with the top score so relative major/minor both surface.
  const near = out.filter((k) => k.score >= best - 2.5 && k.score > 0);
  // Always try to include the relative major/minor of the winner when present.
  const winner = near[0];
  if (winner) {
    const relMode: KeyMode = winner.mode === 'major' ? 'minor' : 'major';
    const relTonicChroma =
      winner.mode === 'major'
        ? (chromaOf(winner.tonic)! + 9) % 12
        : (chromaOf(winner.tonic)! + 3) % 12;
    const rel = out.find((k) => k.mode === relMode && chromaOf(k.tonic) === relTonicChroma);
    if (rel && !near.some((k) => k.tonic === rel.tonic && k.mode === rel.mode)) {
      near.push(rel);
    }
  }
  return near.slice(0, limit);
}

/** Resolve a progression token to a chord symbol (Roman numeral or absolute chord). */
export function resolveProgressionToken(token: string, tonic: string, mode: KeyMode): string {
  const trimmed = token.trim();
  if (!trimmed) return '';
  if (isChordSymbolToken(trimmed)) {
    const parsed = parseChordSymbol(trimmed);
    return parsed.ok ? spellChordInKey(parsed.chord.symbol, tonic) : trimmed;
  }
  return resolveNumeral(trimmed, tonic, mode);
}

/** Resolve a full progression (mixed Roman numerals and chord symbols). */
export function resolveMixedProgression(tokens: string[], tonic: string, mode: KeyMode): string[] {
  return tokens.map((t) => resolveProgressionToken(t, tonic, mode));
}

/** Analyze each resolved chord in the active key. */
export function analyzeProgression(
  tokens: string[],
  tonic: string,
  mode: KeyMode,
): { symbol: string; analysis: ChordFunctionAnalysis }[] {
  return tokens.map((token) => {
    const symbol = resolveProgressionToken(token, tonic, mode);
    return {
      symbol,
      analysis: symbol ? analyzeChordInKey(symbol, tonic, mode) : { numeral: '?', kind: 'unknown', label: 'unrecognized' },
    };
  });
}

function pushSuggestion(
  list: NextChordSuggestion[],
  seen: Set<string>,
  symbol: string,
  category: NextChordSuggestion['category'],
  reason: string,
  tonic: string,
) {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return;
  const spelled = spellChordInKey(parsed.chord.symbol, tonic);
  const key = canonicalRoot(parsed.chord.rootCanonical) + parsed.chord.quality + (parsed.chord.bass ?? '');
  if (seen.has(key)) return;
  seen.add(key);
  list.push({ symbol: spelled, category, reason });
}

/**
 * Suggest likely next chords from the last 1–2 chords and active key.
 * Groups into diatonic resolutions, secondary/passing, and borrowed color.
 */
export function suggestNextChords(
  chordSymbols: string[],
  tonic: string,
  mode: KeyMode,
  limit = 12,
): NextChordSuggestion[] {
  const chords = chordSymbols.map((s) => parseChordSymbol(s)).filter((p) => p.ok).map((p) => (p as { ok: true; chord: { symbol: string } }).chord.symbol);
  const seen = new Set<string>();
  const out: NextChordSuggestion[] = [];
  const flats = prefersFlatKey(tonic);

  const last = chords[chords.length - 1];
  const prev = chords[chords.length - 2];
  const lastAnalysis = last ? analyzeChordInKey(last, tonic, mode) : null;
  const prevAnalysis = prev ? analyzeChordInKey(prev, tonic, mode) : null;

  const isIi = (n: string) => /^ii(?![iv])/i.test(n);
  const isV = (n: string) => /^V(?![Ii])/.test(n);
  const isVi = (n: string) => /^vi(?![iv])/i.test(n);
  const isI = (n: string) => /^I(?![IiVv])/.test(n);

  // Context-first suggestions so classic resolutions keep strong reason tags.
  if (lastAnalysis && isV(lastAnalysis.numeral) && (!prevAnalysis || isIi(prevAnalysis.numeral))) {
    const I = resolveNumeral(mode === 'major' ? 'I' : 'i', tonic, mode);
    const Imaj7 = resolveNumeral(mode === 'major' ? 'Imaj7' : 'i7', tonic, mode);
    const vi7 = resolveNumeral(mode === 'major' ? 'vi7' : 'VI', tonic, mode);
    const IV = resolveNumeral(mode === 'major' ? 'IV' : 'iv', tonic, mode);
    const IVmaj7 = resolveNumeral(mode === 'major' ? 'IVmaj7' : 'iv7', tonic, mode);
    if (I) pushSuggestion(out, seen, I, 'diatonic', 'ii–V–I', tonic);
    if (Imaj7) pushSuggestion(out, seen, Imaj7, 'diatonic', 'ii–V–Imaj7', tonic);
    if (vi7) pushSuggestion(out, seen, vi7, 'diatonic', 'deceptive → vi7', tonic);
    if (IV) pushSuggestion(out, seen, IV, 'diatonic', 'V → IV', tonic);
    if (IVmaj7) pushSuggestion(out, seen, IVmaj7, 'diatonic', 'IVmaj7', tonic);
  }

  if (lastAnalysis && isVi(lastAnalysis.numeral)) {
    const ii7 = resolveNumeral(mode === 'major' ? 'ii7' : 'iiø7', tonic, mode);
    const IV = resolveNumeral(mode === 'major' ? 'IV' : 'iv', tonic, mode);
    const IVmaj7 = resolveNumeral(mode === 'major' ? 'IVmaj7' : 'iv7', tonic, mode);
    const V7 = resolveNumeral('V7', tonic, mode);
    const iii7 = mode === 'major' ? resolveNumeral('iii7', tonic, mode) : '';
    if (ii7) pushSuggestion(out, seen, ii7, 'diatonic', 'vi → ii7 (back to ii–V)', tonic);
    if (IV) pushSuggestion(out, seen, IV, 'diatonic', 'vi → IV', tonic);
    if (IVmaj7) pushSuggestion(out, seen, IVmaj7, 'diatonic', 'IVmaj7', tonic);
    if (V7) pushSuggestion(out, seen, V7, 'diatonic', 'vi → V7', tonic);
    if (iii7) pushSuggestion(out, seen, iii7, 'diatonic', 'iii7', tonic);
    // V/V sets up a return to the dominant.
    const vOfV = resolveNumeral('V7/V', tonic, mode);
    if (vOfV) pushSuggestion(out, seen, vOfV, 'secondary', 'V7/V → V7', tonic);
  }

  if (lastAnalysis && isI(lastAnalysis.numeral)) {
    const vi7 = resolveNumeral(mode === 'major' ? 'vi7' : 'VI', tonic, mode);
    const IV = resolveNumeral(mode === 'major' ? 'IV' : 'iv', tonic, mode);
    if (vi7) pushSuggestion(out, seen, vi7, 'diatonic', 'I → vi7', tonic);
    if (IV) pushSuggestion(out, seen, IV, 'diatonic', 'I → IV', tonic);
  }

  // --- Diatonic / natural resolutions ---
  const dia = diatonicChords(tonic, mode);
  for (const { roman, symbol } of dia) {
    pushSuggestion(out, seen, symbol, 'diatonic', `${roman} diatonic`, tonic);
  }
  // Common seventh flavors of tonic / IV / V / ii / iii / vi
  const primarySevenths =
    mode === 'major'
      ? [
          [resolveNumeral('Imaj7', tonic, mode), 'Imaj7'],
          [resolveNumeral('IVmaj7', tonic, mode), 'IVmaj7'],
          [resolveNumeral('V7', tonic, mode), 'V7'],
          [resolveNumeral('ii7', tonic, mode), 'ii7'],
          [resolveNumeral('iii7', tonic, mode), 'iii7'],
          [resolveNumeral('vi7', tonic, mode), 'vi7'],
        ]
      : [
          [resolveNumeral('i7', tonic, mode), 'i7'],
          [resolveNumeral('iv7', tonic, mode), 'iv7'],
          [resolveNumeral('V7', tonic, mode), 'V7'],
          [resolveNumeral('VI', tonic, mode), 'VI'],
          [resolveNumeral('VII', tonic, mode), 'VII'],
        ];
  for (const [sym, tag] of primarySevenths) {
    if (sym) pushSuggestion(out, seen, sym, 'diatonic', tag, tonic);
  }

  // Passing diminished → resolve up a half step (Edim → F)
  if (last && lastAnalysis?.kind === 'leading-tone') {
    const targetMatch = lastAnalysis.numeral.match(/\/(.+)$/);
    const targetRoman = targetMatch?.[1];
    if (targetRoman) {
      const target = resolveNumeral(targetRoman, tonic, mode);
      if (target) {
        pushSuggestion(out, seen, target, 'diatonic', lastAnalysis.label, tonic);
        const maj7 = parseChordSymbol(target);
        if (maj7.ok && (maj7.chord.quality === '' || maj7.chord.quality === 'm')) {
          const q = maj7.chord.quality === 'm' ? 'm7' : 'maj7';
          pushSuggestion(out, seen, `${maj7.chord.root}${q}`, 'diatonic', `${targetRoman}${q}`, tonic);
        }
      }
    }
  }
  if (last) {
    const lastParsed = parseChordSymbol(last);
    if (lastParsed.ok && qualityFamily(lastParsed.chord.quality).triad === 'dim') {
      const rootChroma = chromaOf(lastParsed.chord.root);
      if (rootChroma != null) {
        const resolveRoot = spellRoot((rootChroma + 1) % 12, flats);
        pushSuggestion(out, seen, resolveRoot, 'diatonic', 'passing dim → +½ step', tonic);
        pushSuggestion(out, seen, `${resolveRoot}maj7`, 'diatonic', 'dim → maj7', tonic);
      }
    }
  }

  // Classic ii → V → I gravity
  if (lastAnalysis && isIi(lastAnalysis.numeral)) {
    const v7 = resolveNumeral('V7', tonic, mode);
    const i = resolveNumeral(mode === 'major' ? 'I' : 'i', tonic, mode);
    if (v7) pushSuggestion(out, seen, v7, 'diatonic', 'ii → V7', tonic);
    if (i) pushSuggestion(out, seen, i, 'diatonic', 'resolve to tonic', tonic);
  }

  // --- Secondary dominants & passing / diminished ---
  // Prefer V7/V early (common turnaround color), then other degrees.
  for (const degree of [5, 2, 6, 3, 4]) {
    const targetRoman = (mode === 'major' ? MAJOR_NUMERALS : MINOR_NUMERALS)[degree - 1];
    const target = resolveNumeral(targetRoman, tonic, mode);
    const targetParsed = target ? parseChordSymbol(target) : null;
    if (!targetParsed?.ok) continue;
    const targetChroma = chromaOf(targetParsed.chord.root);
    if (targetChroma == null) continue;
    const vRoot = spellRoot((targetChroma + 7) % 12, flats);
    const ltRoot = spellRoot((targetChroma + 11) % 12, flats);
    const clean = targetRoman.replace(/°/g, '');
    const vReason = clean === 'V' ? 'V7/V → V7' : `V7/${clean}`;
    pushSuggestion(out, seen, `${vRoot}7`, 'secondary', vReason, tonic);
    pushSuggestion(out, seen, `${ltRoot}dim`, 'secondary', `vii°/${clean}`, tonic);
    pushSuggestion(out, seen, `${ltRoot}dim7`, 'secondary', `vii°7/${clean}`, tonic);
    // Chromatic bass secondary: V7 with 3rd in bass
    const third = spellRoot((chromaOf(vRoot)! + 4) % 12, flats);
    pushSuggestion(out, seen, `${vRoot}7/${third}`, 'secondary', `V7/${clean} (chromatic bass)`, tonic);
  }

  // If prev → last looks like ii → vii°/IV, emphasize IV and related
  if (prevAnalysis && lastAnalysis) {
    if (
      isIi(prevAnalysis.numeral) &&
      (lastAnalysis.kind === 'leading-tone' || lastAnalysis.numeral.includes('vii'))
    ) {
      const iv = resolveNumeral('IV', tonic, mode) || resolveNumeral('iv', tonic, mode);
      if (iv) pushSuggestion(out, seen, iv, 'diatonic', 'ii → vii°/IV → IV', tonic);
    }
  }

  // --- Borrowed / color ---
  if (mode === 'major') {
    const borrowed: [string, string][] = [
      ['iv', 'iv borrowed'],
      ['bVII', 'bVII'],
      ['bVI', 'bVI'],
      ['bIII', 'bIII'],
      ['ii°', 'ii° borrowed'],
    ];
    for (const [rn, reason] of borrowed) {
      const sym = resolveNumeral(rn, tonic, mode);
      if (sym) pushSuggestion(out, seen, sym, 'borrowed', reason, tonic);
    }
    const tonicParsed = parseChordSymbol(resolveNumeral('I', tonic, mode));
    if (tonicParsed.ok) {
      // Color: i from parallel, bVII maj7, etc.
      pushSuggestion(out, seen, `${tonicParsed.chord.root}m`, 'borrowed', 'i parallel', tonic);
    }
    const ii = resolveNumeral('ii', tonic, mode);
    const iiParsed = ii ? parseChordSymbol(ii) : null;
    if (iiParsed?.ok) {
      pushSuggestion(out, seen, `${iiParsed.chord.root}m6`, 'borrowed', 'ii color (m6)', tonic);
    }
    const bvi = resolveNumeral('bVI', tonic, mode);
    const bviParsed = bvi ? parseChordSymbol(bvi) : null;
    if (bviParsed?.ok) {
      pushSuggestion(out, seen, `${bviParsed.chord.root}maj7`, 'borrowed', 'bVImaj7', tonic);
    }
  } else {
    for (const [rn, reason] of [
      ['IV', 'IV borrowed'],
      ['V', 'V (harmonic minor)'],
      ['V7', 'V7 (harmonic minor)'],
      ['#vii°', '#vii°'],
    ] as const) {
      const sym = resolveNumeral(rn, tonic, mode);
      if (sym) pushSuggestion(out, seen, sym, 'borrowed', reason, tonic);
    }
  }

  // Prefer suggestions related to the last chord: move matching reasons first within each category.
  const rank = (s: NextChordSuggestion): number => {
    if (!lastAnalysis) return 0;
    let score = 0;
    if (/ii–V–I|deceptive|back to ii–V|V7\/V|passing dim|ii → V7|vi →|V → IV|IVmaj7|iii7/i.test(s.reason)) {
      score += 5;
    }
    if (s.reason.includes(lastAnalysis.label)) score += 3;
    if (lastAnalysis.kind === 'leading-tone' && s.reason.includes('dim')) score += 2;
    if (s.category === 'diatonic') score += 1;
    return score;
  };

  // Re-sort stably within categories while keeping category blocks: diatonic, secondary, borrowed.
  const byCat: Record<NextChordSuggestion['category'], NextChordSuggestion[]> = {
    diatonic: [],
    secondary: [],
    borrowed: [],
  };
  for (const s of out) byCat[s.category].push(s);
  for (const cat of Object.keys(byCat) as NextChordSuggestion['category'][]) {
    byCat[cat].sort((a, b) => rank(b) - rank(a));
  }

  const notLast = (s: NextChordSuggestion) => {
    if (!last) return true;
    const a = parseChordSymbol(s.symbol);
    const b = parseChordSymbol(last);
    if (!a.ok || !b.ok) return true;
    return !(
      a.chord.rootCanonical === b.chord.rootCanonical &&
      a.chord.quality === b.chord.quality &&
      a.chord.bass === b.chord.bass
    );
  };

  // Budget per category so secondary/borrowed options are not crowded out by diatonic fillers.
  const budget = {
    diatonic: Math.max(6, Math.ceil(limit * 0.5)),
    secondary: Math.max(3, Math.ceil(limit * 0.28)),
    borrowed: Math.max(3, Math.ceil(limit * 0.22)),
  };
  const picked = [
    ...byCat.diatonic.filter(notLast).slice(0, budget.diatonic),
    ...byCat.secondary.filter(notLast).slice(0, budget.secondary),
    ...byCat.borrowed.filter(notLast).slice(0, budget.borrowed),
  ];
  return picked.slice(0, limit);
}
