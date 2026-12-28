import { describe, expect, it } from 'vitest';
import { parseAsciiTab } from './asciiTab';
import { exportAsciiTab } from './exportAscii';
import { exportMusicXml } from './exportMusicxml';
import { fingerScore, soundingMidis } from './fingering';
import { importScore, tryImportScore } from './importScore';
import { parseMidi, writeMidiFile } from './midi';
import { parseMusicXml } from './musicxml';
import { writeStoredZip } from './zip';
import { beamGroups, chordStemUp, chordStems, layoutScore, MIN_NOTE_GAP, NOTE_RIGHT_PAD } from './layout';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import ScoreView from '../components/ScoreView';
import { TUNINGS } from '../utils/notes';
import carcassiXml from './fixtures/carcassi-op59-prelude-2.musicxml?raw';
import etudeTxt from './fixtures/etude.txt?raw';
import originalRiffAscii from './fixtures/original-riff.txt?raw';
import originalRiff from './fixtures/original-riff.musicxml?raw';
import scaleXml from './fixtures/scale.musicxml?raw';
import sorXml from './fixtures/sor-op60-no1.musicxml?raw';
import tabXml from './fixtures/tab.musicxml?raw';
import twoSystems from './fixtures/two-systems.txt?raw';

const STANDARD = TUNINGS.find((tuning) => tuning.id === 'standard')!.strings;
const DROP_D = TUNINGS.find((tuning) => tuning.id === 'drop-d')!.strings;
const DADGAD = TUNINGS.find((tuning) => tuning.id === 'dadgad')!.strings;

const FIXTURES: Record<string, string> = {
  'carcassi-op59-prelude-2.musicxml': carcassiXml,
  'etude.txt': etudeTxt,
  'original-riff.txt': originalRiffAscii,
  'scale.musicxml': scaleXml,
  'sor-op60-no1.musicxml': sorXml,
  'tab.musicxml': tabXml,
  'two-systems.txt': twoSystems,
};

function readFixture(name: string): string {
  const text = FIXTURES[name];
  if (!text) throw new Error(`Missing fixture ${name}`);
  return text;
}

function pitchesOf(score: { measures: { notes: { pitch: { midi: number } | null }[] }[] }): number[] {
  return score.measures.flatMap((measure) => measure.notes.flatMap((note) => (note.pitch ? [note.pitch.midi] : [])));
}

describe('public-domain MusicXML benchmarks', () => {
  it('reads Sor Op. 60 No. 1 as a simple single-line lesson and keeps every pitch in tab', async () => {
    const xml = readFixture('sor-op60-no1.musicxml');
    const parsed = parseMusicXml(xml);
    expect(parsed.title).toMatch(/Lesson No\. 1/);
    expect(parsed.composer).toMatch(/Sor/);
    expect(parsed.measures.length).toBe(16);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const source = pitchesOf(parsed);
    const fingered = soundingMidis(score);
    expect(fingered).toEqual(source);
    expect(score.measures.every((measure) => measure.notes.every((note) => note.rest || note.unplayable || note.fret != null))).toBe(
      true,
    );
    const attacks = parsed.measures.reduce(
      (sum, measure) => sum + measure.notes.filter((note) => !note.chord && note.pitch).length,
      0,
    );
    expect(attacks / parsed.measures.length).toBeLessThan(6);
  });

  it('reads Carcassi Op. 59 Prelude 2 as dense polyphony and keeps bass plus upper voices', async () => {
    const xml = readFixture('carcassi-op59-prelude-2.musicxml');
    const parsed = parseMusicXml(xml);
    expect(parsed.title).toMatch(/Prelude 2/);
    expect(parsed.measures.length).toBe(8);
    const simultaneous = parsed.measures.some((measure) => {
      const onsets = new Map<number, number>();
      for (const note of measure.notes) {
        if (!note.pitch) continue;
        onsets.set(note.onset, (onsets.get(note.onset) ?? 0) + 1);
      }
      return [...onsets.values()].some((count) => count >= 2);
    });
    expect(simultaneous).toBe(true);
    const score = await importScore(xml, { tuning: STANDARD, fileName: 'prelude-2.musicxml' });
    expect(soundingMidis(score)).toEqual(pitchesOf(parsed));
    const attacks = parsed.measures.reduce((sum, measure) => {
      const onsets = new Set(measure.notes.filter((note) => note.pitch).map((note) => note.onset));
      return sum + onsets.size;
    }, 0);
    expect(attacks / parsed.measures.length).toBeGreaterThan(12);
  });
});

describe('file formats', () => {
  it('reads uncompressed .xml MusicXML', async () => {
    const score = await importScore(readFixture('scale.musicxml'), { tuning: STANDARD, fileName: 'scale.xml' });
    expect(pitchesOf(score)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
  });

  it('unpacks a real .mxl ZIP with META-INF/container.xml', async () => {
    const xml = readFixture('tab.musicxml');
    const mxl = writeStoredZip([
      {
        name: 'META-INF/container.xml',
        data: `<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>`,
      },
      { name: 'score.musicxml', data: xml },
    ]);
    const score = await importScore(mxl, { tuning: STANDARD, fileName: 'etude.mxl' });
    expect(score.measures[0].notes.some((note) => note.pitch?.midi === 45)).toBe(true);
    expect(score.measures[0].notes.filter((note) => note.onset === 0 && note.pitch).length).toBeGreaterThan(1);
  });

  it('reads MIDI Type 0 and Type 1, including a track picker list', async () => {
    const type0 = writeMidiFile(
      [{ name: 'Guitar', notes: [{ midi: 64, start: 0, duration: 480 }, { midi: 67, start: 480, duration: 480 }] }],
      { format: 0, division: 480, bpm: 100 },
    );
    const parsed0 = parseMidi(type0);
    expect(pitchesOf(parsed0)).toEqual([64, 67]);

    const type1 = writeMidiFile(
      [
        { name: 'Click', notes: [{ midi: 76, start: 0, duration: 120 }] },
        { name: 'Guitar', notes: [{ midi: 52, start: 0, duration: 480 }, { midi: 55, start: 480, duration: 480 }] },
      ],
      { format: 1, division: 480 },
    );
    const parsed1 = parseMidi(type1);
    expect(parsed1.midiTracks?.filter((track) => track.noteCount > 0).length).toBe(2);
    expect(parsed1.selectedMidiTrack).toBe(2);
    expect(pitchesOf(parsed1)).toEqual([52, 55]);
    const click = parseMidi(type1, { trackIndex: 1 });
    expect(pitchesOf(click)).toEqual([76]);
  });

  it('reads single-block and wrapped multi-block ASCII tab, plus tabkit fixtures', async () => {
    const single = `e|--0--1--|\nB|--1--0--|\nG|--0-----|\nD|--------|\nA|--------|\nE|--------|`;
    const one = parseAsciiTab(single, STANDARD);
    expect(pitchesOf(one)).toEqual([64, 60, 55, 65, 59]);

    const wrapped = readFixture('two-systems.txt');
    const multi = parseAsciiTab(wrapped, STANDARD);
    expect(multi.measures.length).toBeGreaterThan(1);
    expect(pitchesOf(multi).length).toBeGreaterThan(8);

    const etude = parseAsciiTab(readFixture('etude.txt'), STANDARD);
    const techniques = etude.measures.flatMap((measure) => measure.notes.flatMap((note) => note.techniques));
    expect(techniques).toEqual(expect.arrayContaining(['h', 'p', 'b', '/', 'x']));
  });
});

describe('round-trip pitch verification', () => {
  it('keeps sheet-music pitches after fingering in Standard, Drop D, and DADGAD', async () => {
    const xml = readFixture('scale.musicxml');
    for (const tuning of [STANDARD, DROP_D, DADGAD]) {
      const score = await importScore(xml, { tuning, fileName: 'scale.musicxml' });
      expect(soundingMidis(score)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
      for (const measure of score.measures) {
        for (const note of measure.notes) {
          if (!note.pitch || note.unplayable) continue;
          const open = tuning[note.string!];
          expect(note.fret).toBeGreaterThanOrEqual(0);
          expect(open).toBeTruthy();
        }
      }
    }
  });

  it('turns ASCII tab into notation pitches for Standard, Drop D, and DADGAD', async () => {
    const tab = readFixture('original-riff.txt');
    const standard = await importScore(tab, { tuning: STANDARD, fileName: 'original-riff.txt' });
    expect(pitchesOf(standard).length).toBeGreaterThan(8);

    const dropTab = `e|--0--2--|\nB|--0-----|\nG|--0-----|\nD|--------|\nA|--------|\nD|--------|`;
    const drop = parseAsciiTab(dropTab, DROP_D);
    expect(pitchesOf(drop)).toEqual([64, 59, 55, 66]);

    const dadgadTab = `D|--0--2--|\nA|--0-----|\nG|--0-----|\nD|--------|\nA|--------|\nD|--------|`;
    const dadgad = parseAsciiTab(dadgadTab, DADGAD);
    expect(pitchesOf(dadgad)).toEqual([62, 57, 55, 64]);

    const xml = exportMusicXml(standard, STANDARD);
    const round = parseMusicXml(xml);
    expect(pitchesOf(round)).toEqual(pitchesOf(standard));
    const ascii = exportAsciiTab(standard, STANDARD);
    const again = parseAsciiTab(ascii, STANDARD);
    expect(pitchesOf(again)).toEqual(pitchesOf(standard));
  });

  it('re-fingers when the tuning changes and still preserves MIDI pitches', async () => {
    const xml = readFixture('sor-op60-no1.musicxml');
    const standard = await importScore(xml, { tuning: STANDARD, fileName: 'sor.musicxml' });
    const drop = fingerScore(standard, DROP_D, { keepExisting: false });
    expect(soundingMidis(drop)).toEqual(soundingMidis(standard));
    const changed = drop.measures.some((measure, mi) =>
      measure.notes.some((note, ni) => note.fret !== standard.measures[mi].notes[ni]?.fret),
    );
    expect(changed).toBe(true);
  });
});

describe('error handling', () => {
  it('returns clean errors for corrupt archives, bad XML, non-MIDI bytes, and garbage text', async () => {
    const corrupt = await tryImportScore(Uint8Array.from([0x50, 0x4b, 0x00, 0x01, 0x02]), {
      tuning: STANDARD,
      fileName: 'broken.mxl',
    });
    expect(corrupt.ok).toBe(false);
    if (!corrupt.ok) expect(corrupt.error).toMatch(/unreadable|archive/i);

    const badXml = await tryImportScore('<score-partwise><part>', { tuning: STANDARD, fileName: 'bad.musicxml' });
    expect(badXml.ok).toBe(false);
    if (!badXml.ok) expect(badXml.error).toMatch(/parsed|XML|MusicXML/i);

    const notMidi = await tryImportScore(Uint8Array.from([0x00, 0x01, 0x02, 0x03, 0xff]), {
      tuning: STANDARD,
      fileName: 'noise.mid',
    });
    expect(notMidi.ok).toBe(false);
    if (!notMidi.ok) expect(notMidi.error).toMatch(/MIDI/i);

    const empty = await tryImportScore('   ', { tuning: STANDARD, fileName: 'empty.txt' });
    expect(empty.ok).toBe(false);

    const garbage = await tryImportScore('this is not a tab or a score', { tuning: STANDARD, fileName: 'notes.txt' });
    expect(garbage.ok).toBe(false);
    if (!garbage.ok) expect(garbage.error.length).toBeGreaterThan(8);
  });
});

describe('fingering rules', () => {
  it('never puts two chord tones on the same string and flags notes below the lowest open string', () => {
    const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note><note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note><note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note><note><pitch><step>B</step><octave>1</octave></pitch><duration>1</duration></note></measure></part></score-partwise>`;
    const parsed = parseMusicXml(xml);
    const score = fingerScore(parsed, STANDARD, { keepExisting: false });
    const chord = score.measures[0].notes.filter((note) => note.onset === 0);
    const strings = chord.map((note) => note.string);
    expect(new Set(strings).size).toBe(strings.length);
    const low = score.measures[0].notes.find((note) => note.pitch?.midi === 35);
    expect(low?.unplayable).toBe(true);
    expect(score.warnings.some((warning) => /lowest open string/i.test(warning))).toBe(true);
  });
});

describe('notation layout', () => {
  it('keeps every Sor event inside padded barlines with a minimum gap', async () => {
    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const layout = layoutScore(score, 1086, 6);
    for (const system of layout.systems) {
      for (const measure of system.measures) {
        const right = measure.x + measure.width;
        for (const event of measure.events) {
          expect(event.x).toBeGreaterThanOrEqual(measure.x + 8);
          expect(event.x).toBeLessThanOrEqual(right - NOTE_RIGHT_PAD + 0.01);
        }
        for (let i = 1; i < measure.events.length; i++) {
          expect(measure.events[i].x - measure.events[i - 1].x).toBeGreaterThanOrEqual(MIN_NOTE_GAP - 0.51);
        }
      }
    }
  });

  it('beams Carcassi upper 16ths by beat and leaves overlapping bass stems down', async () => {
    const score = await importScore(carcassiXml, { tuning: STANDARD, fileName: 'prelude-2.musicxml' });
    const layout = layoutScore(score, 1086, 6);
    const first = layout.systems[0].measures[0];
    const beatTicks = score.divisions;
    const groups = beamGroups(first.events, beatTicks);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((group) => group.length >= 2)).toBe(true);
    expect(groups.some((group) => group.length >= 3 && group.every((note) => note.note.type === '16th'))).toBe(true);
    const bass = first.events.flatMap((event) => event.notes).filter((note) => !note.stemUp);
    expect(bass.length).toBeGreaterThan(0);
  });

  it('beams consecutive eighth notes in the original riff', async () => {
    const score = await importScore(originalRiff, { tuning: STANDARD, fileName: 'original-riff.musicxml' });
    const layout = layoutScore(score, 1086, 6);
    const groups = layout.systems.flatMap((system) =>
      system.measures.flatMap((measure) => beamGroups(measure.events, score.divisions)),
    );
    expect(groups.length).toBeGreaterThan(0);
    expect(score.measures.length).toBe(8);
    expect(groups.some((group) => group.every((note) => note.note.type === 'eighth' || note.note.type === '16th'))).toBe(
      true,
    );
  });

  it('gives Sor measure 8 its three-note chord one shared stem', async () => {
    expect(chordStemUp([-1, 2, 4])).toBe(true);
    expect(chordStemUp([5, 7])).toBe(false);
    expect(chordStemUp([2, 6])).toBe(false);

    const score = await importScore(sorXml, { tuning: STANDARD, fileName: 'sor-op60-no1.musicxml' });
    const layout = layoutScore(score, 1086, 6);
    const measure = layout.systems.flatMap((system) => system.measures).find((item) => item.measure.number === 8);
    const chord = measure?.events.find((event) => event.notes.length === 3);
    expect(chord?.notes).toHaveLength(3);
    expect(new Set(chord?.notes.map((note) => note.stemUp)).size).toBe(1);
    expect(chordStems(chord?.notes ?? [])).toHaveLength(1);

    const html = renderToStaticMarkup(
      createElement(ScoreView, { score, tuning: STANDARD, width: 1086, mode: 'notation' }),
    );
    const stems = html.match(/data-testid="chord-stem"/g) ?? [];
    const noteheads = html.match(/score-notehead/g) ?? [];
    expect(stems.length).toBeGreaterThan(0);
    expect(stems.length).toBeLessThan(noteheads.length);
  });
});
