import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ScoreView from '../components/ScoreView';
import { TUNINGS } from '../utils/notes';
import {
  buildScorePrintPages,
  encodePdfFromRgbPages,
  paginateSystems,
  pdfFilename,
  PDF_PAGE_HEIGHT,
} from './exportPdf';
import { importScore } from './importScore';
import {
  durationSlotWeight,
  layoutScore,
  naturalSlotWidth,
  spaceOnsets,
  tabBeamGroups,
  tabRhythmTop,
  TAB_RHYTHM_HEIGHT,
  TAB_SPACE,
} from './layout';
import carcassiXml from './fixtures/carcassi-op59-prelude-2.musicxml?raw';
import originalRiff from './fixtures/original-riff.musicxml?raw';
import sorXml from './fixtures/sor-op60-no1.musicxml?raw';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;

describe('smoother horizontal spacing', () => {
  it('gives longer notes more room on a square-root duration curve', () => {
    expect(durationSlotWeight(120, 480)).toBeLessThan(durationSlotWeight(240, 480));
    expect(durationSlotWeight(240, 480)).toBeLessThan(durationSlotWeight(480, 480));
    expect(naturalSlotWidth(120, 480)).toBeGreaterThanOrEqual(20);
    expect(naturalSlotWidth(1920, 480)).toBeLessThanOrEqual(54);
    expect(naturalSlotWidth(480, 480)).toBeGreaterThan(naturalSlotWidth(120, 480));
    expect(naturalSlotWidth(960, 480) - naturalSlotWidth(480, 480)).toBeLessThan(
      naturalSlotWidth(480, 480) - naturalSlotWidth(120, 480) + 8,
    );
  });

  it('spaces mixed durations proportionally and keeps every onset inside the span', () => {
    const xs = spaceOnsets([0, 480, 720, 960], 10, 210, 20, [480, 240, 240, 480], 480);
    expect(xs).toHaveLength(4);
    expect(xs[0]).toBeGreaterThanOrEqual(10);
    expect(xs[3]).toBeLessThanOrEqual(210);
    const quarterGap = xs[1] - xs[0];
    const eighthGap = xs[2] - xs[1];
    expect(quarterGap).toBeGreaterThan(eighthGap);
    expect(eighthGap).toBeGreaterThanOrEqual(12);
  });

  it('justifies dense and sparse Sor bars without overflowing the score', async () => {
    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const layout = layoutScore(score, 920, 6, 'both');
    const inner = layout.systems.slice(0, -1).flatMap((system) => system.measures.map((measure) => measure.width));
    expect(Math.max(...inner) / Math.min(...inner)).toBeLessThan(2.4);
    for (const system of layout.systems) {
      for (const measure of system.measures) {
        expect(measure.x + measure.width).toBeLessThanOrEqual(layout.width + 0.01);
        for (const event of measure.events) {
          expect(event.x).toBeGreaterThanOrEqual(measure.x);
          expect(event.x).toBeLessThanOrEqual(measure.x + measure.width);
          expect(event.x).toBeLessThanOrEqual(layout.width);
        }
      }
    }
  });
});

describe('tab-only rhythm indicators', () => {
  it('draws stems, beams, and dots under the tab staff only in Tab view', async () => {
    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const tabHtml = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'tab' }),
    );
    const bothHtml = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'both' }),
    );
    expect(tabHtml).toContain('data-testid="tab-rhythm"');
    expect(tabHtml).toContain('data-testid="tab-rhythm-stem"');
    expect(tabHtml).toContain('data-testid="tab-rhythm-half"');
    expect(bothHtml).not.toContain('data-testid="tab-rhythm"');
    expect(bothHtml).not.toContain('data-testid="tab-rhythm-stem"');

    const riff = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const riffHtml = renderToStaticMarkup(
      createElement(ScoreView, { score: riff, tuning: STANDARD, width: 920, mode: 'tab' }),
    );
    expect(riffHtml).toContain('data-testid="tab-rhythm-beam"');
    const layout = layoutScore(riff, 920, 6, 'tab');
    const groups = layout.systems.flatMap((system) =>
      system.measures.flatMap((measure) => tabBeamGroups(measure.events, riff.divisions)),
    );
    expect(groups.length).toBeGreaterThan(0);
  });

  it('keeps tab rhythm stems inside the system height', async () => {
    const score = await importScore(carcassiXml, { tuning: STANDARD, fileName: 'prelude-2.musicxml' });
    const layout = layoutScore(score, 800, 6, 'tab');
    expect(layout.systems[0].height).toBeGreaterThan(22 + TAB_SPACE * 5 + 24);
    for (const system of layout.systems) {
      const tabTop = system.y + system.staffOffset;
      const stemBot = tabRhythmTop(tabTop, 6) + 22;
      expect(stemBot + 16).toBeLessThanOrEqual(system.y + system.height + 0.5);
      expect(system.height).toBeGreaterThanOrEqual(TAB_RHYTHM_HEIGHT);
    }
    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 800, mode: 'tab' }),
    );
    const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(html);
    expect(viewBox).toBeTruthy();
    const height = Number(viewBox![2]);
    const ys = [...html.matchAll(/\s(?:y|y1|y2|cy)="(-?[\d.]+)"/g)].map((match) => Number(match[1]));
    expect(Math.max(...ys)).toBeLessThanOrEqual(height + 0.5);
    expect(html).toContain('data-testid="tab-rhythm-stem"');
  });

  it('draws rests under the tab when a bar is silent', async () => {
    const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note><note><rest/><duration>1</duration></note><note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note></measure></part></score-partwise>`;
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'rest.musicxml' });
    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 640, mode: 'tab' }),
    );
    expect(html).toContain('data-testid="tab-rhythm-rest"');
    expect(html).toContain('data-testid="tab-rhythm-stem"');
  });
});

describe('client-side PDF export', () => {
  it('builds a safe download name', () => {
    expect(pdfFilename('Lesson No. 1, Op. 60')).toBe('Lesson No. 1, Op. 60.pdf');
    expect(pdfFilename('a/b:c')).toBe('a b c.pdf');
    expect(pdfFilename('')).toBe('score.pdf');
  });

  it('paginates whole systems and never splits a staff across pages', async () => {
    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const layout = layoutScore(score, 720, 6, 'both');
    const pages = paginateSystems(layout.systems, 900, 980);
    expect(pages.length).toBeGreaterThan(0);
    const seen = pages.flatMap((page) => page.indexes);
    expect(seen).toEqual(layout.systems.map((_, index) => index));
    for (const page of pages) {
      expect(page.indexes.length).toBeGreaterThan(0);
      const first = layout.systems[page.indexes[0]];
      const last = layout.systems[page.indexes[page.indexes.length - 1]];
      expect(page.y).toBe(first.y);
      expect(page.height).toBe(last.y + last.height - first.y);
    }
  });

  it('renders white print pages with the title, tuning header, and current view', async () => {
    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const pages = buildScorePrintPages(score, STANDARD, 'tab');
    expect(pages.length).toBeGreaterThan(0);
    expect(pages[0].svg).toContain('fill="#ffffff"');
    expect(pages[0].svg).toContain(score.title);
    expect(pages[0].svg).toMatch(/Tuning/);
    expect(pages[0].svg).toContain('data-testid="tab-rhythm-stem"');
    expect(pages[0].height).toBe(PDF_PAGE_HEIGHT);
    const both = buildScorePrintPages(score, STANDARD, 'both');
    expect(both[0].svg).not.toContain('data-testid="tab-rhythm-stem"');
    for (const page of pages) {
      const covered = page.systemIndexes;
      expect(covered.length).toBeGreaterThan(0);
    }
  });

  it('encodes a real PDF document from page rasters', async () => {
    const rgb = new Uint8Array(4 * 4 * 3).fill(255);
    const bytes = await encodePdfFromRgbPages([{ width: 4, height: 4, rgb }], 'Lesson');
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Type /Page');
    expect(text).toContain('%%EOF');
    expect(text).toContain('/Title (Lesson)');
  });
});
