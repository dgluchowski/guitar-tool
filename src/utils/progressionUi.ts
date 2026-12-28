import { notesForChord, findChordShapesByPosition, type ChordShape, type NeckZoneChoice, selectProgressionVoicings } from './engine';
import type { Instrument } from './notes';
import { isChordSymbolToken, parseChordSymbol } from './chordSymbol';
import {
  suggestNextChords,
  type NextChordSuggestion,
} from './harmonicAnalysis';
import { resolveNumeral, type KeyMode } from './keys';
import { noteAtFret, prefersFlatKey, spellPitchClass, tuningUsesFlats } from './notes';

export const SUGGESTION_PREVIEW_COUNT = 5;

export type ProgressionEntryResult =
  | { ok: true; token: string; symbol: string }
  | { ok: false; error: string };

export type ProgressionEntriesResult =
  | { ok: true; entries: { token: string; symbol: string }[]; skipped: string[] }
  | { ok: false; error: string; skipped: string[] };

/** Split a typed progression on commas, dashes, pipes, or spaces, keeping slash chords intact. */
export function splitProgressionEntry(raw: string): string[] {
  return raw
    .replace(/[–—−]/g, '-')
    .split(/[\s,;|-]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Accept a chord name (Dm, Em7, A7) or Roman numeral (I, ii, V7) with no prior setup.
 */
export function parseProgressionEntry(raw: string, tonic: string, mode: KeyMode): ProgressionEntryResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Type a chord name or Roman numeral.' };

  if (!isChordSymbolToken(trimmed) && /^[b#]*[ivIV]/.test(trimmed)) {
    const symbol = resolveNumeral(trimmed, tonic, mode);
    if (symbol) return { ok: true, token: trimmed, symbol };
    return { ok: false, error: `Unknown numeral "${trimmed}". Try I, ii, V7, vii°, bVII, or V7/ii.` };
  }

  const parsed = parseChordSymbol(trimmed);
  if (parsed.ok) return { ok: true, token: parsed.chord.symbol, symbol: parsed.chord.symbol };
  return { ok: false, error: parsed.error };
}

export function skippedChordNote(skipped: string[]): string {
  if (skipped.length === 1) return `Skipped unrecognized chord: ${skipped[0]}`;
  return `Skipped unrecognized chords: ${skipped.join(', ')}`;
}

/**
 * Accept one chord or a separated progression such as I–V–vi–IV or Em7 A7 D Bm7.
 * Numerals resolve in the current key so a typed I stays the tonic.
 * Unrecognized tokens are skipped when at least one chord parses.
 */
export function parseProgressionEntries(raw: string, tonic: string, mode: KeyMode): ProgressionEntriesResult {
  const parts = splitProgressionEntry(raw);
  if (parts.length === 0) return { ok: false, error: 'Type a chord name or Roman numeral.', skipped: [] };
  const entries: { token: string; symbol: string }[] = [];
  const skipped: string[] = [];
  let firstError = '';
  for (const part of parts) {
    const parsed = parseProgressionEntry(part, tonic, mode);
    if (!parsed.ok) {
      skipped.push(part);
      if (!firstError) firstError = parsed.error;
      continue;
    }
    entries.push({ token: parsed.token, symbol: parsed.symbol });
  }
  if (entries.length === 0) {
    return {
      ok: false,
      error: parts.length === 1 ? firstError : skippedChordNote(skipped),
      skipped,
    };
  }
  return { ok: true, entries, skipped };
}

/** Tokens from a progression list, dropping unrecognized entries. */
export function progressionTokensFromText(raw: string, tonic: string, mode: KeyMode): string[] {
  const parsed = parseProgressionEntries(raw, tonic, mode);
  return parsed.ok ? parsed.entries.map((entry) => entry.token) : [];
}

/** Plain-language role for autocomplete-style suggestion rows. */
export function plainLanguageRole(reason: string, category: NextChordSuggestion['category']): string {
  if (/ii–V–Imaj7|ii–V–I/i.test(reason)) return 'resolves home';
  if (/deceptive/i.test(reason)) return 'turns away from home';
  if (/ii → V7/i.test(reason)) return 'builds toward the dominant';
  if (/resolve to tonic|passing dim →|dim → maj7/i.test(reason)) return 'resolves up';
  if (/V7\/V|chromatic bass|vii°/i.test(reason)) return 'adds tension';
  if (/borrowed|parallel|bVII|bVI|bIII|ii°|m6|bVImaj7|harmonic minor/i.test(reason)) return 'adds color';
  if (/I → vi|vi →|I → IV|V → IV|back to ii–V/i.test(reason)) return 'keeps the progression moving';
  if (category === 'secondary') return 'adds tension';
  if (category === 'borrowed') return 'adds color';
  if (/diatonic/i.test(reason)) return 'stays in key';
  return 'fits the progression';
}

/** Note names for a suggestion chip, spelled for the active key/tuning. */
export function suggestionNoteNames(symbol: string, tonic: string, tuning: string[]): string[] {
  const set = notesForChord(symbol);
  const flats = prefersFlatKey(tonic) || prefersFlatKey(set.root) || tuningUsesFlats(tuning);
  return set.pitches.map((p) => spellPitchClass(p.pc, flats));
}

/**
 * Ranked short list for the autocomplete-style panel.
 * Keeps suggestNextChords ordering; optional key-lock keeps diatonic suggestions only.
 */
export function rankedSuggestionList(
  chords: string[],
  tonic: string,
  mode: KeyMode,
  options: { limit?: number; keyLock?: boolean } = {},
): NextChordSuggestion[] {
  const limit = options.limit ?? 14;
  const raw = suggestNextChords(chords, tonic, mode, limit);
  if (!options.keyLock) return raw;
  const diatonic = raw.filter((s) => s.category === 'diatonic');
  return diatonic.length ? diatonic : raw;
}

/** Voicings ordered low → high on the neck for arrow stepping. */
export function listNeckVoicings(
  symbol: string,
  tuning: string[],
  maxFrets: number,
  instrument?: Instrument,
): ChordShape[] {
  if (!symbol || tuning.length < 2) return [];
  const buckets = findChordShapesByPosition(symbol, tuning, { maxFrets, instrument });
  const seen = new Set<string>();
  const shapes: ChordShape[] = [];
  for (const bucket of buckets) {
    for (const shape of bucket.shapes) {
      const key = shape.frets.map((f) => (f == null ? 'x' : f)).join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      shapes.push(shape);
    }
  }
  return shapes.sort((a, b) => a.baseFret - b.baseFret || a.score - b.score);
}

export function clampVoicingIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index));
}

/** Default zone voicings, with optional per-step neck indexes overriding the pick. */
export function resolveProgressionShapes(
  symbols: string[],
  tuning: string[],
  maxFrets: number,
  neck: NeckZoneChoice,
  voicingIndexes: readonly (number | null | undefined)[],
  instrument?: Instrument,
): (ChordShape | null)[] {
  const defaults = selectProgressionVoicings(symbols, tuning, maxFrets, neck, instrument);
  return symbols.map((symbol, i) => {
    const choice = voicingIndexes[i];
    if (choice == null) return defaults[i] ?? null;
    const pool = listNeckVoicings(symbol, tuning, maxFrets, instrument);
    if (!pool.length) return defaults[i] ?? null;
    return pool[clampVoicingIndex(choice, pool.length)] ?? null;
  });
}

export function frettedNotesForShape(shape: ChordShape, tuning: string[]): string[] {
  return shape.positions
    .slice()
    .sort((a, b) => a.string - b.string)
    .map((p) => noteAtFret(tuning[p.string], p.fret));
}

/** Build playback steps for the current progression plus an optional preview chord. */
export function buildPreviewSteps(
  progressionNotes: string[][],
  previewNotes: string[] | null,
): { notes: string[] }[] {
  const steps = progressionNotes.filter((notes) => notes.length > 0).map((notes) => ({ notes }));
  if (previewNotes?.length) steps.push({ notes: previewNotes });
  return steps;
}
