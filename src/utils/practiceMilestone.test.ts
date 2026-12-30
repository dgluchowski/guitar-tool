import { describe, expect, it } from 'vitest';
import { audioStartMessage, METRONOME_CLICK } from './audio';
import { notesForDictionaryPlayback, showDictionaryStop } from './dictionaryPlayback';
import { earQuizShortcut, playButtonLabel } from './earQuiz';
import { findChordShapes, notesForChord, voicePitchClasses } from './engine';
import { isTypingTarget } from './keyboard';
import { DEFAULT_MAX_FREQ, micErrorMessage } from '../hooks/useMicPitch';
import { noteAtFret, noteToFrequency } from './notes';
import { playerPlaybackKey, progressionPlaybackKey } from './playbackKey';
import { clampTempo, metronomeStartLabel, nextTapTempo } from './tempo';
import { guitarStringNumber, TRAINER_EMPTY_POOL, trainerEmptyMessage, trainerIdleCopy, trainerStringLabel } from './trainerCopy';
import { pitchStatus } from './tunerReadout';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];

describe('metronome click', () => {
  it('uses a short high woodblock instead of a sub-bass membrane', () => {
    expect(METRONOME_CLICK.accent).toBe('C5');
    expect(METRONOME_CLICK.weak).toBe('G4');
    expect(METRONOME_CLICK.volume).toBe(-6);
    expect(METRONOME_CLICK.envelope.sustain).toBe(0);
    expect(METRONOME_CLICK.envelope.decay).toBeLessThan(0.1);
    expect(METRONOME_CLICK.accent).not.toBe('C2');
    expect(METRONOME_CLICK.weak).not.toBe('G1');
    expect(audioStartMessage()).toContain('Allow sound');
    expect(metronomeStartLabel(true, false)).toBe('Starting…');
    expect(metronomeStartLabel(false, true)).toBe('■ Stop');
    expect(metronomeStartLabel(false, false)).toBe('▶ Start');
  });

  it('asks for a second tap before it estimates a tempo', () => {
    const first = nextTapTempo([], 1_000);
    expect(first.hint).toBe('Tap again…');
    expect(first.bpm).toBeNull();
    const second = nextTapTempo(first.taps, 1_500);
    expect(second.hint).toBeNull();
    expect(second.bpm).toBe(120);
    expect(clampTempo(9, 40, 200)).toBe(40);
    expect(clampTempo(260, 40, 200)).toBe(200);
    expect(clampTempo(Number.NaN, 40, 240)).toBe(40);
  });

  it('leaves Space alone while a field is focused', () => {
    expect(isTypingTarget({ tagName: 'input' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('ear quiz controls', () => {
  it('renames Play after the first listen and maps the shortcuts', () => {
    expect(playButtonLabel(false)).toBe('▶ Play');
    expect(playButtonLabel(true)).toBe('↻ Replay');
    expect(earQuizShortcut(' ', false)).toBe('play');
    expect(earQuizShortcut('r', true)).toBe('play');
    expect(earQuizShortcut('R', false)).toBe('play');
    expect(earQuizShortcut('Enter', false)).toBeNull();
    expect(earQuizShortcut('Enter', true)).toBe('next');
    expect(earQuizShortcut('x', true)).toBeNull();
  });
});

describe('tuner pitch and mic errors', () => {
  it('accepts high-fret fundamentals and names the extra mic failures', () => {
    expect(DEFAULT_MAX_FREQ).toBeGreaterThanOrEqual(1760);
    expect(DEFAULT_MAX_FREQ).toBe(1800);
    expect(micErrorMessage(new DOMException('denied', 'NotFoundError'))).toBe(
      'No microphone was found. Connect a mic or audio interface and try again.',
    );
    expect(micErrorMessage(new DOMException('busy', 'NotReadableError'))).toBe(
      'Your microphone is in use by another app. Close other audio apps and try again.',
    );
    expect(micErrorMessage(new DOMException('insecure', 'SecurityError'))).toBe(
      'Microphone access requires HTTPS or localhost.',
    );
    expect(micErrorMessage(new DOMException('no', 'NotAllowedError'))).toContain('denied');
    expect(micErrorMessage(new Error('device gone'))).toBe('device gone');
    expect(micErrorMessage(null)).toBe('Could not start the microphone.');
  });

  it('does not call an octave error in tune, and says when the needle is pinned', () => {
    const e2 = noteToFrequency('E2')!;
    const e3 = noteToFrequency('E3')!;
    const low = pitchStatus(e2, e3)!;
    expect(low.rawSemis).toBeCloseTo(-12, 4);
    expect(low.inTune).toBe(false);
    expect(low.offScale).toBe(true);
    expect(low.message).toContain('Tune up ↑');
    expect(low.message).toContain('1 octave low');
    expect(low.message).toContain('Needle is off scale');
    expect(low.needleCents).toBe(-50);

    const high = pitchStatus(e3, e2)!;
    expect(high.rawSemis).toBeCloseTo(12, 4);
    expect(high.inTune).toBe(false);
    expect(high.message).toContain('1 octave high');
    expect(high.message).toContain('Tune down ↓');

    const matched = pitchStatus(e2, e2)!;
    expect(matched.inTune).toBe(true);
    expect(matched.message).toBe('In tune ✓');

    const tritone = pitchStatus(noteToFrequency('A#2')!, e2)!;
    expect(Math.abs(tritone.rawSemis)).toBeGreaterThanOrEqual(6 - 1e-9);
    expect(tritone.inTune).toBe(false);
    expect(tritone.message).toContain('too high');

    const a4 = noteToFrequency('A4')!;
    const sixty = pitchStatus(a4 * 2 ** (0.6 / 12), a4)!;
    expect(Math.abs(sixty.rawSemis)).toBeLessThan(6);
    expect(sixty.offScale).toBe(true);
    expect(sixty.inTune).toBe(false);
    expect(sixty.message).toContain('Off scale');

    const four = pitchStatus(a4 * 2 ** (0.04 / 12), a4)!;
    expect(four.inTune).toBe(true);
  });
});

describe('note trainer copy', () => {
  it('numbers strings from the thickest and explains an empty pool', () => {
    expect(guitarStringNumber(0, 6)).toBe(6);
    expect(guitarStringNumber(5, 6)).toBe(1);
    expect(guitarStringNumber(0, 7)).toBe(7);
    expect(trainerStringLabel(0, 'E2', 6)).toBe('6 · E2');
    expect(trainerStringLabel(5, 'E4', 6)).toBe('1 · E4');
    expect(trainerIdleCopy(false)).toContain('play the note shown');
    expect(trainerIdleCopy(true)).toBe('Press Start session and tap the matching fret on the neck.');
    expect(trainerIdleCopy(true)).not.toMatch(/mic|Audio stays/i);
    expect(trainerEmptyMessage(true)).toBe(TRAINER_EMPTY_POOL);
    expect(trainerEmptyMessage(false)).toContain('Widen the window');
    expect(trainerEmptyMessage(false)).not.toContain('Naturals only enabled');
  });
});

describe('playback identity and dictionary notes', () => {
  it('keeps tempo out of the keys that restart playback', () => {
    const progressions = progressionPlaybackKey({
      keyTonic: 'C',
      keyMode: 'major',
      neck: 'open',
      tuning: STANDARD,
      progression: ['I', 'V'],
    });
    expect(progressions).not.toMatch(/90|bpm/);
    expect(
      progressionPlaybackKey({
        keyTonic: 'C',
        keyMode: 'major',
        neck: 'mid',
        tuning: STANDARD,
        progression: ['I', 'V'],
      }),
    ).not.toBe(progressions);
    const player = playerPlaybackKey({
      keyTonic: 'C',
      keyMode: 'major',
      numerals: ['ii7', 'V7'],
      tuning: STANDARD,
      numFrets: 15,
    });
    expect(player).not.toMatch(/90|bpm|loop/);
  });

  it('prefers the first fretted shape and falls back when none fits', () => {
    const shape = findChordShapes('C', STANDARD, { limit: 1 })[0];
    const fretted = shape.positions
      .slice()
      .sort((a, b) => a.string - b.string)
      .map((position) => noteAtFret(STANDARD[position.string], position.fret));
    expect(fretted.length).toBeGreaterThan(0);
    expect(notesForDictionaryPlayback('C', STANDARD)).toEqual(fretted);
    expect(showDictionaryStop(false)).toBe(true);
    expect(showDictionaryStop(true)).toBe(false);
    const close = voicePitchClasses(notesForChord('C').pitches.map((pitch) => pitch.pc));
    expect(notesForDictionaryPlayback('C', ['E2'])).toEqual(close);
  });
});
