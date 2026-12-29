import { getGenre } from '../data/genres';
import { CHORD_QUALITIES, SCALE_TYPES, canonicalRoot } from './catalog';
import { DEFAULT_TUNING, inferInstrument, midiOf, type Instrument } from './notes';
import type { KeyMode } from './keys';
import { progressionTokensFromText } from './progressionUi';

const CHORD_SUFFIXES = new Set(CHORD_QUALITIES.map((quality) => quality.suffix));
const SCALE_NAMES = new Set<string>(SCALE_TYPES);
/** Guitar-tool tunings stay between a two-string pair and a 12-string. */
const MIN_TUNING_STRINGS = 2;
const MAX_TUNING_STRINGS = 12;
/** Shared progressions longer than this are truncated. */
const MAX_PROGRESSION_CHORDS = 32;
const PRACTICE_TOOLS = ['tuner', 'trainer', 'ear', 'metronome'] as const;

export type View = 'explore' | 'dictionary' | 'progressions' | 'genres' | 'practice' | 'translator';
export type SelectionMode = 'chord' | 'scale' | 'identify';
export type PracticeTool = (typeof PRACTICE_TOOLS)[number];

/** Fret counts the neck selector offers. 15 is the default. */
export const FRET_COUNTS = [15, 19, 22, 24] as const;

export interface AppState {
  view: View;
  /** Guitar or bass. Shared links restore this with the tuning. */
  instrument: Instrument;
  tuning: string[];
  custom: boolean;
  leftHanded: boolean;
  mode: SelectionMode;
  root: string;
  quality: string;
  scaleType: string;
  keyTonic: string;
  keyMode: KeyMode;
  /** Progression tokens (chord names and/or Roman numerals). Empty until the user starts typing. */
  progression: string[];
  /** Frets drawn on the neck. One of 15, 19, 22, 24. */
  numFrets: number;
  /** Practice sub-tool. The tuner is the default. */
  practiceTool: PracticeTool;
  /** Genre open on the Genres tab, or null for the list. */
  genreId: string | null;
  /** Lesson open inside `genreId`, or null for the genre page. */
  lessonId: string | null;
}

export const DEFAULT_STATE: AppState = {
  view: 'explore',
  instrument: 'guitar',
  tuning: [...DEFAULT_TUNING.strings],
  custom: false,
  leftHanded: false,
  mode: 'chord',
  root: 'C',
  quality: '',
  scaleType: 'major',
  keyTonic: 'C',
  keyMode: 'major',
  progression: [],
  numFrets: 15,
  practiceTool: 'tuner',
  genreId: null,
  lessonId: null,
};

/** Serialize state into a URL hash query string. */
export function encodeState(s: AppState): string {
  const p = new URLSearchParams();
  p.set('v', s.view);
  if (s.instrument === 'bass') p.set('i', 'bass');
  p.set('t', s.tuning.join(','));
  if (s.leftHanded) p.set('lh', '1');
  p.set('m', s.mode);
  p.set('r', s.root);
  p.set('q', s.quality);
  p.set('sc', s.scaleType);
  p.set('kt', s.keyTonic);
  p.set('km', s.keyMode);
  // Omit an empty progression so a fresh Progressions link stays empty.
  if (s.progression.length) p.set('p', s.progression.join('-'));
  if (s.numFrets !== 15) p.set('nf', String(s.numFrets));
  // `pt`, `g`, and `l` are optional. They appear only for the sub-view they describe,
  // so an Explore link keeps the tabkit keys and canonical sharp `r` / `kt`.
  if (s.view === 'practice' && s.practiceTool !== 'tuner') p.set('pt', s.practiceTool);
  if (s.view === 'genres' && s.genreId) {
    p.set('g', s.genreId);
    if (s.lessonId) p.set('l', s.lessonId);
  }
  return p.toString();
}

function practiceToolFromHash(value: string | null): PracticeTool | undefined {
  return PRACTICE_TOOLS.find((tool) => tool === value);
}

function progressionFromHash(value: string | null): string[] | undefined {
  if (!value) return undefined;
  const tokens = value
    .replace(/[–—−]/g, '-')
    .split('-')
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, MAX_PROGRESSION_CHORDS);
  return tokens.length > 0 ? tokens : undefined;
}

/** Parse a URL hash query string into a partial state (tolerant of missing keys). */
export function decodeState(hash: string): Partial<AppState> {
  const q = hash.startsWith('#') ? hash.slice(1) : hash;
  const p = new URLSearchParams(q);
  const out: Partial<AppState> = {};
  const v = p.get('v');
  if (
    v === 'explore' ||
    v === 'dictionary' ||
    v === 'progressions' ||
    v === 'genres' ||
    v === 'practice' ||
    v === 'translator'
  )
    out.view = v;
  const instrumentKey = p.get('i');
  const explicitInstrument = instrumentKey === 'bass' || instrumentKey === 'guitar' ? instrumentKey : null;
  if (explicitInstrument) out.instrument = explicitInstrument;
  const t = p.get('t');
  if (t) {
    const strings = t.split(',').filter(Boolean);
    const playable =
      strings.length >= MIN_TUNING_STRINGS &&
      strings.length <= MAX_TUNING_STRINGS &&
      strings.every((note) => midiOf(note) != null);
    if (playable) {
      out.tuning = strings;
      // A decoded tuning closes the custom editor. TuningSelector still matches presets.
      out.custom = false;
      out.instrument = inferInstrument(strings, explicitInstrument);
    }
  } else if (!explicitInstrument) {
    // Leave instrument unset so a partial hash keeps the session's instrument.
  }
  const lh = p.get('lh');
  if (lh === '1') out.leftHanded = true;
  else if (lh === '0') out.leftHanded = false;
  const m = p.get('m');
  if (m === 'chord' || m === 'scale' || m === 'identify') out.mode = m;
  const root = p.get('r');
  if (root) {
    const spelled = canonicalRoot(root);
    if (spelled) out.root = spelled;
  }
  const quality = p.get('q');
  if (quality != null && CHORD_SUFFIXES.has(quality)) out.quality = quality;
  const scaleType = p.get('sc');
  if (scaleType && SCALE_NAMES.has(scaleType)) out.scaleType = scaleType;
  const keyTonic = p.get('kt');
  if (keyTonic) {
    const spelled = canonicalRoot(keyTonic);
    if (spelled) out.keyTonic = spelled;
  }
  const km = p.get('km');
  if (km === 'major' || km === 'minor') out.keyMode = km;
  const progression = progressionFromHash(p.get('p'));
  if (progression) out.progression = progression;
  const nf = Number(p.get('nf'));
  if (nf === 15 || nf === 19 || nf === 22 || nf === 24) out.numFrets = nf;
  const practiceTool = practiceToolFromHash(p.get('pt'));
  if (practiceTool) out.practiceTool = practiceTool;
  const genreKey = p.get('g');
  const genre = genreKey ? getGenre(genreKey) : undefined;
  if (genre) {
    out.genreId = genre.id;
    const lessonId = p.get('l');
    if (lessonId && genre.lessons.some((lesson) => lesson.id === lessonId)) out.lessonId = lessonId;
  }
  return out;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function statesEqual(a: AppState, b: AppState): boolean {
  return (
    a.view === b.view &&
    a.instrument === b.instrument &&
    a.custom === b.custom &&
    a.leftHanded === b.leftHanded &&
    a.mode === b.mode &&
    a.root === b.root &&
    a.quality === b.quality &&
    a.scaleType === b.scaleType &&
    a.keyTonic === b.keyTonic &&
    a.keyMode === b.keyMode &&
    a.numFrets === b.numFrets &&
    a.practiceTool === b.practiceTool &&
    a.genreId === b.genreId &&
    a.lessonId === b.lessonId &&
    sameList(a.tuning, b.tuning) &&
    sameList(a.progression, b.progression)
  );
}

/**
 * Apply a pasted or navigated hash to the session already on screen.
 * A full app link (the hash contains `v`) treats omitted `lh`, `nf`, `pt`, `g`, and `l`
 * as the defaults. A fragment without `v`, such as `#r=G`, patches only the keys it carries.
 */
export function mergeHashState(current: AppState, hash: string): AppState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const decoded = decodeState(raw);
  const next: AppState = { ...current, ...decoded };
  if (params.has('v')) {
    if (decoded.instrument === undefined) next.instrument = DEFAULT_STATE.instrument;
    if (decoded.leftHanded === undefined) next.leftHanded = DEFAULT_STATE.leftHanded;
    if (decoded.numFrets === undefined) next.numFrets = DEFAULT_STATE.numFrets;
    if (decoded.practiceTool === undefined) next.practiceTool = DEFAULT_STATE.practiceTool;
    if (decoded.genreId === undefined) next.genreId = DEFAULT_STATE.genreId;
    if (decoded.lessonId === undefined) next.lessonId = DEFAULT_STATE.lessonId;
    if (!params.has('p')) next.progression = DEFAULT_STATE.progression;
  }
  return statesEqual(current, next) ? current : next;
}

function progressionValueFromParams(params: URLSearchParams): string | null {
  if (!params.has('progression')) return null;
  const value = params.get('progression')?.trim() ?? '';
  return value ? value : null;
}

/**
 * Read a `progression` query from the page search string or hash.
 * Accepts `?progression=Em7,A7`, encoded commas, and `#progressions?progression=…`.
 */
export function readProgressionQuery(search: string, hash: string): string | null {
  const searchParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const fromSearch = progressionValueFromParams(searchParams);
  if (fromSearch) return fromSearch;

  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!rawHash) return null;

  const queryIndex = rawHash.indexOf('?');
  if (queryIndex >= 0) {
    const fromHashQuery = progressionValueFromParams(new URLSearchParams(rawHash.slice(queryIndex + 1)));
    if (fromHashQuery) return fromHashQuery;
  }

  return progressionValueFromParams(new URLSearchParams(rawHash));
}

/** Open Progressions and fill it when a `progression` query is present. */
export function applyProgressionQuery(state: AppState, search: string, hash: string): AppState {
  const raw = readProgressionQuery(search, hash);
  if (raw == null) return state;
  const progression = progressionTokensFromText(raw, state.keyTonic, state.keyMode).slice(
    0,
    MAX_PROGRESSION_CHORDS,
  );
  return { ...state, view: 'progressions', progression };
}

/** Initial app state from the current location, including `?progression=` boot. */
export function bootAppState(search: string, hash: string): AppState {
  return applyProgressionQuery({ ...DEFAULT_STATE, ...decodeState(hash) }, search, hash);
}
