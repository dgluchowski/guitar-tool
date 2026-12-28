import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ScoreView from '../components/ScoreView';
import { TUNINGS } from '../utils/notes';
import { parseAsciiTab } from './asciiTab';
import { exportAsciiTab } from './exportAscii';
import { fingerScore } from './fingering';
import { importScore } from './importScore';
import { eventNotationTop, layoutScore, noteY, staffY, staggerAccidentals, tappedHarmonicLabelY } from './layout';
import { parseMidi, writeMidiFile } from './midi';
import { parseMusicXml } from './musicxml';
import type { LaidNote } from './layout';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;
const DROP_D = TUNINGS.find((tuning) => tuning.id === 'drop-d')!.strings;
const DROP_C = TUNINGS.find((tuning) => tuning.id === 'drop-c')!.strings;
const EB = TUNINGS.find((tuning) => tuning.id === 'half-step-down')!.strings;

function pitchesOf(score: { measures: { notes: { pitch: { midi: number } | null }[] }[] }): number[] {
  return score.measures.flatMap((measure) => measure.notes.flatMap((note) => (note.pitch ? [note.pitch.midi] : [])));
}

describe('dead notes and explicit fingerings', () => {
  it('keeps x as a dead note and preserves the surrounding chord fingering', async () => {
    const tab = `e|--0--x--|\nB|--0-----|\nG|--9-----|\nD|--5-----|\nA|--7-----|\nE|--0-----|`;
    const parsed = parseAsciiTab(tab, STANDARD);
    const chord = parsed.measures[0].notes.filter((note) => note.onset === parsed.measures[0].notes[0].onset);
    expect(chord.map((note) => [note.string, note.fret])).toEqual([
      [5, 0],
      [4, 0],
      [3, 9],
      [2, 5],
      [1, 7],
      [0, 0],
    ]);
    const dead = parsed.measures[0].notes.find((note) => note.dead);
    expect(dead?.dead).toBe(true);
    expect(dead?.fret).toBeNull();
    expect(dead?.string).toBe(5);

    const score = await importScore(tab, { tuning: STANDARD, maxFret: 15, fileName: 'dead.txt' });
    const kept = score.measures[0].notes.filter((note) => !note.dead && note.onset === score.measures[0].notes[0].onset);
    expect(kept.map((note) => `${note.string}:${note.fret}`).sort()).toEqual(['0:0', '1:7', '2:5', '3:9', '4:0', '5:0']);
    expect(score.measures[0].notes.some((note) => note.dead && note.string === 5)).toBe(true);

    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 900, mode: 'both' }));
    expect(html).toContain('data-testid="dead-notehead"');
    expect(html).toContain('data-testid="tab-dead"');
    expect(html).toMatch(/>X</);
  });

  it('does not rewrite MusicXML technical fingerings when another note is muted', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration>
      <notehead>x</notehead>
      <notations><technical><string>1</string><fret>0</fret></technical></notations></note>
    <note><pitch><step>E</step><octave>2</octave></pitch><duration>1</duration>
      <notations><technical><string>6</string><fret>0</fret></technical></notations></note>
    <note><chord/><pitch><step>B</step><octave>2</octave></pitch><duration>1</duration>
      <notations><technical><string>5</string><fret>2</fret></technical></notations></note>
    <note><chord/><pitch><step>E</step><octave>3</octave></pitch><duration>1</duration>
      <notations><technical><string>4</string><fret>2</fret></technical></notations></note>
    <note><rest/><duration>1</duration></note>
  </measure></part>
</score-partwise>`;
    const parsed = parseMusicXml(xml);
    expect(parsed.measures[0].notes[0].dead).toBe(true);
    const fingered = fingerScore(parsed, STANDARD, { keepExisting: true, maxFret: 15 });
    const chord = fingered.measures[0].notes.filter((note) => note.onset === 1 && !note.rest);
    expect(chord.map((note) => [note.string, note.fret])).toEqual([
      [0, 0],
      [1, 2],
      [2, 2],
    ]);
  });
});

describe('MusicXML dual-staff merge', () => {
  it('imports paired notation and TAB staves as one voice', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes>
      <divisions>1</divisions>
      <time><beats>4</beats><beat-type>4</beat-type></time>
      <staves>2</staves>
      <clef number="1"><sign>G</sign><line>2</line></clef>
      <clef number="2"><sign>TAB</sign><line>5</line></clef>
      <staff-details number="2">
        <staff-lines>6</staff-lines>
        <staff-tuning line="1"><tuning-step>E</tuning-step><tuning-octave>2</tuning-octave></staff-tuning>
        <staff-tuning line="2"><tuning-step>A</tuning-step><tuning-octave>2</tuning-octave></staff-tuning>
        <staff-tuning line="3"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="4"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="5"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning>
        <staff-tuning line="6"><tuning-step>E</tuning-step><tuning-octave>4</tuning-octave></staff-tuning>
      </staff-details>
    </attributes>
    <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff>
      <tie type="start"/><notations><tied type="start"/></notations></note>
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>
    <note><rest/><duration>2</duration><staff>1</staff></note>
    <backup><duration>4</duration></backup>
    <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>2</staff>
      <notations><technical><string>1</string><fret>0</fret></technical></notations></note>
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>2</staff>
      <notations><technical><string>1</string><fret>3</fret></technical></notations></note>
    <note><rest/><duration>2</duration><staff>2</staff></note>
  </measure></part>
</score-partwise>`;
    const parsed = parseMusicXml(xml);
    const pitched = parsed.measures[0].notes.filter((note) => note.pitch);
    expect(pitched).toHaveLength(2);
    expect(pitched.map((note) => note.pitch?.midi)).toEqual([64, 67]);
    expect(pitched.map((note) => [note.string, note.fret])).toEqual([
      [5, 0],
      [5, 3],
    ]);
    expect(pitched[0].tieStart).toBe(true);
    const layout = layoutScore(fingerScore(parsed, STANDARD, { keepExisting: true }), 800, 6, 'notation');
    const heads = layout.systems[0].measures[0].events.flatMap((event) => event.notes);
    expect(heads).toHaveLength(2);
  });
});

describe('mid-song time signatures', () => {
  it('keeps MusicXML meter changes on the measures where they happen', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>6</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>6</duration></note>
    </measure>
    <measure number="2">
      <attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
    <measure number="3">
      <attributes><time><beats>6</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>6</duration></note>
    </measure>
  </part>
</score-partwise>`;
    const parsed = parseMusicXml(xml);
    expect(parsed.measures.map((measure) => `${measure.beats}/${measure.beatType}`)).toEqual(['6/4', '4/4', '6/4']);
    const layout = layoutScore(fingerScore(parsed, STANDARD, { keepExisting: false }), 1200, 6, 'notation');
    const shown = layout.systems.flatMap((system) => system.measures).filter((measure) => measure.showTime);
    expect(shown.map((measure) => `${measure.measure.beats}/${measure.measure.beatType}`)).toEqual(['6/4', '4/4', '6/4']);
    const html = renderToStaticMarkup(
      createElement(ScoreView, {
        score: fingerScore(parsed, STANDARD, { keepExisting: false }),
        tuning: STANDARD,
        width: 1200,
        mode: 'notation',
      }),
    );
    expect(html.match(/class="score-time"/g)?.length).toBe(3);
  });

  it('splits MIDI bars when a 0x58 time signature change arrives', () => {
    const bytes = writeMidiFile(
      [
        {
          name: 'Guitar',
          notes: [
            { midi: 64, start: 0, duration: 480 },
            { midi: 67, start: 2880, duration: 480 },
            { midi: 69, start: 4800, duration: 480 },
          ],
        },
      ],
      {
        format: 1,
        division: 480,
        timeSigs: [
          { tick: 0, beats: 6, beatType: 4 },
          { tick: 2880, beats: 4, beatType: 4 },
          { tick: 4800, beats: 6, beatType: 4 },
        ],
      },
    );
    const parsed = parseMidi(bytes);
    expect(parsed.measures.map((measure) => `${measure.beats}/${measure.beatType}`)).toEqual(['6/4', '4/4', '6/4']);
    expect(parsed.measures[0].notes.some((note) => note.pitch?.midi === 64)).toBe(true);
    expect(parsed.measures[1].notes.some((note) => note.pitch?.midi === 67)).toBe(true);
    expect(parsed.measures[2].notes.some((note) => note.pitch?.midi === 69)).toBe(true);
  });
});

describe('fret range', () => {
  it('keeps frets 16-24 when the neck selector is still at 15', async () => {
    const tab = `e|--16--19--22--24--|\nB|-----------------|\nG|-----------------|\nD|-----------------|\nA|-----------------|\nE|-----------------|`;
    const score = await importScore(tab, { tuning: STANDARD, maxFret: 15, fileName: 'high.txt' });
    expect(score.measures[0].notes.filter((note) => note.pitch).map((note) => note.fret)).toEqual([16, 19, 22, 24]);
    expect(score.measures[0].notes.every((note) => !note.unplayable)).toBe(true);
  });

  it('auto-expands past 24 when an imported tab uses a higher fret', async () => {
    const tab = `e|--26--|\nB|------|\nG|------|\nD|------|\nA|------|\nE|------|`;
    const score = await importScore(tab, { tuning: STANDARD, maxFret: 15, fileName: 'higher.txt' });
    expect(score.measures[0].notes.find((note) => note.pitch)?.fret).toBe(26);
  });
});

describe('ASCII tuning detection', () => {
  it('reads Eb, Drop C, Drop D labels and compact headers', async () => {
    const ebTab = `eb|--0--|\nBb|--0--|\nGb|--0--|\nDb|--0--|\nAb|--0--|\nEb|--0--|`;
    const eb = await importScore(ebTab, { tuning: STANDARD, fileName: 'eb.txt' });
    expect(eb.sourceTuning).toEqual(EB);
    expect(pitchesOf(eb)).toEqual([63, 58, 54, 49, 44, 39]);

    const dropC = parseAsciiTab(`D|--0--|\nA|--0--|\nF|--0--|\nC|--0--|\nG|--0--|\nC|--0--|`, STANDARD);
    expect(dropC.sourceTuning).toEqual(DROP_C);
    expect(pitchesOf(dropC)[5]).toBe(36);

    const dropD = parseAsciiTab(`e|--0--|\nB|--0--|\nG|--0--|\nD|--0--|\nA|--0--|\nD|--0--|`, STANDARD);
    expect(dropD.sourceTuning).toEqual(DROP_D);

    const compact = parseAsciiTab(`Tuning: DADGBE\nE|--0--|\nB|--0--|\nG|--0--|\nD|--0--|\nA|--0--|\nD|--0--|`, STANDARD);
    expect(compact.sourceTuning).toEqual(DROP_D);

    const header = parseAsciiTab(
      `Tuning: Eb Ab Db Gb Bb Eb\ne|--0--|\nB|--0--|\nG|--0--|\nD|--0--|\nA|--0--|\nE|--0--|`,
      STANDARD,
    );
    expect(header.sourceTuning).toEqual(EB);

    const sharps = parseAsciiTab(`D#|--0--|\nA#|--0--|\nF#|--0--|\nC#|--0--|\nG#|--0--|\nD#|--0--|`, STANDARD);
    expect(sharps.sourceTuning?.map((note) => note.replace(/\d+$/, ''))).toEqual(['D#', 'G#', 'C#', 'F#', 'A#', 'D#']);
  });
});

describe('techniques and accidentals', () => {
  it('parses harmonics and draws H/P labels', async () => {
    const tab = `e|--5h7--<12>--|\nB|------------|\nG|------------|\nD|------------|\nA|------------|\nE|------------|`;
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'tech.txt' });
    const notes = score.measures[0].notes.filter((note) => note.pitch);
    expect(notes[0].techniques).toContain('h');
    expect(notes[0].fret).toBe(5);
    expect(notes[1].fret).toBe(7);
    const harmonic = notes.find((note) => note.harmonic === 12);
    expect(harmonic?.harmonic).toBe(12);
    expect(harmonic?.pitch?.midi).toBe(76);

    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 900, mode: 'both' }));
    expect(html).toContain('data-testid="harmonic-notehead"');
    expect(html).toContain('data-testid="tab-harmonic"');
    expect(html).toContain('&lt;12&gt;');
    expect(html).toContain('data-testid="technique-h"');
    expect(html).toContain('>H<');
  });

  it('staggers stacked chord accidentals so they do not share an x position', () => {
    const notes = [
      { accidental: 'sharp', staffPos: 1, x: 40, accidentalX: 29 },
      { accidental: 'sharp', staffPos: 2, x: 40, accidentalX: 29 },
      { accidental: 'flat', staffPos: 3, x: 40, accidentalX: 29 },
    ] as LaidNote[];
    staggerAccidentals(notes);
    const xs = notes.map((note) => note.accidentalX);
    expect(new Set(xs).size).toBe(3);

    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><key><fifths>0</fifths></key></attributes>
    <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>1</duration></note>
    <note><chord/><pitch><step>G</step><alter>1</alter><octave>4</octave></pitch><duration>1</duration></note>
    <note><chord/><pitch><step>A</step><alter>1</alter><octave>4</octave></pitch><duration>1</duration></note>
    <note><rest/><duration>3</duration></note>
  </measure></part>
</score-partwise>`;
    const score = fingerScore(parseMusicXml(xml), STANDARD, { keepExisting: false });
    const layout = layoutScore(score, 800, 6, 'notation');
    const chord = layout.systems[0].measures[0].events.find((event) => event.notes.length === 3);
    const accidentalXs = chord?.notes.filter((note) => note.accidental).map((note) => note.accidentalX) ?? [];
    expect(accidentalXs.length).toBe(3);
    expect(new Set(accidentalXs).size).toBe(3);
  });
});

describe('tapped harmonics', () => {
  it('parses 5<17>, 5(17), and T.H. annotations, then renders and round-trips them', async () => {
    const angle = `e|--5<17>--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|\n`;
    const paren = `e|--5(17)--|\nB|---------|\nG|---------|\nD|---------|\nA|---------|\nE|---------|\n`;
    const annotated = `T.H.\ne|--<17>--|\nB|--------|\nG|--------|\nD|--------|\nA|--------|\nE|--------|\n`;

    for (const tab of [angle, paren, annotated]) {
      const score = await importScore(tab, { tuning: STANDARD, fileName: 'th.txt' });
      const note = score.measures[0].notes.find((item) => item.harmonicKind === 'tapped');
      expect(note?.harmonicKind).toBe('tapped');
      expect(note?.harmonic).toBe(17);
      expect(note?.tapFret).toBe(5);
      expect(note?.pitch?.midi).toBe(81);
      const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 900, mode: 'both' }));
      expect(html).toContain('data-testid="tapped-harmonic-label"');
      expect(html).toContain('T.H.');
      expect(html).toContain('data-testid="harmonic-notehead"');
      expect(html).toContain('data-testid="tab-tapped-harmonic"');
    }

    const score = await importScore(angle, { tuning: STANDARD, fileName: 'th.txt' });
    const ascii = exportAsciiTab(score, STANDARD);
    expect(ascii).toContain('5<17>');
    const round = parseAsciiTab(ascii, STANDARD);
    const again = round.measures[0].notes.find((item) => item.harmonicKind === 'tapped');
    expect(again?.harmonic).toBe(17);
    expect(again?.tapFret).toBe(5);
  });

  it('reads MusicXML artificial harmonics as tapped harmonics', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions></attributes>
    <note>
      <pitch><step>A</step><octave>5</octave></pitch>
      <duration>4</duration>
      <notehead>diamond</notehead>
      <notations><technical>
        <string>1</string><fret>5</fret>
        <harmonic><artificial/><touching-pitch/><sounding-pitch/></harmonic>
      </technical></notations>
    </note>
  </measure></part>
</score-partwise>`;
    const parsed = parseMusicXml(xml);
    const note = parsed.measures[0].notes[0];
    expect(note.harmonicKind).toBe('tapped');
    expect(note.tapFret).toBe(5);
    expect(note.harmonic).toBe(17);
    expect(note.pitch?.midi).toBe(81);
  });
});

function sixStringTab(high: string): string {
  return [`e|${high}|`, 'B|------|', 'G|------|', 'D|------|', 'A|------|', 'E|------|'].join('\n');
}

function svgNumbers(html: string, attr: string): number[] {
  const values: number[] = [];
  const re = new RegExp(`${attr}="(-?\\d+(?:\\.\\d+)?)"`, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) values.push(Number(match[1]));
  return values;
}

describe('dynamic top headroom', () => {
  it('keeps high harmonics, stems, H/P marks, and T.H. labels inside the SVG', async () => {
    const tab = [
      '     T.H.',
      'e|--<5>--<7>--17h19--<17>--|',
      'B|------------------------|',
      'G|------------------------|',
      'D|------------------------|',
      'A|------------------------|',
      'E|------------------------|',
      '',
      'e|--<5>-------------------|',
      'B|------------------------|',
      'G|------------------------|',
      'D|------------------------|',
      'A|------------------------|',
      'E|------------------------|',
      '',
      'e|--19h17--<7>------------|',
      'B|------------------------|',
      'G|------------------------|',
      'D|------------------------|',
      'A|------------------------|',
      'E|------------------------|',
    ].join('\n');
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'headroom.txt' });
    const layout = layoutScore(score, 360, 6, 'both');
    expect(layout.systems.length).toBeGreaterThan(1);
    for (const system of layout.systems) {
      const top = staffY(system.y, system.staffOffset);
      expect(system.staffOffset).toBeGreaterThan(22);
      for (const measure of system.measures) {
        for (const event of measure.events) {
          for (const note of event.notes) {
            expect(noteY(top, note.staffPos) - 6).toBeGreaterThanOrEqual(0);
          }
          if (event.notes.some((note) => note.note.harmonicKind === 'tapped')) {
            const labelY = tappedHarmonicLabelY(event, top, null);
            const inkTop = eventNotationTop(event, top, null);
            expect(labelY).toBeLessThan(inkTop);
            expect(labelY - 9).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }

    const html = renderToStaticMarkup(createElement(ScoreView, { score, tuning: STANDARD, width: 360, mode: 'both' }));
    const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(html);
    expect(viewBox).toBeTruthy();
    const height = Number(viewBox![2]);
    const ys = [
      ...svgNumbers(html, 'y'),
      ...svgNumbers(html, 'y1'),
      ...svgNumbers(html, 'y2'),
      ...svgNumbers(html, 'cy'),
    ];
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(height + 0.5);

    const th = [...html.matchAll(/data-testid="tapped-harmonic-label"[^>]*y="(-?[\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );
    const diamonds = [...html.matchAll(/data-testid="harmonic-notehead"[^>]*points="([^"]+)"/g)].map((match) => {
      const pts = match[1].split(' ').map((pair) => Number(pair.split(',')[1]));
      return Math.min(...pts);
    });
    expect(th.length).toBeGreaterThan(0);
    expect(diamonds.length).toBeGreaterThan(0);
    expect(Math.min(...th) - 9).toBeGreaterThanOrEqual(0);
    const tappedDiamond = [...html.matchAll(/data-testid="harmonic-notehead"[^>]*points="([^"]+)"/g)]
      .map((match) => {
        const pairs = match[1].split(' ').map((pair) => pair.split(',').map(Number));
        return { x: pairs[0][0], top: Math.min(...pairs.map((pair) => pair[1])) };
      })
      .find((diamond) => Math.abs(diamond.x - Number(/data-testid="tapped-harmonic-label"[^>]*x="(-?[\d.]+)"/.exec(html)?.[1])) < 1);
    expect(tappedDiamond).toBeTruthy();
    expect(th[0]).toBeLessThan(tappedDiamond!.top);
  });
});

describe('column-scoped T.H. annotations', () => {
  it('marks only the harmonic under T.H. and leaves a later <12> natural', () => {
    const tab = [
      'T.H.',
      'e|--<17>--------<12>--|',
      'B|--------------------|',
      'G|--------------------|',
      'D|--------------------|',
      'A|--------------------|',
      'E|--------------------|',
    ].join('\n');
    const score = parseAsciiTab(tab, STANDARD);
    const harmonics = score.measures[0].notes.filter((note) => note.harmonic != null);
    expect(harmonics).toHaveLength(2);
    expect(harmonics[0].harmonic).toBe(17);
    expect(harmonics[0].harmonicKind).toBe('tapped');
    expect(harmonics[0].tapFret).toBe(5);
    expect(harmonics[1].harmonic).toBe(12);
    expect(harmonics[1].harmonicKind).toBe('natural');
    expect(harmonics[1].tapFret).toBeNull();
  });

  it('does not let a T.H. marker spill onto the next adjacent harmonic', () => {
    const tab = [
      '     T.H.',
      'e|--<5>--<7>--|',
      'B|-----------|',
      'G|-----------|',
      'D|-----------|',
      'A|-----------|',
      'E|-----------|',
    ].join('\n');
    const score = parseAsciiTab(tab, STANDARD);
    const harmonics = score.measures[0].notes.filter((note) => note.harmonic != null);
    expect(harmonics.map((note) => [note.harmonic, note.harmonicKind])).toEqual([
      [5, 'tapped'],
      [7, 'natural'],
    ]);
  });

  it('honors a T.H. marker aligned above a later harmonic column', () => {
    const tab = [
      '                T.H.',
      'e|--<12>--------<12>--|',
      'B|--------------------|',
      'G|--------------------|',
      'D|--------------------|',
      'A|--------------------|',
      'E|--------------------|',
    ].join('\n');
    const score = parseAsciiTab(tab, STANDARD);
    const harmonics = score.measures[0].notes.filter((note) => note.harmonic != null);
    expect(harmonics.map((note) => note.harmonicKind)).toEqual(['natural', 'tapped']);
  });
});

describe('wide measure clamping', () => {
  it('keeps a dense un-metered bar inside the score width', async () => {
    const run = Array.from({ length: 28 }, (_, i) => String(i % 10)).join('-');
    const tab = sixStringTab(`-${run}-`).replaceAll('------|', `${'-'.repeat(run.length + 2)}|`);
    const score = await importScore(tab, { tuning: STANDARD, fileName: 'dense.txt' });
    expect(score.measures[0].notes.filter((note) => note.pitch).length).toBeGreaterThan(20);

    for (const width of [320, 480, 720]) {
      const layout = layoutScore(score, width, 6, 'both');
      expect(layout.systems.length).toBeGreaterThan(0);
      for (const system of layout.systems) {
        for (const measure of system.measures) {
          expect(measure.x).toBeGreaterThanOrEqual(0);
          expect(measure.x + measure.width).toBeLessThanOrEqual(layout.width + 0.01);
          for (const event of measure.events) {
            expect(event.x).toBeGreaterThanOrEqual(measure.x);
            expect(event.x).toBeLessThanOrEqual(measure.x + measure.width);
            expect(event.x).toBeLessThanOrEqual(layout.width);
          }
        }
      }
      const html = renderToStaticMarkup(
        createElement(ScoreView, { score, tuning: STANDARD, width, mode: 'both' }),
      );
      const xs = [...svgNumbers(html, 'x'), ...svgNumbers(html, 'x1'), ...svgNumbers(html, 'x2'), ...svgNumbers(html, 'cx')];
      expect(Math.max(...xs)).toBeLessThanOrEqual(layout.width + 8);
    }
  });
});
