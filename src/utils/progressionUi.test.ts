import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from './notes';
import {
  SUGGESTION_PREVIEW_COUNT,
  buildPreviewSteps,
  clampVoicingIndex,
  frettedNotesForShape,
  listNeckVoicings,
  parseProgressionEntries,
  parseProgressionEntry,
  plainLanguageRole,
  rankedSuggestionList,
  resolveProgressionShapes,
} from './progressionUi';

const STANDARD = [...DEFAULT_TUNING.strings];

describe('parseProgressionEntry', () => {
  it('accepts chord names with no prior key setup', () => {
    expect(parseProgressionEntry('Em7', 'C', 'major')).toEqual({
      ok: true,
      token: 'Em7',
      symbol: 'Em7',
    });
    expect(parseProgressionEntry('A7', 'C', 'major')).toEqual({
      ok: true,
      token: 'A7',
      symbol: 'A7',
    });
    expect(parseProgressionEntry('Am/F#', 'C', 'major')).toMatchObject({
      ok: true,
      symbol: 'Am/F#',
    });
  });

  it('accepts Roman numerals in the same input', () => {
    expect(parseProgressionEntry('ii', 'D', 'major')).toEqual({
      ok: true,
      token: 'ii',
      symbol: 'Em',
    });
    expect(parseProgressionEntry('V7', 'D', 'major')).toEqual({
      ok: true,
      token: 'V7',
      symbol: 'A7',
    });
  });

  it('rejects empty and unknown tokens', () => {
    expect(parseProgressionEntry('  ', 'C', 'major').ok).toBe(false);
    expect(parseProgressionEntry('notachord', 'C', 'major').ok).toBe(false);
    expect(parseProgressionEntry('I–V–vi–IV', 'C', 'major').ok).toBe(false);
  });

  it('accepts a dashed Roman-numeral progression in the current key', () => {
    expect(parseProgressionEntries('I–V–vi–IV', 'C', 'major')).toEqual({
      ok: true,
      entries: [
        { token: 'I', symbol: 'C' },
        { token: 'V', symbol: 'G' },
        { token: 'vi', symbol: 'Am' },
        { token: 'IV', symbol: 'F' },
      ],
    });
    expect(parseProgressionEntries('ii-V-I', 'C', 'major')).toEqual({
      ok: true,
      entries: [
        { token: 'ii', symbol: 'Dm' },
        { token: 'V', symbol: 'G' },
        { token: 'I', symbol: 'C' },
      ],
    });
    expect(parseProgressionEntries('Em7, A7, D, Bm7', 'C', 'major')).toMatchObject({
      ok: true,
      entries: [
        { token: 'Em7', symbol: 'Em7' },
        { token: 'A7', symbol: 'A7' },
        { token: 'D', symbol: 'D' },
        { token: 'Bm7', symbol: 'Bm7' },
      ],
    });
  });
});

describe('rankedSuggestionList', () => {
  it('returns a short ranked list after Em7 → A7', () => {
    const suggestions = rankedSuggestionList(['Em7', 'A7'], 'D', 'major', { limit: 14 });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.length).toBeLessThanOrEqual(14);
    expect(suggestions.slice(0, SUGGESTION_PREVIEW_COUNT).map((s) => s.symbol)).toContain('D');
    const top = suggestions[0];
    expect(plainLanguageRole(top.reason, top.category)).toBeTruthy();
  });

  it('key lock keeps diatonic suggestions when available', () => {
    const locked = rankedSuggestionList(['Em7', 'A7'], 'D', 'major', { limit: 14, keyLock: true });
    expect(locked.every((s) => s.category === 'diatonic')).toBe(true);
    expect(locked.map((s) => s.symbol)).toContain('D');
  });
});

describe('preview and voicing helpers', () => {
  it('builds preview steps without mutating the progression notes', () => {
    const progressionNotes = [
      ['E3', 'G3', 'B3', 'D4'],
      ['A3', 'C#4', 'E4', 'G4'],
    ];
    const preview = ['D3', 'F#3', 'A3'];
    const before = progressionNotes.map((row) => [...row]);
    const steps = buildPreviewSteps(progressionNotes, preview);
    expect(steps).toHaveLength(3);
    expect(steps[2]?.notes).toEqual(preview);
    expect(progressionNotes).toEqual(before);
  });

  it('keeps a chosen neck voicing for playback', () => {
    const pool = listNeckVoicings('A7', STANDARD, 15);
    expect(pool.length).toBeGreaterThan(1);
    const raised = clampVoicingIndex(1, pool.length);
    const shapes = resolveProgressionShapes(['A7'], STANDARD, 15, 'open', [raised]);
    expect(shapes[0]).toEqual(pool[raised]);
    const notes = frettedNotesForShape(shapes[0]!, STANDARD);
    expect(notes.length).toBeGreaterThan(0);
    // Default open pick can differ from an explicit higher voicing.
    const defaults = resolveProgressionShapes(['A7'], STANDARD, 15, 'open', [null]);
    if (defaults[0] && shapes[0]) {
      const sameFrets =
        defaults[0].frets.join(',') === shapes[0].frets.join(',');
      if (pool.length > 1 && raised > 0) {
        expect(sameFrets || shapes[0].baseFret >= defaults[0].baseFret).toBe(true);
      }
    }
  });
});
