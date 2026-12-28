import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ScoreView from '../components/ScoreView';
import { TUNINGS } from '../utils/notes';
import { BEAM_STUB, STEM_STROKE, beamStrokes } from './beams';
import { importScore } from './importScore';
import {
  HP_LABEL_ASCENT,
  HP_LABEL_DESCENT,
  HP_LABEL_LINE_PAD,
  NOTEHEAD_RX,
  RHYTHM_DOT_GAP,
  RHYTHM_DOT_R,
  SECOND_OFFSET,
  STAFF_SPACE,
  TAB_HAMMER_ABOVE,
  noteheadHalfHeight,
  beamBeatTicks,
  beamGroupIndex,
  beamGroups,
  secondSeparation,
  chordRhythmDotX,
  chordRhythmDotYs,
  layoutScore,
  rhythmDotY,
  notationHammerSlur,
  measureNumberY,
  noteY,
  staffY,
  tabY,
  tabBeamGroups,
} from './layout';
import { parseMusicXml } from './musicxml';
import originalRiffXml from './fixtures/original-riff.musicxml?raw';
import sorXml from './fixtures/sor-op60-no1.musicxml?raw';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;
const HALF_STEM = STEM_STROKE / 2;

function mixedXml(body: string, extras = ''): string {
  return `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes>
      <divisions>4</divisions>
      <key><fifths>-1</fifths></key>
      <time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>G</sign><line>2</line></clef>
    </attributes>
    ${body}
    ${extras}
  </measure></part>
</score-partwise>`;
}

function note(step: string, octave: number, duration: number, type: string, fret: number, extra = ''): string {
  return `<note>
    <pitch><step>${step}</step><octave>${octave}</octave></pitch>
    <duration>${duration}</duration>
    <type>${type}</type>
    ${extra}
    <notations><technical><string>1</string><fret>${fret}</fret></technical></notations>
  </note>`;
}

function attr(html: string, testId: string): { x1: number; x2: number; stub: boolean; level: number }[] {
  const re = new RegExp(`<line[^>]*data-testid="${testId}"[^>]*>`, 'g');
  return [...html.matchAll(re)].map((match) => {
    const tag = match[0];
    const num = (name: string) => Number(new RegExp(`${name}="([^"]+)"`).exec(tag)?.[1]);
    return {
      x1: num('x1'),
      x2: num('x2'),
      stub: /data-stub="true"/.test(tag),
      level: Number(/data-beam-level="([^"]+)"/.exec(tag)?.[1] ?? 0),
    };
  });
}

describe('secondary and tertiary beams', () => {
  it('connects 16th beams only between consecutive 16ths and stubs a lone 16th inward', () => {
    const mixed = beamStrokes([
      { x: 10, level: 2 },
      { x: 30, level: 2 },
      { x: 50, level: 1 },
    ]);
    const secondary = mixed.filter((stroke) => stroke.level === 1);
    expect(secondary).toHaveLength(1);
    expect(secondary[0].stub).toBe(false);
    expect(secondary[0].x1).toBeCloseTo(10 - HALF_STEM);
    expect(secondary[0].x2).toBeCloseTo(30 + HALF_STEM);
    expect(secondary[0].x2).toBeLessThan(50 - 4);

    const dotted = beamStrokes([
      { x: 10, level: 1 },
      { x: 40, level: 2 },
    ]);
    const stub = dotted.find((stroke) => stroke.level === 1);
    expect(stub?.stub).toBe(true);
    expect(stub!.x2 - stub!.x1).toBeGreaterThanOrEqual(8);
    expect(stub!.x2 - stub!.x1).toBeLessThanOrEqual(10 + HALF_STEM);
    expect(stub!.x1).toBeCloseTo(40 - BEAM_STUB);
    expect(stub!.x2).toBeCloseTo(40 + HALF_STEM);

    const thirtySecond = beamStrokes([
      { x: 10, level: 3 },
      { x: 28, level: 3 },
      { x: 46, level: 1 },
    ]);
    const tertiary = thirtySecond.filter((stroke) => stroke.level === 2);
    expect(tertiary).toHaveLength(1);
    expect(tertiary[0].stub).toBe(false);
    expect(tertiary[0].x2).toBeLessThan(46 - 4);
    const loneThirtySecond = beamStrokes([
      { x: 10, level: 1 },
      { x: 36, level: 3 },
    ]);
    const tertiaryStub = loneThirtySecond.find((stroke) => stroke.level === 2);
    expect(tertiaryStub?.stub).toBe(true);
    expect(tertiaryStub!.x2 - tertiaryStub!.x1).toBeGreaterThanOrEqual(8);
    expect(tertiaryStub!.x1).toBeCloseTo(36 - BEAM_STUB);

    const split = beamStrokes([
      { x: 10, level: 2 },
      { x: 30, level: 1 },
      { x: 50, level: 2 },
    ]);
    const hooks = split.filter((stroke) => stroke.level === 1);
    expect(hooks).toHaveLength(2);
    expect(hooks.every((stroke) => stroke.stub)).toBe(true);
    expect(hooks[0].x1).toBeCloseTo(10 - HALF_STEM);
    expect(hooks[0].x2).toBeCloseTo(10 + BEAM_STUB);
    expect(hooks[1].x1).toBeCloseTo(50 - BEAM_STUB);
    expect(hooks[1].x2).toBeCloseTo(50 + HALF_STEM);
    expect(hooks[0].x2).toBeLessThan(30);
    expect(hooks[1].x1).toBeGreaterThan(30);
  });

  it('caps every primary beam on the outer stem edges', () => {
    const strokes = beamStrokes([
      { x: 12, level: 1 },
      { x: 36, level: 1 },
    ]);
    expect(strokes[0].x1).toBeCloseTo(12 - HALF_STEM);
    expect(strokes[0].x2).toBeCloseTo(36 + HALF_STEM);
  });

  it('draws the same sub-beams in notation and tab rhythm for mixed MusicXML', async () => {
    const xml = mixedXml(
      [
        note('E', 4, 1, '16th', 0),
        note('F', 4, 1, '16th', 1),
        note('G', 4, 2, 'eighth', 3),
        note('A', 4, 2, 'eighth', 5),
        note('B', 4, 1, '16th', 7),
        note('C', 5, 1, '16th', 8),
        note('D', 5, 3, 'eighth', 10, '<dot/>'),
        note('E', 5, 1, '16th', 12),
        note('F', 5, 1, '16th', 13),
        note('G', 5, 2, 'eighth', 15),
        note('A', 5, 1, '16th', 17),
      ].join('\n'),
    );
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'mixed.musicxml' });
    const layout = layoutScore(score, 920, 6, 'both');
    const groups = layout.systems.flatMap((system) =>
      system.measures.flatMap((measure) => beamGroups(measure.events, score.divisions)),
    );
    expect(groups.length).toBeGreaterThan(0);

    const notation = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'notation' }),
    );
    const tab = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'tab' }));
    const notationBeams = attr(notation, 'notation-beam');
    const tabBeams = attr(tab, 'tab-rhythm-beam');
    expect(notationBeams.some((beam) => beam.level === 1 && !beam.stub)).toBe(true);
    expect(tabBeams.some((beam) => beam.level === 1 && !beam.stub)).toBe(true);
    expect(notationBeams.some((beam) => beam.stub && beam.x2 - beam.x1 <= 10 + HALF_STEM)).toBe(true);
    expect(tabBeams.some((beam) => beam.stub && beam.x2 - beam.x1 <= 10 + HALF_STEM)).toBe(true);

    const tabGroups = layoutScore(score, 920, 6, 'tab').systems.flatMap((system) =>
      system.measures.flatMap((measure) => tabBeamGroups(measure.events, score.divisions)),
    );
    expect(tabGroups.length).toBeGreaterThan(0);

    for (const beam of notationBeams.filter((item) => item.level === 0)) {
      expect(beam.x2).toBeGreaterThan(beam.x1);
    }
  });
});

describe('hammer-on and pull-off clearance', () => {
  it('places stem-up H/P slurs below the noteheads in Both and Notation views', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>A</step><octave>5</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="start">H</hammer-on><string>1</string><fret>5</fret></technical></notations>
      </note>
      <note>
        <pitch><step>B</step><octave>5</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="stop"/><string>1</string><fret>7</fret></technical></notations>
      </note>
      <note>
        <pitch><step>C</step><octave>6</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><pull-off type="start">P</pull-off><string>1</string><fret>8</fret></technical></notations>
      </note>
      <note>
        <pitch><step>B</step><octave>5</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><pull-off type="stop"/><string>1</string><fret>7</fret></technical></notations>
      </note>
      <note><rest/><duration>12</duration><type>half</type><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'hp.musicxml' });
    const layout = layoutScore(score, 720, 6, 'notation');
    const staffTop = staffY(layout.systems[0].y, layout.systems[0].staffOffset);
    const notes = layout.systems[0].measures[0].events.flatMap((event) => event.notes);
    expect(notes[0].stemUp).toBe(true);
    const slur = notationHammerSlur(notes[0], notes[1], staffTop);
    expect(slur.below).toBe(true);
    expect(slur.y1).toBeGreaterThan(noteY(staffTop, notes[0].staffPos));
    expect(slur.labelY).toBeGreaterThan(slur.midY);
    const lineYs = [0, 1, 2, 3, 4].map((line) => staffTop + line * 9);
    for (const laid of notes) {
      if (Math.abs(slur.midX - laid.x) > 11) continue;
      if (laid.staffPos >= 10) {
        for (let pos = 10; pos <= laid.staffPos; pos += 2) lineYs.push(noteY(staffTop, pos));
      }
    }
    for (const staffLine of lineYs) {
      const overlaps =
        slur.labelY + HP_LABEL_DESCENT >= staffLine - HP_LABEL_LINE_PAD &&
        slur.labelY - HP_LABEL_ASCENT <= staffLine + HP_LABEL_LINE_PAD;
      expect(overlaps).toBe(false);
      const arcTop = Math.min(slur.y1, slur.y2, slur.midY);
      const arcBot = Math.max(slur.y1, slur.y2, slur.midY);
      expect(arcBot < staffLine - 2 || arcTop > staffLine + 2).toBe(true);
    }
    expect(slur.labelY - slur.midY).toBeLessThan(16);

    for (const mode of ['both', 'notation', 'tab'] as const) {
      const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode }));
      expect(html).toContain('data-testid="technique-h"');
      expect(html).toContain('data-testid="technique-p"');
      expect(html).toContain('>H<');
      expect(html).toContain('>P<');
    }
  });
});

describe('vector clef, rests, and accidentals', () => {
  it('draws SVG paths instead of Unicode music glyphs', async () => {
    const xml = mixedXml(
      [
        `<note><rest/><duration>4</duration><type>quarter</type></note>`,
        `<note><rest/><duration>2</duration><type>eighth</type></note>`,
        `<note><rest/><duration>1</duration><type>16th</type></note>`,
        `<note>
          <pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch>
          <duration>4</duration><type>quarter</type><accidental>flat</accidental>
          <notations><technical><string>1</string><fret>0</fret></technical></notations>
        </note>`,
        `<note>
          <pitch><step>F</step><octave>4</octave></pitch>
          <duration>4</duration><type>quarter</type><accidental>natural</accidental>
          <notations><technical><string>2</string><fret>1</fret></technical></notations>
        </note>`,
      ].join('\n'),
    );
    const parsed = parseMusicXml(xml);
    expect(parsed.keyFifths).toBe(-1);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'glyphs.musicxml' });
    for (const mode of ['both', 'notation'] as const) {
      const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 800, mode }));
      expect(html).toContain('data-testid="treble-clef"');
      expect(html).toContain('score-clef-path');
      expect(html).toContain('<path');
      expect(html).not.toContain('𝄞');
      expect(html).not.toContain('𝄽');
      expect(html).not.toContain('𝄾');
      expect(html).not.toContain('♯');
      expect(html).not.toContain('♭');
      expect(html).not.toContain('♮');
      expect(html).toContain('data-testid="accidental-flat"');
      expect(html).toContain('data-testid="rest-quarter"');
      expect(html).toContain('data-testid="rest-eighth"');
      expect(html).toContain('data-testid="rest-16th"');
    }
    const tab = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 800, mode: 'tab' }));
    expect(tab).toContain('data-testid="rest-quarter"');
    expect(tab).not.toContain('𝄞');
  });

  it('keeps a chord hammer-on slur below every notehead in the chord', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="start">H</hammer-on><string>1</string><fret>5</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><string>6</string><fret>0</fret></technical></notations>
      </note>
      <note>
        <pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="stop"/><string>1</string><fret>6</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>F</step><octave>3</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><string>6</string><fret>1</fret></technical></notations>
      </note>
      <note><rest/><duration>14</duration><type>half</type><dot/><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'hp-chord.musicxml' });
    const layout = layoutScore(score, 720, 6, 'both');
    const staffTop = staffY(layout.systems[0].y, layout.systems[0].staffOffset);
    const events = layout.systems[0].measures[0].events.filter((event) => event.notes.length);
    const start = events[0].notes.find((laid) => laid.note.techniques.includes('h'))!;
    const end = events[1].notes.find((laid) => laid.note.string === start.note.string)!;
    const slur = notationHammerSlur(start, end, staffTop, events[0].notes, events[1].notes);
    const lowest = Math.max(...events[0].notes.map((laid) => noteY(staffTop, laid.staffPos)));
    expect(slur.below).toBe(true);
    expect(slur.y1).toBeGreaterThan(lowest + 4);
    expect(slur.y2).toBeGreaterThan(lowest + 4);
    expect(slur.labelY).toBeGreaterThan(lowest + 8);
    const lineYs = [0, 1, 2, 3, 4].map((line) => staffTop + line * 9);
    for (const laid of [...events[0].notes, ...events[1].notes]) {
      if (Math.abs(slur.midX - laid.x) > 11) continue;
      if (laid.staffPos <= -2) {
        for (let pos = -2; pos >= laid.staffPos; pos -= 2) lineYs.push(noteY(staffTop, pos));
      }
    }
    for (const staffLine of lineYs) {
      const overlaps =
        slur.labelY + HP_LABEL_DESCENT >= staffLine - HP_LABEL_LINE_PAD &&
        slur.labelY - HP_LABEL_ASCENT <= staffLine + HP_LABEL_LINE_PAD;
      expect(overlaps).toBe(false);
      const arcTop = Math.min(slur.y1, slur.y2, slur.midY);
      const arcBot = Math.max(slur.y1, slur.y2, slur.midY);
      expect(arcBot < staffLine - 2 || arcTop > staffLine + 2).toBe(true);
    }
  });

  it('keeps Both-view notation H/P labels clear of the tab hammer marks', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="start">H</hammer-on><string>1</string><fret>5</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><string>6</string><fret>0</fret></technical></notations>
      </note>
      <note>
        <pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><hammer-on type="stop"/><string>1</string><fret>6</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>F</step><octave>3</octave></pitch><duration>1</duration><type>16th</type>
        <notations><technical><string>6</string><fret>1</fret></technical></notations>
      </note>
      <note><rest/><duration>14</duration><type>half</type><dot/><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'hp-both.musicxml' });
    const layout = layoutScore(score, 720, 6, 'both');
    const system = layout.systems[0];
    const staffTop = staffY(system.y, system.staffOffset);
    const tabTop = tabY(system.y, 'both', system.staffOffset, system.tabOffset);
    const events = system.measures[0].events.filter((event) => event.notes.length);
    const start = events[0].notes.find((laid) => laid.note.techniques.includes('h'))!;
    const end = events[1].notes.find((laid) => laid.note.string === start.note.string)!;
    const slur = notationHammerSlur(start, end, staffTop, events[0].notes, events[1].notes);
    expect(tabTop - (slur.labelY + HP_LABEL_DESCENT)).toBeGreaterThanOrEqual(TAB_HAMMER_ABOVE - 0.01);
    const staffBottom = staffTop + 36;
    for (const line of [0, 1, 2, 3, 4].map((index) => staffTop + index * 9)) {
      const overlaps =
        slur.labelY + HP_LABEL_DESCENT >= line - HP_LABEL_LINE_PAD &&
        slur.labelY - HP_LABEL_ASCENT <= line + HP_LABEL_LINE_PAD;
      expect(overlaps).toBe(false);
    }
    expect(slur.labelY).toBeGreaterThan(staffBottom);
  });
});

describe('augmentation dots', () => {
  it('parks line-note dots in the space above and keeps space-note dots in place', () => {
    const staffTop = 40;
    expect(rhythmDotY(staffTop, 0)).toBeCloseTo(noteY(staffTop, 0) - STAFF_SPACE / 2);
    expect(rhythmDotY(staffTop, 1)).toBeCloseTo(noteY(staffTop, 1));
    expect(rhythmDotY(staffTop, -2)).toBeCloseTo(noteY(staffTop, -2) - STAFF_SPACE / 2);
  });

  it('separates second-chord dots that would otherwise share a space', () => {
    const staffTop = 40;
    const ys = chordRhythmDotYs(staffTop, [{ staffPos: 0 }, { staffPos: 1 }]);
    expect(ys[1]).toBeCloseTo(noteY(staffTop, 1));
    expect(ys[0]).toBeCloseTo(noteY(staffTop, 0) + STAFF_SPACE / 2);
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThan(RHYTHM_DOT_R * 2);
  });

  it('draws MIDI-style dotted chord dots in spaces, clear of the noteheads', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>E</step><octave>4</octave></pitch><duration>3</duration><type>eighth</type><dot/>
        <notations><technical><string>6</string><fret>0</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>4</octave></pitch><duration>3</duration><type>eighth</type><dot/>
        <notations><technical><string>4</string><fret>5</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>B</step><octave>4</octave></pitch><duration>3</duration><type>eighth</type><dot/>
        <notations><technical><string>2</string><fret>0</fret></technical></notations>
      </note>
      <note><rest/><duration>1</duration><type>16th</type></note>
      <note><rest/><duration>12</duration><type>half</type><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'dotted-chord.musicxml' });
    const layout = layoutScore(score, 720, 6, 'notation');
    const staffTop = staffY(layout.systems[0].y, layout.systems[0].staffOffset);
    const chord = layout.systems[0].measures[0].events.find((event) => event.notes.length === 3)!;
    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'notation' }),
    );
    const dots = [...html.matchAll(/<circle class="score-dot"[^>]*data-testid="notation-dot"[^>]*>/g)].map((match) => {
      const tag = match[0];
      const num = (name: string) => Number(new RegExp(`${name}="([^"]+)"`).exec(tag)?.[1]);
      return { cx: num('cx'), cy: num('cy') };
    });
    expect(dots).toHaveLength(3);
    const column = chordRhythmDotX(chord.notes);
    for (const laid of chord.notes) {
      const y = noteY(staffTop, laid.staffPos);
      const expected = rhythmDotY(staffTop, laid.staffPos);
      const dot = dots.find((item) => Math.abs(item.cy - expected) < 0.2);
      expect(dot).toBeTruthy();
      expect(dot!.cx).toBeCloseTo(column);
      expect(dot!.cx).toBeGreaterThan(laid.noteheadX + NOTEHEAD_RX + 1);
      const lineYs = [0, 1, 2, 3, 4].map((line) => staffTop + line * STAFF_SPACE);
      if (laid.staffPos <= -2) {
        for (let pos = -2; pos >= laid.staffPos; pos -= 2) lineYs.push(noteY(staffTop, pos));
      }
      for (const line of lineYs) {
        expect(Math.abs(dot!.cy - line)).toBeGreaterThan(RHYTHM_DOT_R + 0.4);
      }
      expect(Math.abs(dot!.cy - y) < 0.2 || laid.staffPos % 2 === 0).toBe(true);
    }
    expect(column).toBeCloseTo(Math.max(...chord.notes.map((note) => note.noteheadX)) + RHYTHM_DOT_GAP);
  });

  it('extends ledger lines under a displaced second', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>B</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type>
        <notations><technical><string>1</string><fret>7</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>C</step><octave>6</octave></pitch><duration>4</duration><type>quarter</type>
        <notations><technical><string>1</string><fret>8</fret></technical></notations>
      </note>
      <note><rest/><duration>12</duration><type>half</type><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'ledger-second.musicxml' });
    const layout = layoutScore(score, 720, 6, 'notation');
    const chord = layout.systems[0].measures[0].events.find((event) => event.notes.length === 2)!;
    const displaced = chord.notes.find((note) => Math.abs(note.noteheadX - note.x) > 1)!;
    expect(displaced).toBeTruthy();
    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'notation' }),
    );
    const ledgers = [...html.matchAll(/<line class="score-ledger" x1="([^"]+)" x2="([^"]+)"/g)].map((match) => ({
      x1: Number(match[1]),
      x2: Number(match[2]),
    }));
    expect(ledgers.length).toBeGreaterThan(0);
    const covering = ledgers.filter(
      (line) => line.x1 <= displaced.noteheadX - NOTEHEAD_RX && line.x2 >= displaced.noteheadX + NOTEHEAD_RX,
    );
    expect(covering.length).toBeGreaterThan(0);
  });
});

describe('chord thirds', () => {
  it('leaves a visible gap between noteheads a third apart', () => {
    for (const kind of ['regular', 'harmonic', 'dead'] as const) {
      const gap = STAFF_SPACE - 2 * noteheadHalfHeight(kind);
      expect(gap).toBeGreaterThan(1);
    }
  });
});

describe('chord seconds', () => {
  it('displaces stacked seconds off the stem and leaves tab columns aligned', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><type>quarter</type>
        <notations><technical><string>2</string><fret>0</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type>
        <notations><technical><string>1</string><fret>1</fret></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>quarter</type>
        <notations><technical><string>3</string><fret>2</fret></technical></notations>
      </note>
      <note><rest/><duration>12</duration><type>half</type><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'seconds.musicxml' });
    const layout = layoutScore(score, 720, 6, 'both');
    const chord = layout.systems[0].measures[0].events.find((event) => event.notes.length === 3)!;
    const ordered = [...chord.notes].sort((a, b) => a.staffPos - b.staffPos);
    expect(ordered[1].staffPos - ordered[0].staffPos).toBeGreaterThan(1);
    expect(ordered[2].staffPos - ordered[1].staffPos).toBe(1);
    expect(ordered.every((note) => note.x === chord.x)).toBe(true);
    const stemUp = ordered[0].stemUp;
    if (stemUp) {
      expect(ordered[2].noteheadX).toBeCloseTo(ordered[2].x + SECOND_OFFSET);
      expect(ordered[1].noteheadX).toBeCloseTo(ordered[1].x);
    } else {
      expect(ordered[1].noteheadX).toBeCloseTo(ordered[1].x - SECOND_OFFSET);
      expect(ordered[2].noteheadX).toBeCloseTo(ordered[2].x);
    }
    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 720, mode: 'notation' }));
    const heads = [...html.matchAll(/data-notehead-x="([^"]+)"/g)].map((match) => Number(match[1]));
    expect(new Set(heads.map((x) => x.toFixed(2))).size).toBeGreaterThan(1);
    expect(SECOND_OFFSET).toBeGreaterThan(11.2);
  });

  it('separates harmonic seconds by the diamond width', async () => {
    const xml = mixedXml(`
      <note>
        <pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type>
        <notehead>diamond</notehead>
        <notations><technical><string>1</string><fret>12</fret><harmonic><natural/></harmonic></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type>
        <notehead>diamond</notehead>
        <notations><technical><string>1</string><fret>13</fret><harmonic><natural/></harmonic></technical></notations>
      </note>
      <note><rest/><duration>12</duration><type>half</type><dot/></note>
    `);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'harmonic-seconds.musicxml' });
    const layout = layoutScore(score, 720, 6, 'notation');
    const chord = layout.systems[0].measures[0].events.find((event) => event.notes.length === 2)!;
    const ordered = [...chord.notes].sort((a, b) => a.staffPos - b.staffPos);
    expect(ordered[1].staffPos - ordered[0].staffPos).toBe(1);
    const shift = Math.abs(ordered[1].noteheadX - ordered[0].noteheadX);
    expect(shift).toBeCloseTo(secondSeparation(true, true));
    expect(shift).toBeGreaterThan(13);
  });
});

describe('measure numbers', () => {
  it('raises measure numbers above opening notes that reach the number band', async () => {
    const riff = await importScore(originalRiffXml, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const sor = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });

    const check = (score: typeof riff, number: number) => {
      const layout = layoutScore(score, 920, 6, 'both');
      const system = layout.systems.find((item) => item.measures.some((measure) => measure.measure.number === number))!;
      const measure = system.measures.find((item) => item.measure.number === number)!;
      const staffTop = staffY(system.y, system.staffOffset);
      const tabTop = tabY(system.y, 'both', system.staffOffset, system.tabOffset);
      const baseline = measureNumberY(
        measure,
        staffTop,
        tabTop,
        'both',
        6,
        beamBeatTicks(score.divisions, measure.measure.beats, measure.measure.beatType),
        (onset) => beamGroupIndex(onset, score.divisions, measure.measure.beats, measure.measure.beatType),
      );
      const opening = measure.events.find((event) => event.notes.length)!;
      const zoneRight = measure.x + 28;
      const nearby = opening.notes.filter((note) => note.noteheadX - NOTEHEAD_RX <= zoneRight);
      expect(nearby.length).toBeGreaterThan(0);
      const inkTop = Math.min(...nearby.map((note) => noteY(staffTop, note.staffPos) - noteheadHalfHeight('regular')));
      expect(baseline + 2.2).toBeLessThanOrEqual(inkTop - 3.4);
      expect(baseline).toBeLessThan(staffTop - 10);
      const html = renderToStaticMarkup(
        createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'both' }),
      );
      expect(html).toContain(`data-testid="measure-number-${number}"`);
      const drawn = new RegExp(`data-testid="measure-number-${number}"[^>]*y="([^"]+)"`).exec(html);
      expect(Number(drawn?.[1])).toBeCloseTo(baseline, 1);
    };

    check(riff, 6);
    check(sor, 8);
  });
});

describe('compound and irregular beam grouping', () => {
  it('beams 7/8 eighths in 2+2+3 and keeps the same groups on tab rhythm', async () => {
    const eighth = (step: string, octave: number, fret: number) => `<note>
      <pitch><step>${step}</step><octave>${octave}</octave></pitch>
      <duration>2</duration><type>eighth</type>
      <notations><technical><string>1</string><fret>${fret}</fret></technical></notations>
    </note>`;
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes>
      <divisions>4</divisions>
      <key><fifths>0</fifths></key>
      <time><beats>7</beats><beat-type>8</beat-type></time>
      <clef><sign>G</sign><line>2</line></clef>
    </attributes>
    ${eighth('E', 4, 0)}
    ${eighth('F', 4, 1)}
    ${eighth('G', 4, 3)}
    ${eighth('A', 4, 5)}
    ${eighth('B', 4, 7)}
    ${eighth('C', 5, 8)}
    ${eighth('D', 5, 10)}
  </measure></part>
</score-partwise>`;
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'seven-eight.musicxml' });
    expect(score.measures[0].beats).toBe(7);
    expect(score.measures[0].beatType).toBe(8);
    const layout = layoutScore(score, 920, 6, 'both');
    const measure = layout.systems[0].measures[0];
    const groupOf = (onset: number) => beamGroupIndex(onset, score.divisions, 7, 8);
    const groups = beamGroups(measure.events, score.divisions, groupOf);
    expect(groups.map((group) => group.length)).toEqual([2, 2, 3]);
    const tabGroups = tabBeamGroups(measure.events, score.divisions, groupOf);
    expect(tabGroups.map((group) => group.length)).toEqual([2, 2, 3]);

    const notation = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 920, mode: 'notation' }));
    const beams = [...notation.matchAll(/data-testid="notation-beam"[^>]*data-beam-level="0"/g)];
    expect(beams.length).toBe(3);
  });
});
