import { fail } from './errors';
import { harmonicMidi, midiFromNoteName, pitchFromMidi, tappedHarmonicMidi, typeFromQuarters } from './pitch';
import type { HarmonicKind, PercussiveHit, Score, ScoreMeasure, ScoreNote, Technique } from './types';
import { DEFAULT_DIVISIONS, emptyNoteTechniques } from './types';

const TECHNIQUE_CHARS: Record<string, Technique> = {
  h: 'h',
  p: 'p',
  '/': '/',
  '\\': '\\',
  b: 'b',
  '~': '~',
  x: 'x',
  t: 't',
};

interface TabLine {
  label: string;
  body: string;
  /** Index of `body[0]` in the original source line, used to align `T.H.` markers. */
  origin: number;
}

interface TabEvent {
  onsetCol: number;
  notes: {
    string: number;
    fret: number | null;
    techniques: Technique[];
    dead: boolean;
    harmonic: number | null;
    harmonicKind: HarmonicKind | null;
    tapFret: number | null;
    ghost: boolean;
    bendSemitones: number | null;
    bendRelease: boolean;
    col: number;
    row: number;
  }[];
}

interface TechniqueTail {
  techniques: Technique[];
  bendSemitones: number | null;
  bendRelease: boolean;
  length: number;
}

interface TabSystem {
  lines: TabLine[];
  /** Annotation lines above this system that may carry `T.H.` markers. */
  annotations: string[];
}

function isTabLine(line: string): boolean {
  if (/^\s*[A-Ga-g](?:#|b|B)?\s*\|/.test(line)) return true;
  return /^\s*\|[\d\-xXhHpPbBrR/\\~tT.|<>()]+\|?\s*$/.test(line);
}

const PALM_MUTE_RE = /P\.\s*M\.|\bPM\b/gi;
const LET_RING_RE = /let\s*ring/gi;
const PINCH_RE = /P\.\s*H\.|\bPH\b/gi;
const PERCUSSIVE_RE = /(?<![A-Za-z])(Pop|Th|S)(?![A-Za-z])/g;

function isTechniqueAnnotation(line: string): boolean {
  if (isTabLine(line) || !line.trim()) return false;
  if (isTappedHarmonicHint(line)) return true;
  PALM_MUTE_RE.lastIndex = 0;
  LET_RING_RE.lastIndex = 0;
  PINCH_RE.lastIndex = 0;
  PERCUSSIVE_RE.lastIndex = 0;
  if (PALM_MUTE_RE.test(line) || LET_RING_RE.test(line) || PINCH_RE.test(line)) return true;
  const stripped = line.replace(/[\s\-_.]/g, '');
  return /^(?:Pop|Th|S)+$/i.test(stripped);
}

function isTappedHarmonicHint(line: string): boolean {
  return /T\.\s*H\.|tapped\s*harm/i.test(line);
}

const TAPPED_HINT_RE = /T\.\s*H\.|tapped\s*harm(?:onic)?s?/gi;

function tappedHintSpans(line: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  TAPPED_HINT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAPPED_HINT_RE.exec(line))) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

function splitTabLine(line: string): TabLine | null {
  const match = /^\s*([A-Ga-g](?:#|b|B)?)?\s*\|(.*)$/.exec(line);
  if (!match) return null;
  let body = match[2];
  if (body.endsWith('|')) body = body.slice(0, -1);
  const bar = line.indexOf('|');
  return { label: normalizePitchClass(match[1] ?? ''), body, origin: bar + 1 };
}

function rangesOverlap(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

function rangeCenter(span: { start: number; end: number }): number {
  return (span.start + span.end) / 2;
}

interface HarmonicToken {
  row: number;
  col: number;
  start: number;
  end: number;
}

interface ScannedTabToken {
  row: number;
  col: number;
  token: string;
  tappedMatch: RegExpExecArray | null;
  harmonicMatch: RegExpExecArray | null;
  ghostMatch: RegExpExecArray | null;
  fretMatch: RegExpExecArray | null;
  tail: TechniqueTail;
}

/**
 * Walk every column so a wide token on one string (`<12>`, `7<19>`, `12`)
 * cannot hide a note that starts under it on another string.
 */
function scanTabColumns(lines: TabLine[], visit: (col: number, tokens: ScannedTabToken[]) => void): void {
  const width = Math.max(...lines.map((line) => line.body.length), 0);
  const busyUntil = Array.from({ length: lines.length }, () => 0);
  for (let col = 0; col < width; col++) {
    const found: ScannedTabToken[] = [];
    for (let row = 0; row < lines.length; row++) {
      if (col < busyUntil[row]) continue;
      const body = lines[row].body.padEnd(width, '-');
      const ch = body[col] ?? '-';
      if (ch === '-' || ch === '|') continue;
      const slice = body.slice(col);
      const tappedMatch = /^(\d{1,2})(?:<(\d{1,2})>|\((\d{1,2})\))/.exec(slice);
      const harmonicMatch = /^<(\d{1,2})>/.exec(slice);
      const ghostMatch = /^\((\d{1,2})\)/.exec(slice);
      const fretMatch = /^(\d{1,2}|[xX])/.exec(slice);
      if (!tappedMatch && !harmonicMatch && !ghostMatch && !fretMatch) continue;
      const token = tappedMatch
        ? tappedMatch[0]
        : harmonicMatch
          ? harmonicMatch[0]
          : ghostMatch
            ? ghostMatch[0]
            : fretMatch![1];
      const fret =
        !tappedMatch && !harmonicMatch && !ghostMatch && fretMatch && fretMatch[1].toLowerCase() !== 'x'
          ? Number(fretMatch[1])
          : ghostMatch
            ? Number(ghostMatch[1])
            : null;
      const tail = consumeTechniqueTail(slice.slice(token.length), fret);
      busyUntil[row] = col + token.length + tail.length;
      found.push({ row, col, token, tappedMatch, harmonicMatch, ghostMatch, fretMatch, tail });
    }
    if (found.length) visit(col, found);
  }
}

/** Find `<n>` and `5<17>` harmonic tokens and their source-line columns. */
function harmonicTokens(lines: TabLine[]): HarmonicToken[] {
  const tokens: HarmonicToken[] = [];
  scanTabColumns(lines, (_col, found) => {
    for (const item of found) {
      if (!item.tappedMatch && !item.harmonicMatch) continue;
      tokens.push({
        row: item.row,
        col: item.col,
        start: lines[item.row].origin + item.col,
        end: lines[item.row].origin + item.col + item.token.length,
      });
    }
  });
  return tokens;
}

/**
 * Map each `T.H.` marker to the harmonic column it sits above.
 * A marker that is not aligned still claims its nearest harmonic so a lone
 * `T.H.` line above a system keeps working, without painting later `<12>` tokens.
 */
function tappedHarmonicKeys(system: TabSystem): Set<string> {
  const keys = new Set<string>();
  const tokens = harmonicTokens(system.lines);
  if (!tokens.length) return keys;
  const hints = system.annotations.flatMap((line) => tappedHintSpans(line));
  if (!hints.length) return keys;

  for (const hint of hints) {
    const overlapping = tokens.filter((token) => rangesOverlap(hint, token));
    if (overlapping.length) {
      let best = overlapping[0];
      let bestDist = Infinity;
      for (const token of overlapping) {
        const dist = Math.abs(rangeCenter(hint) - rangeCenter(token));
        if (dist < bestDist) {
          best = token;
          bestDist = dist;
        }
      }
      for (const token of tokens) {
        if (token.col === best.col) keys.add(`${token.row}:${token.col}`);
      }
      continue;
    }
    let best = tokens[0];
    let bestDist = Infinity;
    for (const token of tokens) {
      const dist = Math.abs(rangeCenter(hint) - rangeCenter(token));
      if (dist < bestDist) {
        best = token;
        bestDist = dist;
      }
    }
    // Claim every harmonic that shares this event column.
    for (const token of tokens) {
      if (token.col === best.col) keys.add(`${token.row}:${token.col}`);
    }
  }
  return keys;
}

function headerValue(lines: string[], key: string): string {
  const re = new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'i');
  for (const line of lines) {
    const match = re.exec(line);
    if (match) return match[1].trim();
  }
  return '';
}

/** Normalize `eb`, `EB`, `Bb`, `BB`, `D#` to `Eb`, `Bb`, `D#`. */
export function normalizePitchClass(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return '';
  const match = /^([A-Ga-g])(#|b|B)?$/.exec(trimmed);
  if (!match) return trimmed.replace(/[^A-Ga-g#b]/g, '');
  const step = match[1].toUpperCase();
  const acc = match[2] === '#' ? '#' : match[2] ? 'b' : '';
  return `${step}${acc}`;
}

function pitchClassOf(noteName: string): string {
  return normalizePitchClass(noteName.replace(/-?\d+$/, ''));
}

function labelsMatchTuning(labelsHighToLow: string[], tuningLowToHigh: string[]): boolean {
  if (labelsHighToLow.length !== tuningLowToHigh.length) return false;
  const tuningHighToLow = [...tuningLowToHigh].reverse();
  return labelsHighToLow.every((label, i) => pitchClassOf(tuningHighToLow[i]) === normalizePitchClass(label));
}

function inferOctaves(labelsHighToLow: string[], fallback: string[]): string[] {
  if (labelsMatchTuning(labelsHighToLow, fallback)) return fallback;
  const pcs = labelsHighToLow.map((label) => normalizePitchClass(label));
  const names: string[] = [];
  const highFallback = fallback[fallback.length - 1];
  const highOctave = highFallback?.match(/-?\d+$/)?.[0];
  let octave = highOctave != null ? Number(highOctave) : 4;
  let prevMidi = (midiFromNoteName(highFallback ?? '') ?? 76) + 1;
  for (let i = 0; i < pcs.length; i++) {
    let name = `${pcs[i]}${octave}`;
    let midi = midiFromNoteName(name) ?? 64;
    while (i > 0 && midi > prevMidi) {
      octave -= 1;
      name = `${pcs[i]}${octave}`;
      midi = midiFromNoteName(name) ?? midi;
    }
    names.push(name);
    prevMidi = midi;
    if (i < pcs.length - 1) {
      const nextPc = pcs[i + 1];
      const nextSameOct = midiFromNoteName(`${nextPc}${octave}`) ?? 0;
      if (nextSameOct >= midi) octave -= 1;
    }
  }
  return names.reverse();
}

/** Split `DADGBE`, `EbAbDbGbBbEb`, or `E A D G B E` into pitch-class tokens. */
export function parseTuningTokens(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const spaced = trimmed.split(/[\s,|/]+/).filter(Boolean);
  if (spaced.length >= 2) {
    return spaced.map((token) => {
      const octave = token.match(/-?\d+$/)?.[0] ?? '';
      return `${normalizePitchClass(token.replace(/-?\d+$/, ''))}${octave}`;
    });
  }
  const compact = spaced[0] ?? trimmed;
  if (/\d/.test(compact) && spaced.length === 1 && /^[A-Ga-g][#bB]?-?\d+$/.test(compact)) {
    return [compact];
  }
  const tokens: string[] = [];
  const re = /[A-Ga-g](?:#|b|B)?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(compact))) tokens.push(normalizePitchClass(match[0]));
  return tokens;
}

function tuningFromTokens(tokens: string[], stringCount: number, fallback: string[]): string[] | null {
  if (tokens.length !== stringCount) return null;
  const withOctave = tokens.every((token) => /\d/.test(token));
  if (withOctave) return tokens;
  // Tab headers are usually written low-to-high (`E A D G B E`, `DADGBE`).
  const lowToHigh = tokens.map((token) => normalizePitchClass(token));
  if (labelsMatchTuning([...lowToHigh].reverse(), fallback)) return fallback;
  const asHighToLow = [...lowToHigh].reverse();
  return inferOctaves(asHighToLow, fallback);
}

function parseTechniques(chunk: string): Technique[] {
  const found: Technique[] = [];
  for (const ch of chunk) {
    const tech = TECHNIQUE_CHARS[ch.toLowerCase()] ?? TECHNIQUE_CHARS[ch];
    if (tech && !found.includes(tech)) found.push(tech);
  }
  return found;
}

/** Consume technique letters plus bend targets such as `7b9`, `7b8`, `7b9r7`. */
function consumeTechniqueTail(rest: string, fret: number | null): TechniqueTail {
  const techniques: Technique[] = [];
  let bendSemitones: number | null = null;
  let bendRelease = false;
  let i = 0;
  while (i < rest.length) {
    const ch = rest[i];
    const lower = ch.toLowerCase();
    if (lower === 'b') {
      if (!techniques.includes('b')) techniques.push('b');
      i += 1;
      const target = /^(\d{1,2})/.exec(rest.slice(i));
      if (target && fret != null && Number.isFinite(fret)) {
        bendSemitones = Math.max(0, Number(target[1]) - fret);
        i += target[1].length;
      } else if (bendSemitones == null) {
        bendSemitones = 2;
      }
      if (rest[i] && rest[i].toLowerCase() === 'r') {
        bendRelease = true;
        i += 1;
        const back = /^(\d{1,2})/.exec(rest.slice(i));
        if (back) i += back[1].length;
      }
      continue;
    }
    if (lower === 'r' && techniques.includes('b')) {
      bendRelease = true;
      i += 1;
      const back = /^(\d{1,2})/.exec(rest.slice(i));
      if (back) i += back[1].length;
      continue;
    }
    const tech = TECHNIQUE_CHARS[lower] ?? TECHNIQUE_CHARS[ch];
    if (!tech) break;
    if (!techniques.includes(tech)) techniques.push(tech);
    i += 1;
  }
  return { techniques, bendSemitones, bendRelease, length: i };
}

function markerSpans(line: string, re: RegExp): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

/** Extend a marker through trailing dashes so `P.M. ----` covers a column span. */
function spanWithDashes(line: string, span: { start: number; end: number }): { start: number; end: number } {
  let end = span.end;
  while (end < line.length && /[\s\-.]/.test(line[end] ?? '')) end += 1;
  return { start: span.start, end: Math.max(span.end, end) };
}

interface ColumnToken {
  row: number;
  col: number;
  start: number;
  end: number;
}

function noteColumnTokens(lines: TabLine[]): ColumnToken[] {
  const tokens: ColumnToken[] = [];
  scanTabColumns(lines, (_col, found) => {
    for (const item of found) {
      tokens.push({
        row: item.row,
        col: item.col,
        start: lines[item.row].origin + item.col,
        end: lines[item.row].origin + item.col + item.token.length,
      });
    }
  });
  return tokens;
}

function keysForSpans(tokens: ColumnToken[], spans: { start: number; end: number }[], nearestIfBare: boolean): Set<string> {
  const keys = new Set<string>();
  if (!tokens.length || !spans.length) return keys;
  for (const raw of spans) {
    const span = raw;
    const overlapping = tokens.filter((token) => rangesOverlap(span, token));
    if (overlapping.length) {
      for (const token of overlapping) keys.add(`${token.row}:${token.col}`);
      continue;
    }
    if (!nearestIfBare) continue;
    let best = tokens[0];
    let bestDist = Infinity;
    for (const token of tokens) {
      const dist = Math.abs(rangeCenter(span) - rangeCenter(token));
      if (dist < bestDist) {
        best = token;
        bestDist = dist;
      }
    }
    for (const token of tokens) {
      if (token.col === best.col) keys.add(`${token.row}:${token.col}`);
    }
  }
  return keys;
}

function annotationKeys(
  system: TabSystem,
  re: RegExp,
  dashed: boolean,
): Set<string> {
  const tokens = noteColumnTokens(system.lines);
  const spans = system.annotations.flatMap((line) => {
    const found = markerSpans(line, re);
    return dashed ? found.map((span) => spanWithDashes(line, span)) : found;
  });
  return keysForSpans(tokens, spans, !dashed || spans.every((span) => span.end - span.start < 6));
}

function percussiveHits(system: TabSystem): Map<string, PercussiveHit> {
  const hits = new Map<string, PercussiveHit>();
  const tokens = noteColumnTokens(system.lines);
  if (!tokens.length) return hits;
  for (const line of system.annotations) {
    PERCUSSIVE_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = PERCUSSIVE_RE.exec(line))) {
      const label = match[1] === 'Pop' || match[1] === 'pop' ? 'Pop' : match[1] === 'Th' || match[1] === 'th' ? 'Th' : 'S';
      const span = { start: match.index, end: match.index + match[0].length };
      const overlapping = tokens.filter((token) => rangesOverlap(span, token));
      const pool = overlapping.length ? overlapping : tokens;
      let best = pool[0];
      let bestDist = Infinity;
      for (const token of pool) {
        const dist = Math.abs(rangeCenter(span) - rangeCenter(token));
        if (dist < bestDist) {
          best = token;
          bestDist = dist;
        }
      }
      hits.set(`${best.row}:${best.col}`, label);
    }
  }
  return hits;
}

function parseSystem(
  lines: TabLine[],
  stringCount: number,
  tappedKeys: Set<string> = new Set(),
  colOffset = 0,
): { events: TabEvent[]; width: number } {
  const width = Math.max(...lines.map((line) => line.body.length), 0);
  const events: TabEvent[] = [];
  scanTabColumns(lines, (col, found) => {
    const notes: TabEvent['notes'] = [];
    for (const item of found) {
      const { row, token, tappedMatch, harmonicMatch, ghostMatch, tail } = item;
      const dead = !tappedMatch && !harmonicMatch && !ghostMatch && token.toLowerCase() === 'x';
      let harmonic: number | null = null;
      let harmonicKind: HarmonicKind | null = null;
      let tapFret: number | null = null;
      let ghost = Boolean(ghostMatch);
      let fret: number | null = dead ? null : ghostMatch ? Number(ghostMatch[1]) : Number(token);
      if (tappedMatch) {
        tapFret = Number(tappedMatch[1]);
        harmonic = Number(tappedMatch[2] ?? tappedMatch[3]);
        harmonicKind = 'tapped';
        fret = tapFret;
        ghost = false;
      } else if (harmonicMatch) {
        harmonic = Number(harmonicMatch[1]);
        if (tappedKeys.has(`${row}:${col + colOffset}`)) {
          harmonicKind = 'tapped';
          tapFret = harmonic >= 12 ? harmonic - 12 : null;
          fret = tapFret ?? harmonic;
        } else {
          harmonicKind = 'natural';
          fret = harmonic;
        }
      }
      const string = stringCount - 1 - row;
      notes.push({
        string,
        fret,
        techniques: dead ? parseTechniques('x') : tail.techniques,
        dead,
        harmonic,
        harmonicKind,
        tapFret,
        ghost,
        bendSemitones: tail.bendSemitones,
        bendRelease: tail.bendRelease,
        col: col + colOffset,
        row,
      });
    }
    if (notes.length) events.push({ onsetCol: col, notes });
  });
  return { events, width };
}

function splitSystemMeasures(lines: TabLine[]): { lines: TabLine[]; start: number }[] {
  const width = Math.max(...lines.map((line) => line.body.length), 0);
  const cuts = [0];
  for (let col = 0; col < width; col++) {
    const bars = lines.filter((line) => (line.body[col] ?? '') === '|').length;
    if (bars >= Math.ceil(lines.length / 2)) cuts.push(col);
  }
  cuts.push(width);
  const measures: { lines: TabLine[]; start: number }[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = i === 0 ? cuts[i] : cuts[i] + 1;
    const end = cuts[i + 1];
    if (end <= start) continue;
    measures.push({
      start,
      lines: lines.map((line) => ({
        label: line.label,
        body: line.body.slice(start, end),
        origin: line.origin + start,
      })),
    });
  }
  return measures.length ? measures : [{ lines, start: 0 }];
}

function measuresFromEvents(
  systems: TabSystem[],
  divisions: number,
  beats: number,
  beatType: number,
  fifths: number,
  tuning: string[],
  stringCount: number,
): ScoreMeasure[] {
  const measures: ScoreMeasure[] = [];
  let measureNumber = 1;
  const measureQuarters = beats * (4 / beatType);

  for (const system of systems) {
    const tappedKeys = tappedHarmonicKeys(system);
    const palmKeys = annotationKeys(system, PALM_MUTE_RE, true);
    const ringKeys = annotationKeys(system, LET_RING_RE, true);
    const pinchKeys = annotationKeys(system, PINCH_RE, false);
    const hits = percussiveHits(system);
    for (const slice of splitSystemMeasures(system.lines)) {
      const parsed = parseSystem(slice.lines, stringCount, tappedKeys, slice.start);
      const cols = Math.max(parsed.width, 1);
      const measureNotes: ScoreNote[] = [];
      const evenQuarters = parsed.events.length ? measureQuarters / parsed.events.length : measureQuarters;
      const gaps = parsed.events.map((event, index) => (parsed.events[index + 1]?.onsetCol ?? cols) - event.onsetCol);
      const sortedGaps = [...gaps].sort((a, b) => a - b);
      const medianGap = sortedGaps[Math.floor(sortedGaps.length / 2)] ?? 1;
      const regular = gaps.every((gap) => Math.abs(gap - medianGap) <= Math.max(2, medianGap * 0.5));
      parsed.events.forEach((event, index) => {
        const nextCol = parsed.events[index + 1]?.onsetCol ?? cols;
        const span = Math.max(1, nextCol - event.onsetCol);
        const rawQuarters = (span / cols) * measureQuarters;
        const quarters = Math.max(0.25, regular ? evenQuarters : rawQuarters);
        const duration = Math.max(1, Math.round(quarters * divisions));
        const inferred = typeFromQuarters(duration / divisions);
        event.notes.forEach((item, noteIndex) => {
          const key = `${item.row}:${item.col}`;
          const pinch = pinchKeys.has(key) && item.harmonicKind !== 'tapped';
          const open = midiFromNoteName(tuning[item.string] ?? '') ?? 40;
          const harmonic = pinch ? (item.harmonic ?? item.fret) : item.harmonic;
          const harmonicKind = pinch ? 'pinch' : item.harmonicKind;
          const midi = item.dead
            ? open
            : harmonicKind === 'tapped' && harmonic != null
              ? tappedHarmonicMidi(open, harmonic)
              : harmonicKind === 'pinch' && item.fret != null
                ? open + item.fret + 12
                : harmonic != null
                  ? harmonicMidi(open, harmonic)
                  : open + (item.fret ?? 0);
          measureNotes.push({
            rest: false,
            pitch: pitchFromMidi(midi, fifths),
            duration,
            type: inferred.type,
            dots: inferred.dots,
            voice: 1,
            chord: noteIndex > 0,
            onset: Math.round((event.onsetCol / cols) * measureQuarters * divisions),
            string: item.string,
            fret: item.dead ? null : item.fret,
            techniques: item.techniques,
            unplayable: false,
            tieStart: false,
            tieStop: false,
            dead: item.dead,
            harmonic,
            harmonicKind,
            tapFret: item.tapFret,
            ...emptyNoteTechniques(),
            ghost: item.ghost,
            bendSemitones: item.techniques.includes('b') ? (item.bendSemitones ?? 2) : null,
            bendRelease: item.bendRelease,
            palmMute: palmKeys.has(key),
            letRing: ringKeys.has(key),
            percussive: hits.get(key) ?? null,
          });
        });
      });
      measures.push({ number: measureNumber++, notes: measureNotes, beats, beatType });
    }
  }
  if (!measures.length) fail('No guitar tab notes were found in that text.');
  return measures;
}

function detectTuning(lines: string[], systems: TabSystem[], stringCount: number, fallback: string[]): string[] {
  const tuningHeader = headerValue(lines, 'Tuning');
  if (tuningHeader) {
    const fromHeader = tuningFromTokens(parseTuningTokens(tuningHeader), stringCount, fallback);
    if (fromHeader) return fromHeader;
  }

  const labelsHighToLow = systems[0].lines.map((line) => line.label).filter(Boolean);
  if (labelsHighToLow.length === stringCount) {
    if (labelsMatchTuning(labelsHighToLow, fallback)) return fallback;
    return inferOctaves(labelsHighToLow, fallback);
  }

  for (const line of lines) {
    const tokens = parseTuningTokens(line);
    if (tokens.length === stringCount && tokens.every((token) => /^[A-G][#b]?$/.test(token))) {
      const detected = tuningFromTokens(tokens, stringCount, fallback);
      if (detected) return detected;
    }
  }
  return fallback;
}

/** Parse ASCII guitar tab, including wrapped multi-block systems. */
export function parseAsciiTab(text: string, fallbackTuning: string[]): Score {
  const raw = text.replace(/\r\n/g, '\n');
  if (!raw.trim()) fail('Paste or drop a guitar tab, or choose a file.');
  const lines = raw.split('\n');
  const title = headerValue(lines, 'Title') || 'ASCII tab';
  const composer = headerValue(lines, 'Artist') || headerValue(lines, 'Composer');
  const tempoText = headerValue(lines, 'Tempo');
  const tempo = tempoText ? Number(tempoText) || 100 : 100;

  const systems: TabSystem[] = [];
  let current: TabLine[] = [];
  let annotations: string[] = [];
  const flush = () => {
    if (!current.length) return;
    systems.push({ lines: current, annotations });
    current = [];
    annotations = [];
  };
  for (const line of lines) {
    if (isTabLine(line)) {
      const parsed = splitTabLine(line);
      if (parsed) current.push(parsed);
      continue;
    }
    if (isTechniqueAnnotation(line)) {
      annotations.push(line);
      continue;
    }
    flush();
  }
  flush();
  if (!systems.length) fail('No guitar tab staff was found. Use lines such as e|---0---|.');

  const stringCount = systems[0].lines.length;
  if (stringCount < 2 || systems.some((system) => system.lines.length !== stringCount)) {
    fail('Each tab block needs the same number of string lines.');
  }

  const tuning = detectTuning(lines, systems, stringCount, fallbackTuning);
  if (tuning.length !== stringCount) {
    fail(`This tab has ${stringCount} strings. Switch to a ${stringCount}-string tuning and try again.`);
  }

  const parsedSystems = systems.map((system) => parseSystem(system.lines, stringCount, tappedHarmonicKeys(system)));
  if (!parsedSystems.some((system) => system.events.length)) {
    fail('No guitar tab notes were found in that text.');
  }

  return {
    title,
    composer,
    divisions: DEFAULT_DIVISIONS,
    keyFifths: 0,
    beats: 4,
    beatType: 4,
    tempo,
    measures: measuresFromEvents(systems, DEFAULT_DIVISIONS, 4, 4, 0, tuning, stringCount),
    sourceTuning: tuning,
    warnings: [],
  };
}

export function looksLikeAsciiTab(text: string): boolean {
  return text.split(/\r?\n/).some((line) => isTabLine(line));
}
