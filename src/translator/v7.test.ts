import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../utils/notes';
import { parseAsciiTab } from './asciiTab';
import { exportAsciiTab } from './exportAscii';
import { exportMusicXml } from './exportMusicxml';
import { importScore } from './importScore';
import { parseMusicXml } from './musicxml';
import originalRiff from './fixtures/original-riff.musicxml?raw';
import originalRiffAscii from './fixtures/original-riff.txt?raw';
import type { Score, ScoreMeasure, ScoreNote } from './types';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ScoreView from '../components/ScoreView';
import { layoutScore, tabFretWidth } from './layout';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;

function sounding(score: Score): ScoreNote[] {
  return score.measures.flatMap((measure) => measure.notes.filter((note) => !note.rest));
}

function meterTicks(score: Score, measure: ScoreMeasure): number {
  return Math.round(score.divisions * measure.beats * (4 / measure.beatType));
}

function measureTicks(measure: ScoreMeasure): number {
  return Math.max(0, ...measure.notes.map((note) => note.onset + note.duration));
}

function cellLabel(note: ScoreNote): string {
  const tech = note.techniques.filter((item) => item !== 'x').join('');
  if (note.dead) return `x@${note.string}`;
  if (note.harmonicKind === 'tapped') return `${note.tapFret}<${note.harmonic}>${tech}@${note.string}`;
  if (note.harmonic != null) return `<${note.harmonic}>${tech}@${note.string}`;
  return `${note.fret}${tech}@${note.string}`;
}

function measureCells(measure: ScoreMeasure): string[] {
  return measure.notes
    .filter((note) => !note.rest)
    .map((note) => `${note.onset}:${cellLabel(note)}${note.chord ? 'c' : ''}`);
}

function tabCells(score: Score): string[] {
  return score.measures.flatMap((measure) => {
    const groups = new Map<number, string[]>();
    for (const note of measure.notes) {
      if (note.rest) continue;
      const cell = note.dead
        ? `x@${note.string}`
        : note.harmonicKind === 'tapped'
          ? `${note.tapFret}<${note.harmonic}>@${note.string}`
          : note.harmonic != null
            ? `<${note.harmonic}>@${note.string}`
            : `${note.fret}@${note.string}`;
      const list = groups.get(note.onset) ?? [];
      list.push(cell);
      groups.set(note.onset, list);
    }
    return [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .flatMap(([, cells]) => cells.sort());
  });
}

function techniqueSet(score: Score): string[] {
  return [...new Set(sounding(score).flatMap((note) => note.techniques.filter((tech) => tech !== 'x')))].sort();
}

function pitches(score: Score): number[] {
  return sounding(score).flatMap((note) => (note.pitch ? [note.pitch.midi] : []));
}

const COHESIVE_BARS: string[][] = [
  [
    '0:0@0',
    '240:7@3',
    '240:7@4c',
    '240:7@5c',
    '480:x@0',
    '600:7h@4',
    '720:8@4',
    '960:7@5',
    '1200:<12>@4',
    '1200:<12>@5c',
    '1440:x@0',
    '1560:8p@4',
    '1680:7@4',
  ],
  [
    '0:8@0',
    '240:9@3',
    '240:7@4c',
    '240:7@5c',
    '480:x@0',
    '600:7/@5',
    '720:10@5',
    '960:7@5',
    '1200:8@4',
    '1440:x@0',
    '1680:7@4',
  ],
  [
    '0:0@1',
    '240:5@2',
    '240:7@3c',
    '240:5@4c',
    '480:x@1',
    '600:5h@5',
    '720:7@5',
    '960:8@5',
    '1200:<12>@3',
    '1200:<12>@4c',
    '1440:x@1',
    '1560:8p@4',
    '1680:7@4',
  ],
  [
    '0:7@0',
    '240:7@2',
    '240:8@3c',
    '240:8@4c',
    '480:x@0',
    '600:7h@5',
    '720:8@5',
    '960:10p@5',
    '1080:8@5',
    '1200:7@5',
    '1440:x@0',
    '1560:8/@3',
    '1680:9@3',
  ],
  [
    '0:0@0',
    '240:9@3',
    '240:7@4c',
    '240:7@5c',
    '480:x@0',
    '600:7<19>@4',
    '960:7<19>@5',
    '1200:8<20>@4',
    '1440:x@0',
    '1560:10/@5',
    '1680:12@5',
  ],
  [
    '0:10@2',
    '0:12@3c',
    '0:12@4c',
    '240:10@5',
    '480:x@1',
    '600:12h@5',
    '720:14/@5',
    '960:15@5',
    '1200:14p@5',
    '1320:12@5',
    '1440:x@0',
    '1560:12\\@4',
    '1680:8@4',
  ],
  [
    '0:0@1',
    '240:5@2',
    '240:7@3c',
    '240:5@4c',
    '480:x@1',
    '600:7h@4',
    '720:8@4',
    '960:7@0',
    '960:8@3c',
    '1200:8@4',
    '1440:x@0',
    '1560:8p@4',
    '1680:7@4',
  ],
  [
    '0:0@0',
    '240:<7>@4',
    '240:<7>@5c',
    '480:x@0',
    '600:<7>@3',
    '960:0@0',
    '960:<12>@3c',
    '960:<12>@4c',
    '960:<12>@5c',
  ],
];

describe('Original riff sample', () => {
  it('imports all 8 bars of 4/4 at 124 BPM in G major / E minor', async () => {
    const parsed = parseMusicXml(originalRiff);
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    expect(parsed.title).toBe('Glass Harmonics');
    expect(parsed.composer).toBe('Guitar Tool');
    expect(score.title).toBe('Glass Harmonics');
    expect(score.composer).toBe('Guitar Tool');
    expect(parsed.measures).toHaveLength(8);
    expect(score.measures).toHaveLength(8);
    expect(score.keyFifths).toBe(1);
    expect(score.tempo).toBe(124);
    expect(score.beats).toBe(4);
    expect(score.beatType).toBe(4);
    expect(sounding(score)).toHaveLength(96);
    for (const measure of parsed.measures) {
      expect(measure.beats).toBe(4);
      expect(measure.beatType).toBe(4);
      expect(measureTicks(measure), `parsed m${measure.number}`).toBe(meterTicks(parsed, measure));
      expect(measureTicks(measure), `parsed m${measure.number} ticks`).toBe(1920);
    }
    for (const measure of score.measures) {
      expect(measureTicks(measure), `fingered m${measure.number}`).toBe(meterTicks(score, measure));
      expect(measureTicks(measure), `fingered m${measure.number} ticks`).toBe(1920);
    }
  });

  it('keeps all 8 cohesive bars with natural and tapped harmonics, dead notes, slides, and legato', async () => {
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    expect(score.measures.map(measureCells)).toEqual(COHESIVE_BARS);

    const notes = sounding(score);
    const naturals = notes.filter((note) => note.harmonicKind === 'natural');
    expect(naturals.map((note) => note.harmonic)).toEqual([12, 12, 12, 12, 7, 7, 7, 12, 12, 12]);
    expect(naturals.filter((note) => note.harmonic === 12)).toHaveLength(7);
    expect(naturals.filter((note) => note.harmonic === 7)).toHaveLength(3);
    expect(notes.some((note) => note.harmonic === 7 && note.harmonicKind === 'natural' && note.string === 5)).toBe(true);
    expect(notes.some((note) => note.harmonic === 7 && note.harmonicKind === 'natural' && note.string === 3)).toBe(true);

    const tapped = notes.filter((note) => note.harmonicKind === 'tapped');
    expect(tapped.map((note) => `${note.tapFret}<${note.harmonic}>@${note.string}`)).toEqual([
      '7<19>@4',
      '7<19>@5',
      '8<20>@4',
    ]);

    expect(notes.filter((note) => note.dead)).toHaveLength(15);
    expect(notes.filter((note) => note.techniques.includes('/')).map((note) => `${note.fret}/@${note.string}`)).toEqual([
      '7/@5',
      '8/@3',
      '10/@5',
      '14/@5',
    ]);
    expect(notes.filter((note) => note.techniques.includes('\\')).map((note) => `${note.fret}\\@${note.string}`)).toEqual([
      '12\\@4',
    ]);
    expect(notes.some((note) => note.techniques.includes('h'))).toBe(true);
    expect(notes.some((note) => note.techniques.includes('p'))).toBe(true);
    expect(notes.filter((note) => note.techniques.includes('h'))).toHaveLength(5);
    expect(notes.filter((note) => note.techniques.includes('p'))).toHaveLength(5);

    const m2 = score.measures[1].notes.filter((note) => note.string === 5 && !note.rest);
    expect(m2.map((note) => `${note.fret}${note.techniques.filter((tech) => tech !== 'x').join('')}`)).toEqual([
      '7',
      '7/',
      '10',
      '7',
    ]);
  });

  it('round-trips Original riff through MusicXML export and import', async () => {
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const xml = exportMusicXml(score, STANDARD);
    const round = parseMusicXml(xml);
    expect(round.measures).toHaveLength(8);
    expect(round.keyFifths).toBe(1);
    expect(round.tempo).toBe(124);
    expect(round.title).toBe('Glass Harmonics');
    expect(round.composer).toBe('Guitar Tool');
    expect(sounding(round)).toHaveLength(96);
    for (const measure of round.measures) {
      expect(measureTicks(measure), `xml m${measure.number}`).toBe(meterTicks(round, measure));
      expect(measureTicks(measure), `xml m${measure.number} ticks`).toBe(1920);
    }
    expect(round.measures.map(measureCells)).toEqual(COHESIVE_BARS);
    expect(tabCells(round)).toEqual(tabCells(score));
    expect(pitches(round)).toEqual(pitches(score));
    expect(techniqueSet(round)).toEqual(techniqueSet(score));
    expect(sounding(round).map((note) => [note.onset, note.duration, note.dead, note.harmonicKind, note.techniques.slice().sort().join('')])).toEqual(
      sounding(score).map((note) => [note.onset, note.duration, note.dead, note.harmonicKind, note.techniques.slice().sort().join('')]),
    );
  });

  it('round-trips Original riff through ASCII export and import', async () => {
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toContain('Title: Glass Harmonics');
    expect(ascii).toContain('Artist: Guitar Tool');
    expect(ascii).toContain('Tempo: 124');
    expect(ascii).toContain('<12>');
    expect(ascii).toContain('<7>');
    expect(ascii).toContain('7<19>');
    expect(ascii).toContain('8<20>');
    expect(ascii).toContain('T.H.');
    expect(ascii).toMatch(/x/);
    expect(ascii).toMatch(/7\//);
    expect(ascii).toMatch(/12\\/);
    expect(ascii).toMatch(/7h/);
    expect(ascii).toMatch(/10p/);
    expect(ascii).toMatch(/12h/);
    expect(ascii).toMatch(/14p/);

    const round = parseAsciiTab(ascii, STANDARD);
    expect(round.measures).toHaveLength(8);
    expect(round.tempo).toBe(124);
    expect(round.title).toBe('Glass Harmonics');
    expect([...tabCells(round)].sort()).toEqual([...tabCells(score)].sort());
    expect([...pitches(round)].sort((a, b) => a - b)).toEqual([...pitches(score)].sort((a, b) => a - b));
    expect(sounding(round).filter((note) => note.dead)).toHaveLength(15);
    expect(sounding(round).some((note) => note.harmonicKind === 'natural' && note.harmonic === 7)).toBe(true);
    expect(sounding(round).filter((note) => note.harmonicKind === 'natural' && note.harmonic === 12)).toHaveLength(7);
    expect(sounding(round).filter((note) => note.harmonicKind === 'tapped').map((note) => `${note.tapFret}<${note.harmonic}>`)).toEqual([
      '7<19>',
      '7<19>',
      '8<20>',
    ]);
    expect(sounding(round).some((note) => note.techniques.includes('/'))).toBe(true);
    expect(sounding(round).some((note) => note.techniques.includes('\\'))).toBe(true);
    expect(sounding(round).some((note) => note.techniques.includes('h'))).toBe(true);
    expect(sounding(round).some((note) => note.techniques.includes('p'))).toBe(true);
  });

  it('parses the cohesive ASCII fixture, including the measure 8 dead note under <7>', () => {
    const score = parseAsciiTab(originalRiffAscii, STANDARD);
    expect(score.title).toBe('Glass Harmonics');
    expect(score.measures).toHaveLength(8);
    expect(sounding(score).filter((note) => note.dead)).toHaveLength(15);
    expect(score.measures[7].notes.some((note) => note.dead && note.string === 0)).toBe(true);
    expect(sounding(score).filter((note) => note.harmonicKind === 'tapped').map((note) => `${note.tapFret}<${note.harmonic}>`)).toEqual([
      '7<19>',
      '7<19>',
      '8<20>',
    ]);
    expect(sounding(score).some((note) => note.harmonicKind === 'natural' && note.harmonic === 12)).toBe(true);
    expect(sounding(score).some((note) => note.harmonicKind === 'natural' && note.harmonic === 7)).toBe(true);
  });

  it('draws T.H. in tab view and keeps adjacent tapped-harmonic labels apart', async () => {
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const tabHtml = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'tab' }),
    );
    const bothHtml = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'both' }),
    );
    expect(tabHtml).toContain('T.H.');
    expect(bothHtml).toContain('data-testid="tapped-harmonic-label"');
    expect(tabHtml).toContain('data-testid="tab-rhythm-stem"');
    expect(tabHtml).toContain('data-testid="tab-dead"');
    expect(bothHtml).toContain('data-testid="tab-slide"');

    for (const mode of ['both', 'tab'] as const) {
      const layout = layoutScore(score, 920, 6, mode);
      expect(layout.systems.flatMap((system) => system.measures)).toHaveLength(8);
      for (const system of layout.systems) {
        for (const measure of system.measures) {
          for (let i = 1; i < measure.events.length; i++) {
            const prev = measure.events[i - 1];
            const next = measure.events[i];
            const prevWidth = Math.max(0, ...prev.notes.map((note) => tabFretWidth(note.note)));
            const nextWidth = Math.max(0, ...next.notes.map((note) => tabFretWidth(note.note)));
            if (prevWidth < 24 && nextWidth < 24) continue;
            expect(next.x - prev.x, `${mode} m${measure.measure.number}`).toBeGreaterThanOrEqual(
              (prevWidth + nextWidth) / 2 - 0.5,
            );
          }
        }
      }
    }
  });
});

describe('T.H. markers over explicit tapped harmonics', () => {
  it('does not retarget a later natural <7> when T.H. sits over 5<17>', () => {
    const tab = [
      '     T.H.',
      'e|--5<17>--<7>--|',
      'B|-------------|',
      'G|-------------|',
      'D|-------------|',
      'A|-------------|',
      'E|-------------|',
    ].join('\n');
    const notes = parseAsciiTab(tab, STANDARD).measures[0].notes.filter((note) => note.harmonic != null);
    expect(notes.map((note) => [note.harmonic, note.harmonicKind, note.tapFret])).toEqual([
      [17, 'tapped', 5],
      [7, 'natural', null],
    ]);
  });
});
