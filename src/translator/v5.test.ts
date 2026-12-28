import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../utils/notes';
import { importScore } from './importScore';
import {
  chordStems,
  layoutScore,
  notationInkBottom,
  noteY,
  NOTATION_TAB_CLEARANCE,
  staffY,
  STEM_LEN,
  tabY,
} from './layout';
import { parseMusicXml } from './musicxml';
import carcassiXml from './fixtures/carcassi-op59-prelude-2.musicxml?raw';
import sorXml from './fixtures/sor-op60-no1.musicxml?raw';
import type { Score, ScoreMeasure } from './types';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;

function meterTicks(score: Score, measure: ScoreMeasure): number {
  return Math.round(score.divisions * measure.beats * (4 / measure.beatType));
}

function measureTicks(measure: ScoreMeasure): number {
  return Math.max(0, ...measure.notes.map((note) => note.onset + note.duration));
}

function lowestStemOrTail(systemMeasures: ReturnType<typeof layoutScore>['systems'][number]['measures'], staffTop: number): number {
  let lowest = staffTop;
  for (const measure of systemMeasures) {
    for (const event of measure.events) {
      for (const stem of chordStems(event.notes)) {
        if (stem.notes[0]?.note.type === 'whole' || stem.stemUp) continue;
        const tip = Math.max(...stem.notes.map((note) => noteY(staffTop, note.staffPos))) + STEM_LEN;
        lowest = Math.max(lowest, tip);
      }
    }
  }
  return lowest;
}

describe('built-in sample meters', () => {
  it('fills every Sor Op. 60 No. 1 and Carcassi Prelude 2 bar to its time signature', async () => {
    const samples = [
      { xml: sorXml, fileName: 'sor-op60-no1.musicxml', measures: 16 },
      { xml: carcassiXml, fileName: 'carcassi-op59-prelude-2.musicxml', measures: 8 },
    ];
    for (const sample of samples) {
      const parsed = parseMusicXml(sample.xml);
      const score = await importScore(sample.xml, { tuning: STANDARD, fileName: sample.fileName });
      expect(parsed.measures).toHaveLength(sample.measures);
      expect(score.measures).toHaveLength(sample.measures);
      for (const measure of parsed.measures) {
        expect(measureTicks(measure), `${sample.fileName} m${measure.number}`).toBe(meterTicks(parsed, measure));
      }
      for (const measure of score.measures) {
        expect(measureTicks(measure), `${sample.fileName} fingered m${measure.number}`).toBe(meterTicks(score, measure));
      }
    }
  });

  it('closes the three short cadential bars with the missing quarter rest', () => {
    const sor = parseMusicXml(sorXml);
    const carcassi = parseMusicXml(carcassiXml);
    for (const number of [8, 16]) {
      const measure = sor.measures.find((item) => item.number === number);
      const rest = measure?.notes.find((note) => note.rest);
      expect(measureTicks(measure!)).toBe(1920);
      expect(rest?.duration).toBe(480);
      expect(rest?.onset).toBe(1440);
    }
    const last = carcassi.measures.find((item) => item.number === 8);
    const rest = last?.notes.find((note) => note.rest);
    expect(measureTicks(last!)).toBe(1920);
    expect(rest?.duration).toBe(480);
    expect(rest?.onset).toBe(1440);
    const cadence = last?.notes.filter((note) => note.onset === 960 && note.pitch);
    expect(cadence?.map((note) => note.pitch?.midi).sort((a, b) => a! - b!)).toEqual([45, 57]);
  });
});

describe('Both-view staff clearance', () => {
  it('keeps the TAB staff below the lowest notation stem or tail', async () => {
    const samples = [
      { xml: sorXml, fileName: 'sor-op60-no1.musicxml' },
      { xml: carcassiXml, fileName: 'prelude-2.musicxml' },
    ];
    for (const sample of samples) {
      const score = await importScore(sample.xml, { tuning: STANDARD, fileName: sample.fileName });
      const layout = layoutScore(score, 920, 6, 'both');
      expect(layout.systems.length).toBeGreaterThan(0);
      for (const system of layout.systems) {
        const staffTop = staffY(system.y, system.staffOffset);
        const tabTop = tabY(system.y, 'both', system.staffOffset, system.tabOffset);
        const inkBottom = notationInkBottom(system.measures, staffTop);
        const stemBottom = lowestStemOrTail(system.measures, staffTop);
        expect(tabTop).toBeGreaterThan(inkBottom);
        expect(tabTop).toBeGreaterThan(stemBottom);
        expect(tabTop - inkBottom).toBeGreaterThanOrEqual(NOTATION_TAB_CLEARANCE - 0.01);
        expect(tabTop - stemBottom).toBeGreaterThanOrEqual(NOTATION_TAB_CLEARANCE - 0.01);
        expect(system.y + system.height).toBeGreaterThan(tabTop);
      }
    }
  });
});
