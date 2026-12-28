import { fail } from './errors';
import { pitchFromMidi, typeFromQuarters } from './pitch';
import type { MidiTrackInfo, Score, ScoreMeasure, ScoreNote } from './types';
import { DEFAULT_DIVISIONS, emptyNoteTechniques } from './types';

interface MidiNote {
  start: number;
  end: number;
  midi: number;
  channel: number;
}

interface ParsedTrack {
  name: string;
  notes: MidiNote[];
  tempos: { tick: number; bpm: number }[];
  timeSigs: { tick: number; beats: number; beatType: number }[];
}

function readString(bytes: Uint8Array, offset: number, length: number): string {
  return new TextDecoder('latin1').decode(bytes.subarray(offset, offset + length));
}

function readVlq(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let i = offset;
  for (let n = 0; n < 4; n++) {
    if (i >= bytes.length) fail('This MIDI file is truncated.');
    const b = bytes[i++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) return { value, next: i };
  }
  fail('This MIDI file has an invalid timing value.');
}

function parseTrack(bytes: Uint8Array, start: number, end: number): ParsedTrack {
  const notes: MidiNote[] = [];
  const tempos: { tick: number; bpm: number }[] = [];
  const timeSigs: { tick: number; beats: number; beatType: number }[] = [];
  const active = new Map<string, { start: number; midi: number; channel: number }>();
  let name = '';
  let tick = 0;
  let i = start;
  let running = 0;

  const closeNote = (channel: number, midi: number, at: number) => {
    const key = `${channel}:${midi}`;
    const open = active.get(key);
    if (!open) return;
    notes.push({ start: open.start, end: Math.max(open.start + 1, at), midi, channel });
    active.delete(key);
  };

  while (i < end) {
    const delta = readVlq(bytes, i);
    tick += delta.value;
    i = delta.next;
    if (i >= end) break;
    let status = bytes[i];
    if (status < 0x80) {
      if (!running) fail('This MIDI file is malformed.');
      status = running;
    } else {
      i += 1;
      if (status < 0xf0) running = status;
    }

    if (status === 0xff) {
      if (i >= end) break;
      const type = bytes[i++];
      const len = readVlq(bytes, i);
      i = len.next;
      const data = bytes.subarray(i, i + len.value);
      i += len.value;
      if (type === 0x03) name = new TextDecoder().decode(data);
      if (type === 0x51 && data.length === 3) {
        const us = (data[0] << 16) | (data[1] << 8) | data[2];
        if (us > 0) tempos.push({ tick, bpm: Math.round(60_000_000 / us) });
      }
      if (type === 0x58 && data.length >= 2) {
        timeSigs.push({ tick, beats: data[0], beatType: 2 ** data[1] });
      }
      if (type === 0x2f) break;
      continue;
    }
    if (status === 0xf0 || status === 0xf7) {
      const len = readVlq(bytes, i);
      i = len.next + len.value;
      continue;
    }

    const command = status & 0xf0;
    const channel = status & 0x0f;
    const a = bytes[i++] ?? 0;
    const needsSecond = command !== 0xc0 && command !== 0xd0;
    const b = needsSecond ? (bytes[i++] ?? 0) : 0;
    if (command === 0x90 && b > 0) {
      const key = `${channel}:${a}`;
      if (active.has(key)) closeNote(channel, a, tick);
      active.set(key, { start: tick, midi: a, channel });
    } else if (command === 0x80 || (command === 0x90 && b === 0)) {
      closeNote(channel, a, tick);
    }
  }
  for (const [key, open] of active) {
    const midi = Number(key.split(':')[1]);
    notes.push({ start: open.start, end: tick || open.start + 1, midi, channel: open.channel });
  }
  return { name, notes: notes.filter((note) => note.channel !== 9), tempos, timeSigs };
}

function parseMidiFile(bytes: Uint8Array): { format: number; division: number; tracks: ParsedTrack[] } {
  if (bytes.length < 14 || readString(bytes, 0, 4) !== 'MThd') {
    fail('This file is not a Standard MIDI file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(4, false);
  const format = view.getUint16(8, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  if (format > 1) fail('MIDI Type 2 files are not supported. Export Type 0 or Type 1.');
  if (division & 0x8000) fail('SMPTE-timed MIDI files are not supported.');
  let offset = 8 + headerLen;
  const tracks: ParsedTrack[] = [];
  for (let t = 0; t < trackCount; t++) {
    if (offset + 8 > bytes.length || readString(bytes, offset, 4) !== 'MTrk') {
      fail('This MIDI file is malformed.');
    }
    const length = view.getUint32(offset + 4, false);
    const start = offset + 8;
    const end = start + length;
    if (end > bytes.length) fail('This MIDI file is truncated.');
    tracks.push(parseTrack(bytes, start, end));
    offset = end;
  }
  return { format, division: division || DEFAULT_DIVISIONS, tracks };
}

function quantize(tick: number, grid: number): number {
  return Math.round(tick / grid) * grid;
}

function timeSigAt(timeSigs: { tick: number; beats: number; beatType: number }[], tick: number): { beats: number; beatType: number } {
  let current = { beats: 4, beatType: 4 };
  for (const sig of timeSigs) {
    if (sig.tick <= tick) current = { beats: sig.beats, beatType: sig.beatType };
    else break;
  }
  return current;
}

function notesToMeasures(
  notes: MidiNote[],
  divisions: number,
  timeSigs: { tick: number; beats: number; beatType: number }[],
  fifths: number,
): ScoreMeasure[] {
  const grid = Math.max(1, Math.round(divisions / 4));
  const grouped = new Map<number, MidiNote[]>();
  let lastTick = 0;
  for (const note of notes) {
    const start = Math.max(0, quantize(note.start, grid));
    const end = Math.max(start + grid, quantize(note.end, grid));
    lastTick = Math.max(lastTick, end);
    const list = grouped.get(start) ?? [];
    list.push({ ...note, start, end });
    grouped.set(start, list);
  }
  const onsets = [...grouped.keys()].sort((a, b) => a - b);
  const sortedSigs = [...timeSigs].sort((a, b) => a.tick - b.tick);
  const measures: ScoreMeasure[] = [];
  let measureStart = 0;
  let guard = 0;
  while ((measureStart < lastTick || measures.length === 0) && guard < 10000) {
    guard += 1;
    const sig = timeSigAt(sortedSigs, measureStart);
    const measureTicks = Math.max(1, Math.round(divisions * sig.beats * (4 / sig.beatType)));
    const measureEnd = measureStart + measureTicks;
    const localOnsets = onsets.filter((onset) => onset >= measureStart && onset < measureEnd);
    const scoreNotes: ScoreNote[] = [];
    let cursor = 0;
    const pushRest = (duration: number, onset: number) => {
      if (duration <= 0) return;
      const inferred = typeFromQuarters(duration / divisions);
      scoreNotes.push({
        rest: true,
        pitch: null,
        duration,
        type: inferred.type,
        dots: inferred.dots,
        voice: 1,
        chord: false,
        onset,
        string: null,
        fret: null,
        techniques: [],
        unplayable: false,
        tieStart: false,
        tieStop: false,
        dead: false,
        harmonic: null,
        harmonicKind: null,
        tapFret: null,
        ...emptyNoteTechniques(),
      });
    };
    for (let i = 0; i < localOnsets.length; i++) {
      const onsetAbs = localOnsets[i];
      const onset = onsetAbs - measureStart;
      if (onset > cursor) pushRest(onset - cursor, cursor);
      const chordNotes = grouped.get(onsetAbs) ?? [];
      const next = localOnsets[i + 1] != null ? localOnsets[i + 1] - measureStart : measureTicks;
      chordNotes.sort((a, b) => a.midi - b.midi);
      chordNotes.forEach((note, index) => {
        const duration = Math.max(grid, Math.min(note.end - note.start, next - onset));
        const inferred = typeFromQuarters(duration / divisions);
        scoreNotes.push({
          rest: false,
          pitch: pitchFromMidi(note.midi, fifths),
          duration,
          type: inferred.type,
          dots: inferred.dots,
          voice: 1,
          chord: index > 0,
          onset,
          string: null,
          fret: null,
          techniques: [],
          unplayable: false,
          tieStart: false,
          tieStop: false,
          dead: false,
          harmonic: null,
          harmonicKind: null,
          tapFret: null,
          ...emptyNoteTechniques(),
        });
      });
      cursor = onset + Math.max(grid, Math.min(...chordNotes.map((note) => note.end - note.start)));
    }
    if (cursor < measureTicks) pushRest(measureTicks - cursor, cursor);
    measures.push({ number: measures.length + 1, notes: scoreNotes, beats: sig.beats, beatType: sig.beatType });
    measureStart = measureEnd;
  }
  return measures;
}

export interface MidiParseOptions {
  trackIndex?: number;
}

/** Parse a Standard MIDI File (Type 0 or Type 1). */
export function parseMidi(bytes: Uint8Array, options: MidiParseOptions = {}): Score {
  const parsed = parseMidiFile(bytes);
  const infos: MidiTrackInfo[] = parsed.tracks.map((track, index) => ({
    index,
    name: track.name || `Track ${index + 1}`,
    noteCount: track.notes.length,
  }));
  const playable = infos.filter((track) => track.noteCount > 0);
  if (!playable.length) fail('This MIDI file has no notes.');

  const preferred =
    playable.find((track) => /guitar|tab|nylon|classic/i.test(track.name)) ?? playable[0];
  const selected =
    options.trackIndex != null && playable.some((track) => track.index === options.trackIndex)
      ? options.trackIndex
      : preferred.index;

  const chosen = parsed.tracks[selected];
  const tempoTrack = parsed.tracks.find((track) => track.tempos.length) ?? chosen;
  const timeSigs = parsed.tracks.flatMap((track) => track.timeSigs).sort((a, b) => a.tick - b.tick);
  const tempo = tempoTrack.tempos[0]?.bpm ?? 120;
  const beats = timeSigs[0]?.beats ?? 4;
  const beatType = timeSigs[0]?.beatType ?? 4;
  const fifths = 0;

  return {
    title: chosen.name || 'MIDI import',
    composer: '',
    divisions: parsed.division,
    keyFifths: fifths,
    beats,
    beatType,
    tempo,
    measures: notesToMeasures(chosen.notes, parsed.division, timeSigs, fifths),
    sourceTuning: null,
    warnings: playable.length > 1 ? ['This MIDI file has more than one track. Pick the guitar track if needed.'] : [],
    midiTracks: infos,
    selectedMidiTrack: selected,
  };
}

function writeVlq(value: number): number[] {
  const bytes = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return bytes;
}

function pushChunk(target: number[], tag: string, body: number[]): void {
  target.push(...tag.split('').map((ch) => ch.charCodeAt(0)));
  target.push((body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff);
  target.push(...body);
}

/** Write a Type 0 or Type 1 MIDI file from a list of tracks. Used by tests. */
function beatTypePower(beatType: number): number {
  let power = 0;
  let value = Math.max(1, beatType);
  while (value > 1) {
    value >>= 1;
    power += 1;
  }
  return power;
}

export function writeMidiFile(
  tracks: { name?: string; notes: { midi: number; start: number; duration: number; channel?: number }[] }[],
  options: {
    format?: 0 | 1;
    division?: number;
    bpm?: number;
    timeSigs?: { tick: number; beats: number; beatType: number }[];
  } = {},
): Uint8Array {
  const format = options.format ?? (tracks.length > 1 ? 1 : 0);
  const division = options.division ?? 480;
  const bpm = options.bpm ?? 120;
  const us = Math.round(60_000_000 / bpm);
  const out: number[] = [];
  const header = [
    0,
    format,
    0,
    format === 1 ? tracks.length + 1 : 1,
    (division >> 8) & 0xff,
    division & 0xff,
  ];
  pushChunk(out, 'MThd', header);

  const timeSigs = options.timeSigs?.length ? options.timeSigs : [{ tick: 0, beats: 4, beatType: 4 }];
  const timeSigEvents = timeSigs.map((sig) => ({
    tick: sig.tick,
    bytes: [0xff, 0x58, 0x04, sig.beats, beatTypePower(sig.beatType), 0x18, 0x08],
  }));

  const encodeTrack = (track: (typeof tracks)[number], includeTempo: boolean) => {
    const events: { tick: number; bytes: number[] }[] = [];
    if (includeTempo) {
      events.push({ tick: 0, bytes: [0xff, 0x51, 0x03, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff] });
      events.push(...timeSigEvents);
    }
    if (track.name) {
      const name = [...track.name].map((ch) => ch.charCodeAt(0));
      events.push({ tick: 0, bytes: [0xff, 0x03, name.length, ...name] });
    }
    for (const note of track.notes) {
      const channel = note.channel ?? 0;
      events.push({ tick: note.start, bytes: [0x90 | channel, note.midi, 0x60] });
      events.push({ tick: note.start + note.duration, bytes: [0x80 | channel, note.midi, 0x00] });
    }
    events.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);
    const body: number[] = [];
    let last = 0;
    for (const event of events) {
      body.push(...writeVlq(event.tick - last), ...event.bytes);
      last = event.tick;
    }
    body.push(0x00, 0xff, 0x2f, 0x00);
    return body;
  };

  if (format === 0) {
    const merged = {
      name: tracks[0]?.name,
      notes: tracks.flatMap((track) => track.notes),
    };
    pushChunk(out, 'MTrk', encodeTrack(merged, true));
  } else {
    pushChunk(out, 'MTrk', encodeTrack({ notes: [] }, true));
    for (const track of tracks) pushChunk(out, 'MTrk', encodeTrack(track, false));
  }
  return Uint8Array.from(out);
}
