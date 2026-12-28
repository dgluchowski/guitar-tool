import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ScoreView from '../components/ScoreView';
import { decodeState, DEFAULT_STATE, encodeState } from './appState';
import { findChordShapes, findChordShapesByPosition } from './engine';
import {
  BASS_TUNINGS,
  findTuningPreset,
  inferInstrument,
  instrumentSummary,
  midiOf,
  noteToFrequency,
  TUNINGS,
} from './notes';
import { parseAsciiTab } from '../translator/asciiTab';
import { exportAsciiTab } from '../translator/exportAscii';
import { exportMusicXml } from '../translator/exportMusicxml';
import { fingerScore } from '../translator/fingering';
import { importScore } from '../translator/importScore';
import { layoutScore } from '../translator/layout';
import { parseMusicXml } from '../translator/musicxml';
import { bassStaffPos, writtenPitch, pitchFromMidi } from '../translator/pitch';
import bassGroove from '../translator/fixtures/bass-groove.txt?raw';

const BASS4 = ['E1', 'A1', 'D2', 'G2'];
const BASS5 = ['B0', 'E1', 'A1', 'D2', 'G2'];
const BASS6 = ['B0', 'E1', 'A1', 'D2', 'G2', 'C3'];

describe('bass tunings', () => {
  it('stores concert-pitch MIDI for every 4-, 5-, and 6-string preset', () => {
    const byId = Object.fromEntries(BASS_TUNINGS.map((tuning) => [tuning.id, tuning.strings]));
    expect(byId['bass-standard']).toEqual(['E1', 'A1', 'D2', 'G2']);
    expect(byId['bass-drop-d']).toEqual(['D1', 'A1', 'D2', 'G2']);
    expect(byId['bass-half-step-down']).toEqual(['Eb1', 'Ab1', 'Db2', 'Gb2']);
    expect(byId['bass-d-standard']).toEqual(['D1', 'G1', 'C2', 'F2']);
    expect(byId['bass-drop-c']).toEqual(['C1', 'G1', 'C2', 'F2']);
    expect(byId['bass-c-standard']).toEqual(['C1', 'F1', 'Bb1', 'Eb2']);
    expect(byId['bass-standard-5']).toEqual(['B0', 'E1', 'A1', 'D2', 'G2']);
    expect(byId['bass-drop-a-5']).toEqual(['A0', 'E1', 'A1', 'D2', 'G2']);
    expect(byId['bass-half-step-down-5']).toEqual(['Bb0', 'Eb1', 'Ab1', 'Db2', 'Gb2']);
    expect(byId['bass-tenor']).toEqual(['E1', 'A1', 'D2', 'G2', 'C3']);
    expect(byId['bass-standard-6']).toEqual(['B0', 'E1', 'A1', 'D2', 'G2', 'C3']);
    expect(byId['bass-drop-a-6']).toEqual(['A0', 'E1', 'A1', 'D2', 'G2', 'C3']);
    expect(midiOf('E1')).toBe(28);
    expect(midiOf('B0')).toBe(23);
    expect(noteToFrequency('E1')).toBeCloseTo(41.2, 1);
    expect(noteToFrequency('B0')).toBeCloseTo(30.87, 1);
  });

  it('keeps every existing guitar preset intact', () => {
    expect(TUNINGS.find((tuning) => tuning.id === 'standard')?.strings).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(TUNINGS.find((tuning) => tuning.id === 'standard-7')?.strings).toEqual(['B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(TUNINGS.find((tuning) => tuning.id === 'drop-e')?.strings).toEqual(['E1', 'B1', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(findTuningPreset(['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], 'guitar')?.id).toBe('standard');
  });
});

describe('bass URL state', () => {
  it('round-trips instrument, string count, and tuning', () => {
    const state = {
      ...DEFAULT_STATE,
      instrument: 'bass' as const,
      tuning: [...BASS5],
      view: 'dictionary' as const,
    };
    const encoded = encodeState(state);
    expect(encoded).toContain('i=bass');
    expect(encoded).toContain('t=B0%2CE1%2CA1%2CD2%2CG2');
    const decoded = decodeState(encoded);
    expect(decoded.instrument).toBe('bass');
    expect(decoded.tuning).toEqual(BASS5);
    expect(inferInstrument(BASS4)).toBe('bass');
    expect(instrumentSummary('bass', BASS4)).toBe('Bass · 4-string · Standard (E A D G)');
    expect(instrumentSummary('guitar', DEFAULT_STATE.tuning)).toContain('Guitar · 6-string');
  });
});

describe('bass chord voicings', () => {
  it('returns playable 4-string shapes that stay on the neck', () => {
    const shapes = findChordShapes('C', BASS4, { instrument: 'bass', maxFrets: 15, limit: 8 });
    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) {
      expect(shape.frets).toHaveLength(4);
      expect(shape.positions.length).toBeGreaterThanOrEqual(2);
      expect(shape.positions.every((pos) => pos.string >= 0 && pos.string < 4)).toBe(true);
    }
    const buckets = findChordShapesByPosition('Am', BASS4, { instrument: 'bass', maxFrets: 15 });
    expect(buckets.some((bucket) => bucket.shapes.length > 0)).toBe(true);
  });

  it('finds 5-string voicings without reading past the last string', () => {
    const shapes = findChordShapes('G7', BASS5, { instrument: 'bass', maxFrets: 15, limit: 8 });
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes.every((shape) => shape.frets.length === 5)).toBe(true);
  });
});

describe('bass notation and tab', () => {
  it('places written F3 on bass-clef line 4', () => {
    const written = writtenPitch(pitchFromMidi(midiOf('F2')!));
    expect(written.octave).toBe(3);
    expect(bassStaffPos(written.step, written.octave)).toBe(6);
  });

  it('engraves a bass clef and a 4-string tab for the groove', async () => {
    const score = await importScore(bassGroove, { tuning: BASS4, fileName: 'bass-groove.txt' });
    expect(score.sourceTuning).toEqual(BASS4);
    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: BASS4, width: 920, mode: 'both', clef: 'bass' }),
    );
    expect(html).toContain('data-testid="bass-clef"');
    expect(html).not.toContain('data-testid="treble-clef"');
    expect(html).toContain('>G<');
    expect((html.match(/class="score-tab-line"/g) ?? []).length).toBeGreaterThanOrEqual(4);
    const layout = layoutScore(score, 920, 4, 'both', 'bass');
    expect(layout.stringCount).toBe(4);
  });

  it('round-trips ASCII and MusicXML in bass mode', async () => {
    const score = await importScore(bassGroove, { tuning: BASS4, fileName: 'bass-groove.txt' });
    const ascii = exportAsciiTab(score, BASS4);
    expect(ascii).toMatch(/^G\s*\|/m);
    expect(ascii).toMatch(/^E\s*\|/m);
    const again = parseAsciiTab(ascii, BASS4);
    expect(again.sourceTuning).toEqual(BASS4);
    const xml = exportMusicXml(score, BASS4, 'bass');
    expect(xml).toContain('<clef><sign>F</sign><line>4</line><clef-octave-change>-1</clef-octave-change></clef>');
    expect(xml).toContain('<part-name>Bass</part-name>');
    expect(xml).toContain('<staff-lines>4</staff-lines>');
    const parsed = parseMusicXml(xml, 4);
    expect(parsed.sourceTuning).toEqual(BASS4);
    const fingered = fingerScore(parsed, BASS4, { keepExisting: true });
    expect(fingered.measures[0].notes.some((note) => note.string != null)).toBe(true);
  });

  it('engraves 5- and 6-string bass tab labels', async () => {
    const five = 'G|---|\nD|---|\nA|---|\nE|---|\nB|-0-|';
    const six = 'C|---|\nG|---|\nD|---|\nA|---|\nE|---|\nB|-0-|';
    const score5 = await importScore(five, { tuning: BASS5, fileName: 'five.txt' });
    const score6 = await importScore(six, { tuning: BASS6, fileName: 'six.txt' });
    const html5 = renderToStaticMarkup(
      createElement(ScoreView, { score: score5, tuning: BASS5, width: 720, mode: 'tab', clef: 'bass' }),
    );
    const html6 = renderToStaticMarkup(
      createElement(ScoreView, { score: score6, tuning: BASS6, width: 720, mode: 'tab', clef: 'bass' }),
    );
    expect((html5.match(/class="score-tab-line"/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect((html6.match(/class="score-tab-line"/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });
});
