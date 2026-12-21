import { Chord, Note } from 'tonal';
import { ROOTS, canonicalRoot } from './catalog';
import { prefersFlatKey, spellPitchClass } from './notes';

/** Supported quality spellings, longest first for greedy matching. */
const QUALITY_FORMS: { form: string; canonical: string }[] = [
  { form: 'maj7#11', canonical: 'maj7#11' },
  { form: 'mmaj7', canonical: 'mmaj7' },
  { form: 'm(add9)', canonical: 'm(add9)' },
  { form: 'madd9', canonical: 'm(add9)' },
  { form: 'maj9', canonical: 'maj9' },
  { form: 'maj7', canonical: 'maj7' },
  { form: 'm7b5', canonical: 'm7b5' },
  { form: 'dim7', canonical: 'dim7' },
  { form: 'add9', canonical: 'add9' },
  { form: 'sus4', canonical: 'sus4' },
  { form: 'sus2', canonical: 'sus2' },
  { form: 'sus', canonical: 'sus4' },
  { form: 'aug', canonical: 'aug' },
  { form: 'dim', canonical: 'dim' },
  { form: 'min7', canonical: 'm7' },
  { form: 'mi7', canonical: 'm7' },
  { form: 'min', canonical: 'm' },
  { form: 'mi', canonical: 'm' },
  { form: 'maj', canonical: '' },
  { form: 'm9', canonical: 'm9' },
  { form: 'm7', canonical: 'm7' },
  { form: 'm6', canonical: 'm6' },
  { form: 'm11', canonical: 'm11' },
  { form: '°7', canonical: 'dim7' },
  { form: 'o7', canonical: 'dim7' },
  { form: 'ø7', canonical: 'm7b5' },
  { form: 'ø', canonical: 'm7b5' },
  { form: '°', canonical: 'dim' },
  { form: 'o', canonical: 'dim' },
  { form: '+', canonical: 'aug' },
  { form: 'M9', canonical: 'maj9' },
  { form: 'M7', canonical: 'maj7' },
  { form: 'M', canonical: '' },
  { form: '-', canonical: 'm' },
  { form: '9', canonical: '9' },
  { form: '7', canonical: '7' },
  { form: '6', canonical: '6' },
  { form: '5', canonical: '5' },
  { form: 'm', canonical: 'm' },
];

/** Autocomplete quality chips offered after a parsed root. */
export const CHORD_INPUT_QUALITIES = [
  '',
  'm',
  'dim',
  'dim7',
  'm7b5',
  'aug',
  '7',
  'maj7',
  'm7',
  '6',
  'm6',
  'sus2',
  'sus4',
  'add9',
  '9',
  'm9',
  'maj9',
  '5',
] as const;

export interface ParsedChordSymbol {
  /** Absolute root spelling as typed/normalized (may be flat). */
  root: string;
  /** Canonical sharp root for dropdowns / ROOTS. */
  rootCanonical: string;
  /** Normalized quality suffix (no leading slash bass). */
  quality: string;
  /** Optional slash bass pitch class. */
  bass: string | null;
  /** Display symbol with normalized quality, keeping typed root spelling when possible. */
  symbol: string;
  /** Symbol with sharp-canonical root (Bb → A#). */
  symbolCanonical: string;
}

export type ChordParseResult =
  | { ok: true; chord: ParsedChordSymbol }
  | { ok: false; error: string };

function normalizeAccidentalToken(raw: string): string {
  return raw.replace(/♯/g, '#').replace(/♭/g, 'b');
}

function splitRoot(input: string): { root: string; rest: string } | null {
  const m = normalizeAccidentalToken(input).match(/^([A-Ga-g])([#b]{0,2})(.*)$/);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const accidental = m[2];
  const root = `${letter}${accidental}`;
  if (Note.chroma(root) == null) return null;
  return { root, rest: m[3] };
}

function matchQuality(rest: string): { quality: string; rest: string } | null {
  if (!rest) return { quality: '', rest: '' };
  // Major triad with a slash bass (C/G) has no quality token.
  if (rest.startsWith('/')) return { quality: '', rest };

  // Exact (case-sensitive) match first — `m` and `M` mean different things.
  for (const { form, canonical } of QUALITY_FORMS) {
    if (rest === form || rest.startsWith(`${form}/`)) {
      return { quality: canonical, rest: rest.slice(form.length) };
    }
  }

  // Case-insensitive only for multi-letter letter qualities (maj7, dim, sus4…).
  // Never fold single-letter M/m/-/+/°/ø this way.
  const lower = rest.toLowerCase();
  for (const { form, canonical } of QUALITY_FORMS) {
    if (form.length < 2 || !/^[A-Za-z]/.test(form)) continue;
    const formLower = form.toLowerCase();
    if (!lower.startsWith(formLower)) continue;
    const sliced = rest.slice(form.length);
    if (!sliced || sliced.startsWith('/')) {
      return { quality: canonical, rest: sliced };
    }
  }
  return null;
}

function parseBass(rest: string): { bass: string | null; error?: string } {
  if (!rest) return { bass: null };
  if (!rest.startsWith('/')) return { bass: null, error: `Unexpected “${rest}” after the chord quality` };
  const bassRaw = rest.slice(1);
  if (!bassRaw) return { bass: null, error: 'Slash chord needs a bass note after /' };
  const bassParts = splitRoot(bassRaw);
  if (!bassParts || bassParts.rest) {
    return { bass: null, error: `Could not parse bass note “${bassRaw}”` };
  }
  return { bass: bassParts.root };
}

/** True when tonal (with our aliases) understands this absolute chord symbol. */
function tonalAccepts(symbol: string): boolean {
  const direct = Chord.get(symbol);
  if (!direct.empty && direct.notes.length > 0) return true;
  // tonal rejects ø / some catalog aliases; try normalized forms already applied.
  const parts = symbol.match(/^([A-G](?:#{1,2}|b{1,2})?)(.*)$/);
  if (!parts) return false;
  const aliases: Record<string, string> = {
    mmaj7: 'mM7',
    'm(add9)': 'madd9',
  };
  const alias = aliases[parts[2]];
  if (!alias) return false;
  const aliased = Chord.get(`${parts[1]}${alias}`);
  return !aliased.empty && aliased.notes.length > 0;
}

/**
 * Parse a user-entered chord symbol into a normalized form.
 * Accepts °/ø/+/min aliases and slash chords (Am/F#).
 */
export function parseChordSymbol(raw: string): ChordParseResult {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return { ok: false, error: 'Enter a chord name (e.g. Dm, F#m7, C/G)' };

  const rootParts = splitRoot(trimmed);
  if (!rootParts) {
    return { ok: false, error: 'Start with a note name (A–G, optional #/b)' };
  }

  const qualityMatch = matchQuality(rootParts.rest);
  if (!qualityMatch) {
    return {
      ok: false,
      error: `Unknown quality “${rootParts.rest}”. Try m, dim, 7, maj7, m7b5, sus4…`,
    };
  }

  const bassParsed = parseBass(qualityMatch.rest);
  if (bassParsed.error) return { ok: false, error: bassParsed.error };

  const rootCanonical = canonicalRoot(rootParts.root);
  if (!rootCanonical) return { ok: false, error: `Invalid root “${rootParts.root}”` };

  const quality = qualityMatch.quality;
  const bass = bassParsed.bass;
  const symbol = `${rootParts.root}${quality}${bass ? `/${bass}` : ''}`;
  const symbolCanonical = `${rootCanonical}${quality}${bass ? `/${canonicalRoot(bass) ?? bass}` : ''}`;

  if (!tonalAccepts(`${rootParts.root}${quality}`) && !tonalAccepts(`${rootCanonical}${quality}`)) {
    return { ok: false, error: `Could not recognize chord “${symbol}”` };
  }

  return {
    ok: true,
    chord: {
      root: rootParts.root,
      rootCanonical,
      quality,
      bass,
      symbol,
      symbolCanonical,
    },
  };
}

/** Pitch classes of a chord, ignoring slash bass order (root position set). */
export function chordPitchClasses(symbol: string): number[] {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return [];
  const withoutBass = `${parsed.chord.root}${parsed.chord.quality}`;
  let chord = Chord.get(withoutBass);
  if (chord.empty) chord = Chord.get(`${parsed.chord.rootCanonical}${parsed.chord.quality}`);
  if (chord.empty) return [];
  return [...new Set(chord.notes.map((n) => Note.chroma(n)!).filter((c) => c != null))].sort((a, b) => a - b);
}

/** Pitch-class set equality (order-independent). */
export function samePitchClassSet(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Prefer flat or sharp root spelling from key context.
 * Keeps natural notes as-is. Preserves an already-flat spelling (Bb, Ab)
 * so borrowed chords in C/G/D stay flat-side (bVII = Bb, not A#).
 */
export function spellChordInKey(symbol: string, keyTonic: string): string {
  const parsed = parseChordSymbol(symbol);
  if (!parsed.ok) return symbol;
  const flats =
    prefersFlatKey(keyTonic) ||
    parsed.chord.root.includes('b') ||
    (parsed.chord.bass?.includes('b') ?? false);
  const root = spellPitchClass(parsed.chord.root, flats);
  const bass = parsed.chord.bass ? spellPitchClass(parsed.chord.bass, flats) : null;
  return `${root}${parsed.chord.quality}${bass ? `/${bass}` : ''}`;
}

/** Autocomplete candidates for a partial chord-name field. */
export function suggestChordCompletions(partial: string, limit = 8): string[] {
  const trimmed = partial.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return ROOTS.slice(0, limit);
  }

  const parsed = parseChordSymbol(trimmed);
  if (parsed.ok) {
    const base = `${parsed.chord.root}${parsed.chord.quality}`;
    if (parsed.chord.bass) return [parsed.chord.symbol];
    const out = [parsed.chord.symbol];
    for (const q of CHORD_INPUT_QUALITIES) {
      const candidate = `${parsed.chord.root}${q}`;
      if (candidate !== base && candidate.toLowerCase().startsWith(trimmed.toLowerCase())) {
        out.push(candidate);
      }
    }
    // Also offer common slash of the tonic triad over scale tones later — keep simple.
    return [...new Set(out)].slice(0, limit);
  }

  const rootParts = splitRoot(trimmed);
  if (!rootParts) {
    const letter = trimmed[0]?.toUpperCase() ?? '';
    return ROOTS.filter((r) => r.startsWith(letter)).slice(0, limit);
  }

  const { root, rest } = rootParts;
  const out: string[] = [];
  for (const q of CHORD_INPUT_QUALITIES) {
    const candidate = `${root}${q}`;
    if (!rest || candidate.toLowerCase().startsWith(`${root}${rest}`.toLowerCase()) || q.startsWith(rest)) {
      out.push(candidate);
    }
  }
  // Include ° / ø typed forms as normalized suggestions.
  if (rest === '' || 'dim'.startsWith(rest.toLowerCase()) || rest === '°') {
    out.push(`${root}dim`, `${root}dim7`);
  }
  if (rest === '' || rest === 'ø' || 'm7b5'.startsWith(rest.toLowerCase())) {
    out.push(`${root}m7b5`);
  }
  return [...new Set(out)].slice(0, limit);
}

/**
 * True when a progression token is an absolute chord symbol rather than a Roman numeral.
 * Secondary numerals like V/ii start with a Roman character; slash chords start with A–G.
 */
export function isChordSymbolToken(token: string): boolean {
  const t = token.trim();
  if (!t) return false;
  if (/^[b#]*[ivIV]/.test(t)) return false;
  return parseChordSymbol(t).ok;
}
