import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ScoreView from '../components/ScoreView';
import { TUNINGS } from '../utils/notes';
import { parseAsciiTab } from './asciiTab';
import { exportAsciiTab } from './exportAscii';
import { exportMusicXml } from './exportMusicxml';
import { importScore } from './importScore';
import { layoutScore, staffY } from './layout';
import { parseMusicXml } from './musicxml';
import type { Score } from './types';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;

function six(high: string, extras: string[] = []): string {
  return [...extras, `e|${high}|`, 'B|------|', 'G|------|', 'D|------|', 'A|------|', 'E|------|'].join('\n');
}

function notesOf(score: Score) {
  return score.measures.flatMap((measure) => measure.notes.filter((note) => !note.rest));
}

function svgYs(html: string): number[] {
  return [...html.matchAll(/\s(?:y|y1|y2|cy)="(-?[\d.]+)"/g)].map((match) => Number(match[1]));
}

describe('v6 slides', () => {
  it('parses / and \\ slides and draws diagonal connectors in tab and notation', async () => {
    const tab = six('--5/7--9\\7--');
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'slides.txt' });
    const notes = notesOf(score);
    expect(notes[0].techniques).toContain('/');
    expect(notes[2].techniques).toContain('\\');
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'both' }));
    expect(html).toContain('data-testid="tab-slide"');
    expect(html).toContain('data-testid="notation-slide"');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('<slide');
    const round = parseMusicXml(xml);
    expect(notesOf(round).some((note) => note.techniques.includes('/') || note.techniques.includes('\\'))).toBe(true);
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toMatch(/5\//);
    expect(ascii).toMatch(/9\\/);
    expect(notesOf(parseAsciiTab(ascii, STANDARD)).some((note) => note.techniques.includes('/'))).toBe(true);
  });
});

describe('v6 bends and releases', () => {
  it('reads bend targets, default full bends, and releases', () => {
    const score = parseAsciiTab(six('--7b9--7b8--7b--7b9r7--'), STANDARD);
    const notes = notesOf(score);
    expect(notes.map((note) => [note.fret, note.bendSemitones, note.bendRelease])).toEqual([
      [7, 2, false],
      [7, 1, false],
      [7, 2, false],
      [7, 2, true],
    ]);
  });

  it('draws bend arrows with interval labels and round-trips MusicXML bend-alter', async () => {
    const score = await importScore(six('--7b9r7--7b8--'), { tuning: STANDARD, fileName: 'bends.txt' });
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'both' }));
    expect(html).toContain('data-testid="bend-mark"');
    expect(html).toContain('data-testid="bend-release"');
    expect(html).toContain('full');
    expect(html).toContain('½');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('<bend-alter>2</bend-alter>');
    expect(xml).toContain('<release/>');
    expect(xml).toContain('<bend-alter>1</bend-alter>');
    const round = parseMusicXml(xml);
    const bent = notesOf(round).filter((note) => note.bendSemitones != null);
    expect(bent[0].bendSemitones).toBe(2);
    expect(bent[0].bendRelease).toBe(true);
    expect(bent[1].bendSemitones).toBe(1);
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toContain('7b9r7');
    expect(ascii).toContain('7b8');
  });
});

describe('v6 vibrato', () => {
  it('parses ~, draws a wavy line, and round-trips MusicXML wavy-line', async () => {
    const score = await importScore(six('--12~--'), { tuning: STANDARD, fileName: 'vib.txt' });
    expect(notesOf(score)[0].techniques).toContain('~');
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'notation' }));
    expect(html).toContain('data-testid="vibrato-mark"');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('<wavy-line');
    expect(notesOf(parseMusicXml(xml))[0].techniques).toContain('~');
    expect(exportAsciiTab(score, STANDARD)).toContain('12~');
  });
});

describe('v6 tapping', () => {
  it('parses t, draws a T marker, and round-trips MusicXML tap', async () => {
    const score = await importScore(six('--5t--'), { tuning: STANDARD, fileName: 'tap.txt' });
    expect(notesOf(score)[0].techniques).toContain('t');
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'both' }));
    expect(html).toContain('data-testid="mark-t"');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('<tap/>');
    expect(notesOf(parseMusicXml(xml))[0].techniques).toContain('t');
    expect(exportAsciiTab(score, STANDARD)).toContain('5t');
  });
});

describe('v6 palm mute and let ring', () => {
  it('scopes P.M. and let ring to the columns under the span', () => {
    const tab = [
      'P.M. -----------',
      'let ring -----------',
      'e|--5--5--7--|',
      'B|-----------|',
      'G|-----------|',
      'D|-----------|',
      'A|-----------|',
      'E|-----------|',
    ].join('\n');
    const score = parseAsciiTab(tab, STANDARD);
    const notes = notesOf(score);
    expect(notes.every((note) => note.palmMute)).toBe(true);
    expect(notes.every((note) => note.letRing)).toBe(true);
  });

  it('does not paint a later column when P.M. sits over the first note only', () => {
    const tab = ['P.M.', 'e|--5-----7--|', 'B|-----------|', 'G|-----------|', 'D|-----------|', 'A|-----------|', 'E|-----------|'].join(
      '\n',
    );
    const notes = notesOf(parseAsciiTab(tab, STANDARD));
    expect(notes[0].palmMute).toBe(true);
    expect(notes[1].palmMute).toBe(false);
  });

  it('draws dashed P.M. and let ring brackets and round-trips MusicXML directions', async () => {
    const tab = ['PM---------', 'let ring---------', 'e|--3--3--|', 'B|--------|', 'G|--------|', 'D|--------|', 'A|--------|', 'E|--------|'].join(
      '\n',
    );
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'pm.txt' });
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'both' }));
    expect(html).toContain('data-testid="palm-mute-mark"');
    expect(html).toContain('data-testid="let-ring-mark"');
    expect(html).toContain('P.M.');
    expect(html).toContain('let ring');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toMatch(/P\.M\.|palm/);
    expect(xml).toMatch(/let ring/);
    const round = parseMusicXml(xml);
    expect(notesOf(round).every((note) => note.palmMute && note.letRing)).toBe(true);
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toMatch(/P\.M\./);
    expect(ascii).toMatch(/let ring/);
    const again = parseAsciiTab(ascii, STANDARD);
    expect(notesOf(again).every((note) => note.palmMute && note.letRing)).toBe(true);
  });
});

describe('v6 ghost notes', () => {
  it('parses (5) as a ghost and leaves 5(17) as a tapped harmonic', async () => {
    const ghost = parseAsciiTab(six('--(5)--'), STANDARD);
    expect(notesOf(ghost)[0].ghost).toBe(true);
    expect(notesOf(ghost)[0].fret).toBe(5);
    expect(notesOf(ghost)[0].harmonicKind).toBeNull();

    const tapped = parseAsciiTab(six('--5(17)--'), STANDARD);
    expect(notesOf(tapped)[0].harmonicKind).toBe('tapped');
    expect(notesOf(tapped)[0].ghost).toBe(false);
    expect(notesOf(tapped)[0].tapFret).toBe(5);

    const score = await importScore(six('--(5)--'), { tuning: STANDARD, fileName: 'ghost.txt' });
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'both' }));
    expect(html).toContain('data-testid="ghost-notehead"');
    expect(html).toContain('data-testid="tab-ghost"');
    expect(html).toContain('(5)');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('parentheses="yes"');
    expect(notesOf(parseMusicXml(xml))[0].ghost).toBe(true);
    expect(exportAsciiTab(score, STANDARD)).toContain('(5)');
  });
});

describe('v6 pinch harmonics', () => {
  it('parses column-scoped P.H. and renders a diamond with a P.H. label', async () => {
    const tab = ['P.H.', 'e|--12--|', 'B|------|', 'G|------|', 'D|------|', 'A|------|', 'E|------|'].join('\n');
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'ph.txt' });
    const note = notesOf(score)[0];
    expect(note.harmonicKind).toBe('pinch');
    expect(note.fret).toBe(12);
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'both' }));
    expect(html).toContain('data-testid="harmonic-notehead"');
    expect(html).toContain('data-testid="mark-ph"');
    expect(html).toContain('P.H.');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('<artificial/>');
    expect(xml).toContain('P.H.');
    expect(notesOf(parseMusicXml(xml))[0].harmonicKind).toBe('pinch');
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toContain('P.H.');
    expect(notesOf(parseAsciiTab(ascii, STANDARD))[0].harmonicKind).toBe('pinch');
  });
});

describe('v6 percussive hits', () => {
  it('parses column-scoped S, Th, and Pop and round-trips them', async () => {
    const tab = [
      '    S     Th    Pop',
      'e|--5-----7-----9--|',
      'B|----------------|',
      'G|----------------|',
      'D|----------------|',
      'A|----------------|',
      'E|----------------|',
    ].join('\n');
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'perc.txt' });
    expect(notesOf(score).map((note) => note.percussive)).toEqual(['S', 'Th', 'Pop']);
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'both' }));
    expect(html).toContain('data-testid="mark-s"');
    expect(html).toContain('data-testid="mark-th"');
    expect(html).toContain('data-testid="mark-pop"');
    const xml = exportMusicXml(score, STANDARD);
    expect(xml).toContain('>S<');
    expect(xml).toContain('>Th<');
    expect(xml).toContain('>Pop<');
    expect(notesOf(parseMusicXml(xml)).map((note) => note.percussive)).toEqual(['S', 'Th', 'Pop']);
    const ascii = exportAsciiTab(score, STANDARD);
    expect(notesOf(parseAsciiTab(ascii, STANDARD)).map((note) => note.percussive)).toEqual(['S', 'Th', 'Pop']);
  });
});

describe('v6 layout headroom', () => {
  it('keeps every new above-staff mark inside the SVG', async () => {
    const tab = [
      'P.M. ----------------------',
      'let ring ------------------',
      '    P.H.        T.H.',
      '    S     Th',
      'e|--7b9--12~--(5)--5t--<12>--8/10--|',
      'B|--------------------------------|',
      'G|--------------------------------|',
      'D|--------------------------------|',
      'A|--------------------------------|',
      'E|--------------------------------|',
    ].join('\n');
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'headroom-v6.txt' });
    for (const mode of ['both', 'notation', 'tab'] as const) {
      const layout = layoutScore(score, 420, 6, mode);
      const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 420, mode }));
      const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(html);
      expect(viewBox).toBeTruthy();
      const height = Number(viewBox![2]);
      const ys = svgYs(html);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.5);
      expect(Math.max(...ys)).toBeLessThanOrEqual(height + 0.5);
      for (const system of layout.systems) {
        expect(system.staffOffset).toBeGreaterThan(22);
        expect(staffY(system.y, system.staffOffset)).toBeGreaterThan(system.y);
      }
    }
  });
});
