import { accidentalFor, pitchFromMidi, staffPosForClef, writtenPitch, type ScoreClef } from './pitch';
import type { Accidental, Score, ScoreMeasure, ScoreNote } from './types';
import { bendIntervalLabel } from './types';
import { durationBeamLevel } from './beams';

export const STAFF_SPACE = 9;
export const TAB_SPACE = 12;
export const SYSTEM_GAP = 30;
export const MEASURE_PAD = 12;
export const LEFT_GUTTER = 26;
export const NOTE_LEFT_PAD = 16;
export const NOTE_RIGHT_PAD = 26;
export const MIN_NOTE_GAP = 20;
export const MIN_SLOT_WIDTH = 20;
export const MAX_SLOT_WIDTH = 54;
export const DEFAULT_STAFF_OFFSET = 22;
export const TOP_INK_PAD = 8;
export const STEM_LEN = 28;
/** Default gap from the lowest notation staff line to the top TAB line. */
export const DEFAULT_TAB_GAP = 44;
/** Minimum space between the lowest notation ink and the top TAB string. */
export const NOTATION_TAB_CLEARANCE = 18;
/** Tab H/P slurs and labels sit this far above the top TAB string. */
export const TAB_HAMMER_ABOVE = 32;
/** 9px bold H/P labels plus the 3px contrast halo. */
export const HP_LABEL_ASCENT = 8.8;
export const HP_LABEL_DESCENT = 3.2;
export const HP_LABEL_LINE_PAD = 1.6;
const BOTH_BOTTOM_PAD = 18;
const CLEF_OCTAVE_BASELINE = 26;
const CLEF_OCTAVE_DESCENT = 8;
const ACCIDENTAL_DESCENT = 8;
const HP_NOTEHEAD_GAP = 11;
const HP_SLUR_BULGE = 7;
const HP_LABEL_DROP = 10;
export const TH_CLEARANCE = 13;
/** Space below the lowest tab line before rhythm stems begin. */
export const TAB_RHYTHM_GAP = 10;
export const TAB_STEM_LEN = 22;
/** Extra system height so tab-only stems, flags, dots, and rests stay inside the staff. */
export const TAB_RHYTHM_HEIGHT = 50;
/** Diamond half-height, kept under half a staff space so harmonic thirds clear. */
export const HARMONIC_HALF_H = 3.4;
export const HARMONIC_HALF_W = 6;
/**
 * Vertical radius of a filled notehead. With the −20° rotation and 1px stroke,
 * a third (one staff space) keeps a visible gap instead of colliding.
 */
export const NOTEHEAD_RY = 3.05;
export const NOTEHEAD_ROTATION = -20;
/** Dead-note X half-size, including room for the 1.3px round stroke. */
export const DEAD_HALF = 3.15;
const TH_ASCENT = 9;
const TECH_ASCENT = 9;
const BEAM_HALF = 1.6;
const MEASURE_NUMBER_ASCENT = 10;
const MEASURE_NUMBER_DROP = 10;
const MEASURE_NUMBER_DESCENT = 2.2;
const MEASURE_NUMBER_CLEAR = 3.5;
const MEASURE_NUMBER_DIGIT = 6.5;
export const MARK_LABEL_ASCENT = 9;
export const BEND_HEIGHT = 34;
export const VIBRATO_HEIGHT = 9;
export const SPAN_MARK_HEIGHT = 12;
export const MARK_STACK_GAP = 3;
export { bendIntervalLabel };

export interface LaidNote {
  note: ScoreNote;
  /** Rhythmic column. Tab frets, stems, and beams stay on this x. */
  x: number;
  /** Drawn notehead center. Seconds in a chord shift this off the stem. */
  noteheadX: number;
  staffPos: number;
  writtenStep: string;
  writtenOctave: number;
  accidental: Accidental | null;
  accidentalX: number;
  stemUp: boolean;
  bass: boolean;
}

export const NOTEHEAD_RX = 5.2;
/** Radius of an augmentation dot. */
export const RHYTHM_DOT_R = 1.35;
/** Gap from the rightmost notehead center to the first augmentation dot. */
export const RHYTHM_DOT_GAP = 8.6;
/** Horizontal step between double-dot marks. */
export const RHYTHM_DOT_STEP = 4.2;
/** Stroke added to each side of a filled or open notehead. */
const NOTEHEAD_STROKE = 1;
/** Visible gap between the facing edges of a displaced second. */
const SECOND_GAP = 1.1;
/**
 * Horizontal shift that parks a regular second on the far side of the stem.
 * Rotated noteheads are wider than `2 * NOTEHEAD_RX` once the stroke is included.
 */
export const SECOND_OFFSET = secondSeparation(false, false);

export interface LaidEvent {
  onset: number;
  /** Slot length in divisions, used for duration-aware spacing. */
  duration: number;
  x: number;
  notes: LaidNote[];
  rest: ScoreNote | null;
}

export interface LaidMeasure {
  measure: ScoreMeasure;
  x: number;
  width: number;
  events: LaidEvent[];
  showKey: boolean;
  showTime: boolean;
  showClef: boolean;
}

export interface LaidSystem {
  y: number;
  height: number;
  /** Distance from `y` down to the top staff (or tab) line. */
  staffOffset: number;
  /** Distance from `y` down to the top TAB line. */
  tabOffset: number;
  measures: LaidMeasure[];
}

export interface ScoreLayout {
  width: number;
  height: number;
  systems: LaidSystem[];
  stringCount: number;
}

export type ScoreViewMode = 'both' | 'notation' | 'tab';

const MIDDLE_LINE = 4;

/**
 * One stem direction for a chord.
 * The note furthest from the middle line decides; ties and notes above the middle stem down.
 */
export function chordStemUp(staffPositions: number[]): boolean {
  if (!staffPositions.length) return true;
  let furthest = staffPositions[0];
  let bestDist = Math.abs(furthest - MIDDLE_LINE);
  for (const pos of staffPositions) {
    const dist = Math.abs(pos - MIDDLE_LINE);
    if (dist > bestDist || (dist === bestDist && pos > furthest)) {
      furthest = pos;
      bestDist = dist;
    }
  }
  return furthest < MIDDLE_LINE;
}

export interface ChordStem {
  stemUp: boolean;
  notes: LaidNote[];
}

/** Group simultaneous notes that share one stem. Bass and upper voices stay separate. */
export function chordStems(notes: LaidNote[]): ChordStem[] {
  const groups = new Map<string, LaidNote[]>();
  for (const note of notes) {
    const key = `${note.note.voice}:${note.stemUp ? 'up' : 'down'}`;
    const list = groups.get(key) ?? [];
    list.push(note);
    groups.set(key, list);
  }
  return [...groups.values()].map((group) => ({ stemUp: group[0].stemUp, notes: group }));
}

function applySharedChordStems(notes: LaidNote[]): void {
  const byVoice = new Map<string, LaidNote[]>();
  for (const note of notes) {
    const key = `${note.note.voice}:${note.bass ? 'bass' : 'upper'}`;
    const list = byVoice.get(key) ?? [];
    list.push(note);
    byVoice.set(key, list);
  }
  for (const group of byVoice.values()) {
    if (group[0]?.bass) {
      for (const note of group) note.stemUp = false;
      continue;
    }
    if (group.length < 2) continue;
    const stemUp = chordStemUp(group.map((note) => note.staffPos));
    for (const note of group) note.stemUp = stemUp;
  }
}

function eventSlots(measure: ScoreMeasure): { onset: number; notes: ScoreNote[]; rest: ScoreNote | null }[] {
  const map = new Map<number, ScoreNote[]>();
  for (const note of measure.notes) {
    const list = map.get(note.onset) ?? [];
    list.push(note);
    map.set(note.onset, list);
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([onset, notes]) => ({
      onset,
      notes: notes.filter((note) => !note.rest),
      rest: notes.find((note) => note.rest) ?? null,
    }));
}

/** Square-root duration curve so sixteenths stay readable and halves do not explode. */
export function durationSlotWeight(durationTicks: number, divisions: number): number {
  const quarters = Math.max(durationTicks / Math.max(1, divisions), 1 / 32);
  return Math.sqrt(quarters);
}

/** Natural width of one rhythmic slot before measure justification. */
export function naturalSlotWidth(durationTicks: number, divisions: number): number {
  const weight = durationSlotWeight(durationTicks, divisions);
  const width = MIN_SLOT_WIDTH + (weight - 0.5) * 22;
  return Math.min(MAX_SLOT_WIDTH, Math.max(MIN_SLOT_WIDTH, width));
}

/** Tab text drawn for one note, matching the score renderer. */
export function tabFretLabel(note: ScoreNote): string {
  if (note.dead) return 'X';
  if (note.harmonic != null && note.harmonicKind === 'tapped') {
    return note.tapFret != null ? `${note.tapFret}<${note.harmonic}>` : `<${note.harmonic}>`;
  }
  if (note.harmonicKind === 'pinch') return String(note.fret ?? note.harmonic ?? 'x');
  if (note.harmonic != null) return `<${note.harmonic}>`;
  if (note.unplayable && note.fret == null) return 'x';
  if (note.ghost) return `(${note.fret ?? 'x'})`;
  return String(note.fret ?? 'x');
}

/** Horizontal room needed so a tab label does not collide with its neighbour. */
export function tabFretWidth(note: ScoreNote): number {
  if (note.rest) return MIN_SLOT_WIDTH;
  return Math.max(13, tabFretLabel(note).length * 6.2 + 8);
}

function noteheadHalfWidth(harmonic: boolean): number {
  // Diamond harmonics span ±HARMONIC_HALF_W; rotated ellipses reach about 5.05 plus the stroke.
  return (harmonic ? HARMONIC_HALF_W : 5.05) + NOTEHEAD_STROKE / 2;
}

/** Painted half-height of a notehead, including stroke, used to keep thirds from colliding. */
export function noteheadHalfHeight(kind: 'regular' | 'harmonic' | 'dead' = 'regular'): number {
  if (kind === 'harmonic') return HARMONIC_HALF_H + NOTEHEAD_STROKE / 2;
  if (kind === 'dead') return DEAD_HALF + 0.65;
  const rad = (Math.abs(NOTEHEAD_ROTATION) * Math.PI) / 180;
  return Math.hypot(NOTEHEAD_RX * Math.sin(rad), NOTEHEAD_RY * Math.cos(rad)) + NOTEHEAD_STROKE / 2;
}

/** Center-to-center shift that leaves `SECOND_GAP` between two neighbouring heads. */
export function secondSeparation(leftHarmonic: boolean, rightHarmonic: boolean): number {
  return noteheadHalfWidth(leftHarmonic) + noteheadHalfWidth(rightHarmonic) + SECOND_GAP;
}

function chordSecondPad(notes: ScoreNote[], clef: ScoreClef = 'treble'): number {
  const pitched = notes
    .filter((note) => note.pitch && !note.rest)
    .map((note) => {
      const written = writtenPitch(note.pitch!);
      return { pos: staffPosForClef(written.step, written.octave, clef), harmonic: note.harmonic != null };
    })
    .sort((a, b) => a.pos - b.pos);
  let pad = 0;
  for (let i = 1; i < pitched.length; i++) {
    if (pitched[i].pos - pitched[i - 1].pos <= 1) {
      pad = Math.max(pad, secondSeparation(pitched[i - 1].harmonic, pitched[i].harmonic) + 4);
    }
  }
  return pad;
}

/** Slot width from duration, widened when the tab label is longer than a fret number. */
export function eventSlotWidth(
  notes: ScoreNote[],
  durationTicks: number,
  divisions: number,
  clef: ScoreClef = 'treble',
): number {
  const labels = notes.filter((note) => !note.rest).map(tabFretWidth);
  return Math.max(naturalSlotWidth(durationTicks, divisions), MIN_SLOT_WIDTH, 0, ...labels) + chordSecondPad(notes, clef);
}

/**
 * Shift seconds and unisons to the opposite side of the stem so noteheads
 * never stack on the same x. Stem-up chords displace upward from the bass;
 * stem-down chords displace downward from the top.
 */
export function offsetChordSeconds(notes: LaidNote[]): void {
  for (const note of notes) note.noteheadX = note.x;
  for (const stem of chordStems(notes)) {
    if (stem.notes.length < 2) continue;
    const ordered = [...stem.notes].sort((a, b) => a.staffPos - b.staffPos || a.x - b.x);
    if (stem.stemUp) {
      let displaced = false;
      for (let i = 1; i < ordered.length; i++) {
        const close = ordered[i].staffPos - ordered[i - 1].staffPos <= 1;
        if (close && !displaced) {
          ordered[i].noteheadX =
            ordered[i].x + secondSeparation(ordered[i - 1].note.harmonic != null, ordered[i].note.harmonic != null);
          displaced = true;
        } else {
          displaced = false;
        }
      }
    } else {
      let displaced = false;
      for (let i = ordered.length - 2; i >= 0; i--) {
        const close = ordered[i + 1].staffPos - ordered[i].staffPos <= 1;
        if (close && !displaced) {
          ordered[i].noteheadX =
            ordered[i].x - secondSeparation(ordered[i].note.harmonic != null, ordered[i + 1].note.harmonic != null);
          displaced = true;
        } else {
          displaced = false;
        }
      }
    }
  }
}

function eventDuration(notes: ScoreNote[], rest: ScoreNote | null, onset: number, nextOnset: number | null): number {
  if (nextOnset != null) return Math.max(1, nextOnset - onset);
  const held = Math.max(0, ...notes.map((note) => note.duration), rest?.duration ?? 0);
  return Math.max(1, held);
}

function measureMinWidth(measure: ScoreMeasure, leading: number, divisions: number, clef: ScoreClef = 'treble'): number {
  const slots = eventSlots(measure);
  if (!slots.length) return leading + NOTE_LEFT_PAD + NOTE_RIGHT_PAD + MIN_SLOT_WIDTH;
  const widths = slots.map((slot, index) =>
    eventSlotWidth(
      slot.notes,
      eventDuration(slot.notes, slot.rest, slot.onset, slots[index + 1]?.onset ?? null),
      divisions,
      clef,
    ),
  );
  return leading + NOTE_LEFT_PAD + NOTE_RIGHT_PAD + 12 + widths.reduce((sum, width) => sum + width, 0);
}

/**
 * Place event onsets inside the padded measure so nothing meets a barline.
 * When `durations` are given, spacing follows a square-root duration curve and
 * leftover width is shared in proportion to those slots.
 */
export function spaceOnsets(
  onsets: number[],
  left: number,
  right: number,
  minGap = MIN_NOTE_GAP,
  durations?: number[],
  divisions = 480,
  minWidths?: number[],
): number[] {
  const count = onsets.length;
  if (count === 0) return [];
  const span = Math.max(0, right - left);
  if (count === 1) return [left + span / 2];

  const slots =
    durations && durations.length === count
      ? durations.map((duration) => Math.max(1, duration))
      : onsets.map((onset, index) =>
          index < count - 1 ? Math.max(1, onsets[index + 1] - onset) : Math.max(1, onsets[index] - onsets[index - 1]),
        );
  const natural = slots.map((duration, index) =>
    Math.max(naturalSlotWidth(duration, divisions), minWidths?.[index] ?? 0),
  );
  const naturalSum = natural.reduce((sum, width) => sum + width, 0);
  const fittedGap = span / (count - 1);
  const gap = Math.min(minGap, fittedGap);

  let widths: number[];
  if (naturalSum <= span + 0.01) {
    const extra = span - naturalSum;
    const weightSum = slots.reduce((sum, duration) => sum + durationSlotWeight(duration, divisions), 0) || 1;
    widths = natural.map(
      (width, index) => width + extra * (durationSlotWeight(slots[index], divisions) / weightSum),
    );
  } else {
    const scale = span / naturalSum;
    widths = natural.map((width) => Math.max(gap, width * scale));
    const scaled = widths.reduce((sum, width) => sum + width, 0);
    if (scaled > span + 0.01) {
      widths = slots.map(() => fittedGap);
    }
  }

  const xs = [left];
  for (let i = 1; i < count; i++) xs.push(xs[i - 1] + widths[i - 1]);
  if (xs[count - 1] > right + 0.01) {
    for (let i = 0; i < count; i++) xs[i] = left + i * fittedGap;
  }
  xs[0] = Math.max(left, Math.min(xs[0], right));
  xs[count - 1] = Math.min(right, Math.max(xs[count - 1], left));
  for (let i = 1; i < count; i++) xs[i] = Math.min(right, Math.max(xs[i], xs[i - 1] + Math.min(gap, fittedGap)));
  if (xs[count - 1] > right + 0.01) {
    for (let i = 0; i < count; i++) xs[i] = left + i * fittedGap;
  }
  return xs;
}

function overlapsLaterShortNotes(note: ScoreNote, notes: ScoreNote[]): boolean {
  if (note.rest || !note.pitch) return false;
  const end = note.onset + note.duration;
  return notes.some(
    (other) =>
      other !== note &&
      !other.rest &&
      Boolean(other.pitch) &&
      other.onset > note.onset &&
      other.onset < end &&
      other.duration < note.duration,
  );
}

function placeMeasureEvents(laid: LaidMeasure, lead: number, fifths: number, divisions: number, clef: ScoreClef = 'treble'): void {
  const leftPad = Math.min(NOTE_LEFT_PAD, Math.max(6, laid.width - lead - 16));
  const rightPad = Math.min(NOTE_RIGHT_PAD, Math.max(8, laid.width - lead - leftPad - 10));
  const left = laid.x + lead + leftPad;
  const right = Math.max(left, laid.x + laid.width - rightPad);
  const xs = spaceOnsets(
    laid.events.map((event) => event.onset),
    left,
    right,
    MIN_NOTE_GAP,
    laid.events.map((event) => event.duration),
    divisions,
    laid.events.map((event) => eventSlotWidth(event.notes.map((note) => note.note), event.duration, divisions, clef)),
  );
  laid.events.forEach((event, index) => {
    event.x = xs[index] ?? (left + right) / 2;
    for (const note of event.notes) {
      note.x = event.x;
      note.noteheadX = event.x;
    }
    offsetChordSeconds(event.notes);
    placeAccidentals(event.notes, fifths);
  });
}

function leadingWidth(showClef: boolean, showKey: boolean, showTime: boolean, fifths: number): number {
  let width = 8;
  if (showClef) width += 38;
  if (showKey) width += Math.abs(fifths) * 11 + 6;
  if (showTime) width += 22;
  return width;
}

function placeAccidentals(notes: LaidNote[], fifths: number): void {
  const seen = new Map<string, number>();
  const ordered = [...notes].sort((a, b) => a.staffPos - b.staffPos);
  for (const item of ordered) {
    const key = `${item.writtenStep}${item.writtenOctave}`;
    const alter = item.note.pitch?.alter ?? 0;
    item.accidental = item.note.pitch
      ? accidentalFor(
          { midi: item.note.pitch.midi + 12, step: item.writtenStep, alter, octave: item.writtenOctave },
          fifths,
          seen.has(key) ? (seen.get(key) ?? 0) : null,
        )
      : null;
    seen.set(key, alter);
    item.accidentalX = Math.min(item.x, item.noteheadX ?? item.x) - accidentalCenterGap(item.accidental);
  }
  staggerAccidentals(notes);
}

/** Shift stacked chord accidentals left so sharps/flats never occupy the same column. */
export function staggerAccidentals(notes: LaidNote[]): void {
  const marked = notes
    .filter((note) => note.accidental)
    .sort((a, b) => b.staffPos - a.staffPos || a.x - b.x);
  const placed: { staffPos: number; column: number }[] = [];
  for (const note of marked) {
    let column = 0;
    while (placed.some((item) => item.column === column && Math.abs(item.staffPos - note.staffPos) < 3)) {
      column += 1;
    }
    note.accidentalX =
      Math.min(note.x, note.noteheadX ?? note.x) - accidentalCenterGap(note.accidental) - column * 12;
    placed.push({ staffPos: note.staffPos, column });
  }
}

/** Pack measures into systems and assign x positions for a synced staff + tab. */
export function layoutScore(
  score: Score,
  width: number,
  stringCount: number,
  mode: ScoreViewMode = 'both',
  clef: ScoreClef = 'treble',
): ScoreLayout {
  const inner = Math.max(280, width);
  const systems: LaidSystem[] = [];
  let current: LaidMeasure[] = [];
  let used = LEFT_GUTTER;
  let y = 18;
  const available = inner - LEFT_GUTTER;

  const staffHeight = STAFF_SPACE * 4;
  const tabHeight = TAB_SPACE * Math.max(stringCount - 1, 1);

  const flush = (justify = true) => {
    if (!current.length) return;
    const leftover = inner - used;
    if (leftover > 0 && justify) {
      const total = current.reduce((sum, measure) => sum + measure.width, 0) || current.length;
      let x = LEFT_GUTTER;
      for (const measure of current) {
        measure.x = x;
        measure.width += leftover * (measure.width / total);
        const lead = leadingWidth(measure.showClef, measure.showKey, measure.showTime, score.keyFifths);
        placeMeasureEvents(measure, lead, score.keyFifths, score.divisions);
        x += measure.width;
      }
    } else {
      let x = LEFT_GUTTER;
      for (const measure of current) {
        measure.x = x;
        if (measure.x + measure.width > inner) measure.width = Math.max(24, inner - measure.x);
        const lead = leadingWidth(measure.showClef, measure.showKey, measure.showTime, score.keyFifths);
        placeMeasureEvents(measure, lead, score.keyFifths, score.divisions);
        x += measure.width;
      }
    }
    const last = current[current.length - 1];
    if (last.x + last.width > inner) {
      last.width = Math.max(24, inner - last.x);
      placeMeasureEvents(
        last,
        leadingWidth(last.showClef, last.showKey, last.showTime, score.keyFifths),
        score.keyFifths,
        score.divisions,
      );
    }
    const staffOffset = systemStaffOffset(current, score, stringCount, mode);
    const tabOffset = systemTabOffset(current, staffOffset, mode);
    const notationBottom = notationInkBottom(current, staffOffset);
    const height =
      mode === 'notation'
        ? Math.max(staffOffset + staffHeight + 28, notationBottom + 12)
        : mode === 'tab'
          ? staffOffset + tabHeight + TAB_RHYTHM_HEIGHT
          : tabOffset + tabHeight + BOTH_BOTTOM_PAD;
    systems.push({ y, height, staffOffset, tabOffset, measures: current });
    y += height + SYSTEM_GAP;
    current = [];
    used = LEFT_GUTTER;
  };

  score.measures.forEach((measure, index) => {
    const prev = score.measures[index - 1];
    const timeChanged = !prev || prev.beats !== measure.beats || prev.beatType !== measure.beatType;
    const previewLead = leadingWidth(true, Math.abs(score.keyFifths) > 0, timeChanged, score.keyFifths);
    const previewWidth = Math.min(measureMinWidth(measure, previewLead, score.divisions, clef), available);
    if (current.length && used + previewWidth > inner) flush(true);

    const showClef = mode !== 'tab' && current.length === 0;
    const showTime = mode !== 'tab' && (index === 0 || timeChanged);
    const showKey = mode !== 'tab' && (index === 0 || (showClef && Math.abs(score.keyFifths) > 0));
    const lead = leadingWidth(showClef, showKey, showTime, score.keyFifths);
    const minWidth = Math.min(measureMinWidth(measure, lead, score.divisions, clef), Math.max(24, inner - used));

    const laid: LaidMeasure = {
      measure,
      x: used,
      width: minWidth,
      events: [],
      showKey,
      showTime,
      showClef,
    };

    const slots = eventSlots(measure);
    laid.events = slots.map((slot) => {
      const laidNotes: LaidNote[] = slot.notes
        .filter((note) => note.pitch || note.dead)
        .map((note) => {
          const written = writtenPitch(note.pitch ?? pitchFromMidi(40));
          const staffPos = staffPosForClef(written.step, written.octave, clef);
          const bass = note.voice > 1 || overlapsLaterShortNotes(note, measure.notes);
          const beamable = note.type === 'eighth' || note.type === '16th' || note.type === '32nd';
          return {
            note,
            x: 0,
            staffPos,
            writtenStep: written.step,
            writtenOctave: written.octave,
            accidental: null,
            accidentalX: 0,
            noteheadX: 0,
            stemUp: bass ? false : beamable ? true : staffPos < 4,
            bass,
          };
        });
      applySharedChordStems(laidNotes);
      return {
        onset: slot.onset,
        duration: 1,
        x: 0,
        notes: laidNotes,
        rest: slot.notes.length ? null : slot.rest,
      };
    });
    laid.events.forEach((event, eventIndex) => {
      const next = laid.events[eventIndex + 1];
      const held = Math.max(
        0,
        ...event.notes.map((note) => note.note.duration),
        event.rest?.duration ?? 0,
      );
      event.duration = next ? Math.max(1, next.onset - event.onset) : Math.max(1, held);
    });
    placeMeasureEvents(
      laid,
      leadingWidth(laid.showClef, laid.showKey, laid.showTime, score.keyFifths),
      score.keyFifths,
      score.divisions,
      clef,
    );

    current.push(laid);
    used += minWidth;
  });
  flush(true);

  const fallbackHeight =
    mode === 'notation'
      ? DEFAULT_STAFF_OFFSET + staffHeight + 28
      : mode === 'tab'
        ? DEFAULT_STAFF_OFFSET + tabHeight + TAB_RHYTHM_HEIGHT
        : DEFAULT_STAFF_OFFSET + staffHeight + DEFAULT_TAB_GAP + tabHeight + BOTH_BOTTOM_PAD;

  return {
    width: inner,
    height: Math.max(y, fallbackHeight + 24),
    systems,
    stringCount,
  };
}

export function staffY(systemY: number, staffOffset = DEFAULT_STAFF_OFFSET): number {
  return systemY + staffOffset;
}

export function tabY(
  systemY: number,
  mode: ScoreViewMode = 'both',
  staffOffset = DEFAULT_STAFF_OFFSET,
  tabOffset?: number,
): number {
  if (mode === 'tab') return systemY + staffOffset;
  if (tabOffset != null) return systemY + tabOffset;
  return staffY(systemY, staffOffset) + STAFF_SPACE * 4 + DEFAULT_TAB_GAP;
}

function beatTicksOf(score: Score, measure: ScoreMeasure): number {
  return beamBeatTicks(score.divisions, measure.beats, measure.beatType);
}

/**
 * Beam-group length in divisions.
 * Simple meters group by the beat. Compound /8 meters group by the dotted quarter.
 * Irregular /8 meters use `beamGroupIndex` instead of a uniform tick.
 */
export function beamBeatTicks(divisions: number, beats: number, beatType: number): number {
  if (beatType === 8 && beats > 0 && beats % 3 === 0) return Math.max(1, Math.round(divisions * 1.5));
  return Math.max(1, Math.round(divisions * (4 / Math.max(1, beatType))));
}

/** Eighth-note groups for meters that do not divide into equal beats. */
export function irregularEighthGroups(beats: number): number[] | null {
  if (beats === 5) return [3, 2];
  if (beats === 7) return [2, 2, 3];
  if (beats === 11) return [3, 3, 3, 2];
  return null;
}

/** Beam-group index for one onset, matching classical barring for /8 meters. */
export function beamGroupIndex(onset: number, divisions: number, beats: number, beatType: number): number {
  const pattern = beatType === 8 ? irregularEighthGroups(beats) : null;
  if (!pattern) return Math.floor(onset / beamBeatTicks(divisions, beats, beatType));
  const eighth = Math.max(1, divisions / 2);
  const eighthIndex = Math.floor(onset / eighth + 1e-6);
  let cursor = 0;
  for (let index = 0; index < pattern.length; index++) {
    cursor += pattern[index];
    if (eighthIndex < cursor) return index;
  }
  return pattern.length;
}

function noteheadTop(laid: LaidNote, staffTop: number): number {
  const y = noteY(staffTop, laid.staffPos);
  if (laid.note.dead) return y - DEAD_HALF;
  if (laid.note.harmonic != null) return y - HARMONIC_HALF_H;
  return y - NOTEHEAD_RY;
}

function ledgerTop(laid: LaidNote, staffTop: number): number {
  if (laid.staffPos < 10) return Infinity;
  let top = Infinity;
  for (let pos = 10; pos <= laid.staffPos; pos += 2) top = Math.min(top, noteY(staffTop, pos));
  return top;
}

function eventBeamY(
  measure: LaidMeasure,
  event: LaidEvent,
  staffTop: number,
  beatTicks: number,
  groupOf?: (onset: number) => number,
): number | null {
  for (const group of beamGroups(measure.events, beatTicks, groupOf)) {
    if (!group.some((note) => event.notes.includes(note))) continue;
    const tips = group.map((note) => noteY(staffTop, note.staffPos) - STEM_LEN);
    return Math.min(...tips);
  }
  return null;
}

/** Highest ink at one event column: noteheads, diamonds, ledgers, stems, and beams. */
export function eventNotationTop(event: LaidEvent, staffTop: number, beamY: number | null): number {
  let top = staffTop;
  for (const note of event.notes) {
    top = Math.min(top, noteheadTop(note, staffTop), ledgerTop(note, staffTop));
    if (note.note.dots > 0) {
      const dots = chordRhythmDotYs(staffTop, event.notes);
      const index = event.notes.indexOf(note);
      top = Math.min(top, dots[index] - RHYTHM_DOT_R);
    }
    if (note.note.type !== 'whole' && note.stemUp) {
      top = Math.min(top, noteY(staffTop, note.staffPos) - STEM_LEN);
    }
  }
  if (beamY != null) top = Math.min(top, beamY - BEAM_HALF);
  return top;
}

/** Baseline for a `T.H.` label sitting above the highest ink at this column. */
export function tappedHarmonicLabelY(event: LaidEvent, staffTop: number, beamY: number | null): number {
  return eventNotationTop(event, staffTop, beamY) - TH_CLEARANCE;
}

function techniqueInkTop(
  events: LaidEvent[],
  staffTop: number,
  tabTop: number,
  stringCount: number,
  showNotation: boolean,
  showTab: boolean,
): number {
  let top = Infinity;
  for (let i = 0; i < events.length; i++) {
    for (const laid of events[i].notes) {
      const tech = laid.note.techniques.includes('h') ? 'H' : laid.note.techniques.includes('p') ? 'P' : null;
      if (!tech) continue;
      const next = events.slice(i + 1).find((event) =>
        event.notes.some((other) => other.note.string === laid.note.string && other.note.pitch),
      );
      const target = next?.notes.find((other) => other.note.string === laid.note.string);
      if (!target) continue;
      if (showNotation) {
        const slur = notationHammerSlur(laid, target, staffTop, events[i].notes, next?.notes ?? [target]);
        if (!slur.below) top = Math.min(top, slur.labelY - TECH_ASCENT);
      }
      if (showTab && laid.note.string != null && target.note.string != null) {
        const y1 = tabStringY(tabTop, laid.note.string, stringCount) - 10;
        const y2 = tabStringY(tabTop, target.note.string, stringCount) - 10;
        const slur = tabHammerSlur(laid.x, y1, target.x, y2);
        top = Math.min(top, slur.labelY - TECH_ASCENT);
      }
    }
  }
  return top;
}

export function eventColumnLabels(event: LaidEvent): string[] {
  const labels: string[] = [];
  if (event.notes.some((laid) => laid.note.harmonicKind === 'tapped')) labels.push('T.H.');
  if (event.notes.some((laid) => laid.note.harmonicKind === 'pinch')) labels.push('P.H.');
  if (event.notes.some((laid) => laid.note.techniques.includes('t'))) labels.push('T');
  const hit = event.notes.find((laid) => laid.note.percussive)?.note.percussive;
  if (hit) labels.push(hit);
  return labels;
}

export function eventHasColumnLabel(event: LaidEvent): boolean {
  return eventColumnLabels(event).length > 0;
}

export function eventHasBend(event: LaidEvent): boolean {
  return event.notes.some((laid) => laid.note.techniques.includes('b') || laid.note.bendSemitones != null);
}

export function eventHasVibrato(event: LaidEvent): boolean {
  return event.notes.some((laid) => laid.note.techniques.includes('~'));
}

export function systemHasHammer(measures: LaidMeasure[]): boolean {
  return measures.some((measure) =>
    measure.events.some((event) =>
      event.notes.some((laid) => laid.note.techniques.includes('h') || laid.note.techniques.includes('p')),
    ),
  );
}

export function systemHasPalmMute(measures: LaidMeasure[]): boolean {
  return measures.some((measure) => measure.events.some((event) => event.notes.some((laid) => laid.note.palmMute)));
}

export function systemHasLetRing(measures: LaidMeasure[]): boolean {
  return measures.some((measure) => measure.events.some((event) => event.notes.some((laid) => laid.note.letRing)));
}

/** Highest local ink used as the anchor for above-staff technique marks. */
export function eventMarkAnchor(
  event: LaidEvent,
  staffTop: number,
  tabTop: number,
  stringCount: number,
  showNotation: boolean,
  beamY: number | null,
): number {
  if (showNotation) return eventNotationTop(event, staffTop, beamY);
  let top = tabTop;
  for (const note of event.notes) {
    if (note.note.string == null) continue;
    top = Math.min(top, tabStringY(tabTop, note.note.string, stringCount) - 6.5);
  }
  return top;
}

export interface AboveStaffStack {
  labelY: number;
  bendTop: number;
  vibratoY: number;
  palmMuteY: number;
  letRingY: number;
  top: number;
}

/** Stack labels, bends, vibrato, and span brackets above one event without collisions. */
export function aboveStaffStack(anchor: number, event: LaidEvent, palmMute: boolean, letRing: boolean): AboveStaffStack {
  const labels = eventHasColumnLabel(event);
  const bend = eventHasBend(event);
  const vibrato = eventHasVibrato(event);
  if (!labels && !bend && !vibrato && !palmMute && !letRing) {
    return { labelY: anchor, bendTop: anchor, vibratoY: anchor, palmMuteY: anchor, letRingY: anchor, top: anchor };
  }
  let cursor = anchor - TH_CLEARANCE;
  const labelY = cursor;
  if (labels) {
    const rows = Math.max(1, eventColumnLabels(event).length);
    cursor = labelY - rows * (MARK_LABEL_ASCENT + 1) - MARK_STACK_GAP;
  }
  const bendTop = cursor;
  if (eventHasBend(event)) cursor = bendTop - BEND_HEIGHT;
  const vibratoY = cursor;
  if (eventHasVibrato(event)) cursor = vibratoY - VIBRATO_HEIGHT;
  const palmMuteY = cursor;
  if (palmMute) cursor = palmMuteY - SPAN_MARK_HEIGHT;
  const letRingY = cursor;
  if (letRing) cursor = letRingY - SPAN_MARK_HEIGHT;
  return { labelY, bendTop, vibratoY, palmMuteY, letRingY, top: cursor };
}

function measureNumberZoneRight(measure: LaidMeasure): number {
  const digits = String(measure.measure.number).length;
  return measure.x + 2 + digits * MEASURE_NUMBER_DIGIT + 16;
}

function noteHitsMeasureNumber(note: LaidNote, zoneRight: number, zoneLeft: number): boolean {
  const halfW = note.note.harmonic != null ? HARMONIC_HALF_W + 1 : NOTEHEAD_RX + 1.4;
  const left = Math.min(note.x, note.noteheadX) - halfW - (note.accidental ? 12 : 0);
  const right = Math.max(note.x, note.noteheadX) + halfW + 2;
  return right >= zoneLeft && left <= zoneRight;
}

function notationInkTopNearNumber(
  measure: LaidMeasure,
  staffTop: number,
  beatTicks: number,
  groupOf: (onset: number) => number,
  zoneRight: number,
): number {
  let top = Infinity;
  const zoneLeft = measure.x - 2;
  for (const event of measure.events) {
    const beamY = eventBeamY(measure, event, staffTop, beatTicks, groupOf);
    let hit = false;
    for (const note of event.notes) {
      if (!noteHitsMeasureNumber(note, zoneRight, zoneLeft)) continue;
      hit = true;
      const kind = note.note.dead ? 'dead' : note.note.harmonic != null ? 'harmonic' : 'regular';
      top = Math.min(top, noteY(staffTop, note.staffPos) - noteheadHalfHeight(kind), ledgerTop(note, staffTop));
      if (note.note.dots > 0) {
        const dots = chordRhythmDotYs(staffTop, event.notes);
        top = Math.min(top, dots[event.notes.indexOf(note)] - RHYTHM_DOT_R);
      }
      if (note.accidental) top = Math.min(top, noteY(staffTop, note.staffPos) - 10);
      if (note.note.type !== 'whole' && note.stemUp) {
        top = Math.min(top, noteY(staffTop, note.staffPos) - STEM_LEN);
      }
    }
    if (hit && beamY != null) top = Math.min(top, beamY - BEAM_HALF);
  }
  return top;
}

function tabInkTopNearNumber(
  measure: LaidMeasure,
  tabTop: number,
  stringCount: number,
  zoneRight: number,
): number {
  let top = Infinity;
  const zoneLeft = measure.x - 2;
  for (let i = 0; i < measure.events.length; i++) {
    for (const laid of measure.events[i].notes) {
      if (laid.note.string == null) continue;
      if (laid.x + 8 < zoneLeft || laid.x - 8 > zoneRight) continue;
      top = Math.min(top, tabStringY(tabTop, laid.note.string, stringCount) - 6);
      const tech = laid.note.techniques.includes('h') ? 'H' : laid.note.techniques.includes('p') ? 'P' : null;
      if (!tech) continue;
      const next = measure.events.slice(i + 1).find((event) =>
        event.notes.some((other) => other.note.string === laid.note.string && other.note.pitch),
      );
      const target = next?.notes.find((other) => other.note.string === laid.note.string);
      if (!target || target.note.string == null) continue;
      const slur = tabHammerSlur(
        laid.x,
        tabStringY(tabTop, laid.note.string, stringCount) - 10,
        target.x,
        tabStringY(tabTop, target.note.string, stringCount) - 10,
      );
      top = Math.min(top, slur.labelY - HP_LABEL_ASCENT);
    }
  }
  return top;
}

/** Baseline for a measure number, raised when opening ink would collide with it. */
export function measureNumberY(
  measure: LaidMeasure,
  staffTop: number,
  tabTop: number,
  mode: ScoreViewMode,
  stringCount: number,
  beatTicks: number,
  groupOf?: (onset: number) => number,
): number {
  const anchor = mode === 'tab' ? tabTop : staffTop;
  let baseline = anchor - MEASURE_NUMBER_DROP;
  const zoneRight = measureNumberZoneRight(measure);
  const group = groupOf ?? ((onset: number) => Math.floor(onset / Math.max(1, beatTicks)));
  let ink = Infinity;
  if (mode !== 'tab') {
    ink = Math.min(ink, notationInkTopNearNumber(measure, staffTop, beatTicks, group, zoneRight));
  }
  if (mode !== 'notation') {
    ink = Math.min(ink, tabInkTopNearNumber(measure, tabTop, stringCount, zoneRight));
  }
  if (ink < baseline + MEASURE_NUMBER_DESCENT + MEASURE_NUMBER_CLEAR) {
    baseline = ink - MEASURE_NUMBER_CLEAR - MEASURE_NUMBER_DESCENT;
  }
  return baseline;
}

function systemMinInkY(
  measures: LaidMeasure[],
  score: Score,
  stringCount: number,
  mode: ScoreViewMode,
  staffTop: number,
  tabTop: number,
): number {
  const showNotation = mode !== 'tab';
  const showTab = mode !== 'notation';
  let top = staffTop - MEASURE_NUMBER_ASCENT;
  const palmMute = systemHasPalmMute(measures);
  const letRing = systemHasLetRing(measures);
  for (const measure of measures) {
    const beatTicks = beatTicksOf(score, measure.measure);
    const groupOf = (onset: number) =>
      beamGroupIndex(onset, score.divisions, measure.measure.beats, measure.measure.beatType);
    const numberY = measureNumberY(measure, staffTop, tabTop, mode, stringCount, beatTicks, groupOf);
    top = Math.min(top, numberY - 8.5);
  }
  if (showNotation) {
    top = Math.min(top, staffTop - 4);
    for (const measure of measures) {
      const beatTicks = beatTicksOf(score, measure.measure);
      const groupOf = (onset: number) =>
        beamGroupIndex(onset, score.divisions, measure.measure.beats, measure.measure.beatType);
      for (const event of measure.events) {
        const beamY = eventBeamY(measure, event, staffTop, beatTicks, groupOf);
        top = Math.min(top, eventNotationTop(event, staffTop, beamY));
        if (event.notes.some((note) => note.note.harmonicKind === 'tapped')) {
          top = Math.min(top, tappedHarmonicLabelY(event, staffTop, beamY) - TH_ASCENT);
        }
        const stack = aboveStaffStack(
          eventMarkAnchor(event, staffTop, tabTop, stringCount, true, beamY),
          event,
          palmMute,
          letRing,
        );
        top = Math.min(top, stack.top);
      }
      top = Math.min(top, techniqueInkTop(measure.events, staffTop, tabTop, stringCount, showNotation, showTab));
    }
  } else if (showTab) {
    top = Math.min(top, tabTop - 8);
    for (const measure of measures) {
      top = Math.min(top, techniqueInkTop(measure.events, staffTop, tabTop, stringCount, false, true));
      for (const event of measure.events) {
        for (const note of event.notes) {
          if (note.note.string == null) continue;
          top = Math.min(top, tabStringY(tabTop, note.note.string, stringCount) - 6.5);
        }
        const stack = aboveStaffStack(
          eventMarkAnchor(event, staffTop, tabTop, stringCount, false, null),
          event,
          palmMute,
          letRing,
        );
        top = Math.min(top, stack.top);
      }
    }
  }
  return top;
}

function systemStaffOffset(
  measures: LaidMeasure[],
  score: Score,
  stringCount: number,
  mode: ScoreViewMode,
): number {
  const probeTab = mode === 'tab' ? 0 : STAFF_SPACE * 4 + DEFAULT_TAB_GAP;
  const minInk = systemMinInkY(measures, score, stringCount, mode, 0, probeTab);
  return Math.max(DEFAULT_STAFF_OFFSET, TOP_INK_PAD - minInk);
}

function noteheadBottom(laid: LaidNote, staffTop: number): number {
  const y = noteY(staffTop, laid.staffPos);
  if (laid.note.dead) return y + DEAD_HALF;
  if (laid.note.harmonic != null) return y + HARMONIC_HALF_H;
  return y + NOTEHEAD_RY;
}

function ledgerBottom(laid: LaidNote, staffTop: number): number {
  if (laid.staffPos > -2) return -Infinity;
  let bottom = -Infinity;
  for (let pos = -2; pos >= laid.staffPos; pos -= 2) bottom = Math.max(bottom, noteY(staffTop, pos));
  return bottom;
}

function accidentalCenterGap(kind: string | null): number {
  if (kind === 'double-flat') return 15;
  if (kind === 'sharp' || kind === 'double-sharp') return 12;
  return 11;
}

function restBottom(staffTop: number, type: string): number {
  const mid = staffTop + STAFF_SPACE * 2;
  if (type === 'whole') return staffTop + STAFF_SPACE + 5;
  if (type === 'half') return staffTop + STAFF_SPACE * 2 + 1;
  if (type === 'quarter') return mid + 13.6;
  if (type === 'eighth') return mid + 9.2;
  return mid + 18.2;
}

function hammerSlurBottom(events: LaidEvent[], staffTop: number): number {
  let bottom = -Infinity;
  for (let i = 0; i < events.length; i++) {
    for (const laid of events[i].notes) {
      const tech = laid.note.techniques.includes('h') ? 'H' : laid.note.techniques.includes('p') ? 'P' : null;
      if (!tech) continue;
      const next = events.slice(i + 1).find((event) =>
        event.notes.some((other) => other.note.string === laid.note.string && other.note.pitch),
      );
      const target = next?.notes.find((other) => other.note.string === laid.note.string);
      if (!target) continue;
      const slur = notationHammerSlur(laid, target, staffTop, events[i].notes, next?.notes ?? [target]);
      if (slur.below) bottom = Math.max(bottom, slur.labelY + HP_LABEL_DESCENT);
    }
  }
  return bottom;
}

/** Lowest notation ink on one event: noteheads, ledgers, downward stems, rests, and accidentals. */
export function eventNotationBottom(event: LaidEvent, staffTop: number): number {
  let bottom = staffTop + STAFF_SPACE * 4;
  if (event.rest && event.notes.length === 0) {
    bottom = Math.max(bottom, restBottom(staffTop, event.rest.type));
  }
  for (const stem of chordStems(event.notes)) {
    const ys = stem.notes.map((note) => noteY(staffTop, note.staffPos));
    if (stem.notes[0]?.note.type !== 'whole' && !stem.stemUp) {
      bottom = Math.max(bottom, Math.max(...ys) + STEM_LEN);
    }
    for (const note of stem.notes) {
      bottom = Math.max(bottom, noteheadBottom(note, staffTop), ledgerBottom(note, staffTop));
      if (note.accidental) bottom = Math.max(bottom, noteY(staffTop, note.staffPos) + ACCIDENTAL_DESCENT + 3);
      if (note.note.dots > 0) {
        const dots = chordRhythmDotYs(staffTop, stem.notes);
        const index = stem.notes.indexOf(note);
        bottom = Math.max(bottom, dots[index] + RHYTHM_DOT_R);
      }
    }
  }
  return bottom;
}

/** Lowest drawn notation y for a system, including the octave-8 clef mark. */
export function notationInkBottom(
  measures: LaidMeasure[],
  staffTop: number,
  showClef = measures.some((measure) => measure.showClef),
): number {
  let bottom = staffTop + STAFF_SPACE * 4;
  if (showClef) bottom = Math.max(bottom, staffTop + STAFF_SPACE * 4 + CLEF_OCTAVE_BASELINE + CLEF_OCTAVE_DESCENT);
  for (const measure of measures) {
    for (const event of measure.events) {
      bottom = Math.max(bottom, eventNotationBottom(event, staffTop));
    }
    bottom = Math.max(bottom, hammerSlurBottom(measure.events, staffTop));
  }
  return bottom;
}

function systemTabOffset(measures: LaidMeasure[], staffOffset: number, mode: ScoreViewMode): number {
  if (mode === 'tab') return staffOffset;
  const defaultTab = staffOffset + STAFF_SPACE * 4 + DEFAULT_TAB_GAP;
  if (mode !== 'both') return defaultTab;
  const lowest = notationInkBottom(measures, staffOffset);
  const needed = systemHasHammer(measures)
    ? Math.max(NOTATION_TAB_CLEARANCE, TAB_HAMMER_ABOVE)
    : NOTATION_TAB_CLEARANCE;
  return Math.max(defaultTab, lowest + needed);
}

export function noteY(staffTop: number, staffPos: number): number {
  return staffTop + STAFF_SPACE * 4 - staffPos * (STAFF_SPACE / 2);
}

/** True when the staff position sits on a line rather than in a space. */
export function staffPosOnLine(staffPos: number): boolean {
  return staffPos % 2 === 0;
}

/**
 * Augmentation-dot center. Notes in a space keep the dot in that space;
 * notes on a line lift the dot into the space above.
 */
export function rhythmDotY(staffTop: number, staffPos: number): number {
  const y = noteY(staffTop, staffPos);
  return staffPosOnLine(staffPos) ? y - STAFF_SPACE / 2 : y;
}

/**
 * Dot y values for a chord. Seconds can park two dots in the same space;
 * the lower note then drops its dot into the space below.
 */
export function chordRhythmDotYs(staffTop: number, notes: { staffPos: number }[]): number[] {
  const ys = notes.map((note) => rhythmDotY(staffTop, note.staffPos));
  const order = notes
    .map((note, index) => ({ index, staffPos: note.staffPos }))
    .sort((a, b) => a.staffPos - b.staffPos || a.index - b.index);
  for (let i = 1; i < order.length; i++) {
    const lower = order[i - 1];
    const upper = order[i];
    if (Math.abs(ys[upper.index] - ys[lower.index]) >= RHYTHM_DOT_R * 2) continue;
    ys[lower.index] = noteY(staffTop, lower.staffPos) + STAFF_SPACE / 2;
  }
  return ys;
}

/** Shared dot column to the right of the rightmost notehead, including displaced seconds. */
export function chordRhythmDotX(notes: { x: number; noteheadX: number }[]): number {
  const right = Math.max(...notes.map((note) => Math.max(note.x, note.noteheadX)));
  return right + RHYTHM_DOT_GAP;
}

export function tabStringY(tabTop: number, stringIndex: number, stringCount: number): number {
  const fromTop = stringCount - 1 - stringIndex;
  return tabTop + fromTop * TAB_SPACE;
}

function beamLevel(type: string): number {
  return durationBeamLevel(type);
}

export interface HammerSlur {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  labelY: number;
  below: boolean;
}

function chordSideY(notes: LaidNote[], staffTop: number, below: boolean): number {
  let y = below ? -Infinity : Infinity;
  for (const laid of notes) {
    if (below) y = Math.max(y, noteheadBottom(laid, staffTop), ledgerBottom(laid, staffTop));
    else y = Math.min(y, noteheadTop(laid, staffTop), ledgerTop(laid, staffTop));
  }
  return Number.isFinite(y) ? y : staffTop;
}

function hpLabelHitsLine(baseline: number, line: number): boolean {
  const top = baseline - HP_LABEL_ASCENT;
  const bot = baseline + HP_LABEL_DESCENT;
  return bot >= line - HP_LABEL_LINE_PAD && top <= line + HP_LABEL_LINE_PAD;
}

const SLUR_LINE_PAD = 2.6;

function slurBandHitsLine(top: number, bot: number, line: number): boolean {
  return bot >= line - SLUR_LINE_PAD && top <= line + SLUR_LINE_PAD;
}

function chordLedgerLines(notes: LaidNote[], staffTop: number): number[] {
  const lines: number[] = [];
  for (const laid of notes) {
    if (laid.staffPos <= -2) {
      for (let pos = -2; pos >= laid.staffPos; pos -= 2) lines.push(noteY(staffTop, pos));
    }
    if (laid.staffPos >= 10) {
      for (let pos = 10; pos <= laid.staffPos; pos += 2) lines.push(noteY(staffTop, pos));
    }
  }
  return lines;
}

/** Place an H/P slur on the notehead side so it never sits under a stem-up beam. */
export function notationHammerSlur(
  start: LaidNote,
  end: LaidNote,
  staffTop: number,
  startNotes: LaidNote[] = [start],
  endNotes: LaidNote[] = [end],
): HammerSlur {
  const below = start.stemUp || end.stemUp;
  const gap = HP_NOTEHEAD_GAP - NOTEHEAD_RY;
  let side = below
    ? Math.max(chordSideY(startNotes, staffTop, true), chordSideY(endNotes, staffTop, true)) + gap
    : Math.min(chordSideY(startNotes, staffTop, false), chordSideY(endNotes, staffTop, false)) - gap;
  const midX = (start.noteheadX + end.noteheadX) / 2;
  const lines = [0, 1, 2, 3, 4]
    .map((index) => staffTop + index * STAFF_SPACE)
    .concat(chordLedgerLines([...startNotes, ...endNotes], staffTop));

  const place = (sideY: number) => {
    const midY = below ? sideY + HP_SLUR_BULGE : sideY - HP_SLUR_BULGE;
    const labelY = below ? midY + HP_LABEL_DROP : midY - 1;
    return { y1: sideY, y2: sideY, midY, labelY };
  };

  let placed = place(side);
  for (let pass = 0; pass < 16; pass++) {
    const top = Math.min(placed.y1, placed.y2, placed.midY);
    const bot = Math.max(placed.y1, placed.y2, placed.midY);
    let shift = 0;
    for (const line of lines) {
      if (slurBandHitsLine(top, bot, line)) {
        shift = below
          ? Math.max(shift, line + SLUR_LINE_PAD - top + 0.2)
          : Math.min(shift, line - SLUR_LINE_PAD - bot - 0.2);
      }
      if (hpLabelHitsLine(placed.labelY, line)) {
        shift = below
          ? Math.max(shift, line + HP_LABEL_LINE_PAD + HP_LABEL_ASCENT + 0.2 - placed.labelY)
          : Math.min(shift, line - HP_LABEL_LINE_PAD - HP_LABEL_DESCENT - 0.2 - placed.labelY);
      }
    }
    if (Math.abs(shift) < 0.01) break;
    side += shift;
    placed = place(side);
  }

  return {
    x1: start.noteheadX,
    y1: placed.y1,
    x2: end.noteheadX,
    y2: placed.y2,
    midX,
    midY: placed.midY,
    labelY: placed.labelY,
    below,
  };
}

export function tabHammerSlur(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): HammerSlur {
  const midX = (x1 + x2) / 2;
  const midY = Math.min(y1, y2) - 6;
  return { x1, y1, x2, y2, midX, midY, labelY: midY - 1, below: false };
}

export interface EventRhythm {
  type: string;
  dots: number;
  rest: boolean;
}

/** Rhythm of a tab column: rest, or the shortest sounding value at that onset. */
export function eventRhythm(event: LaidEvent): EventRhythm {
  if (event.rest && event.notes.length === 0) {
    return { type: event.rest.type, dots: event.rest.dots, rest: true };
  }
  const source = event.notes[0]?.note ?? event.rest;
  if (!source) return { type: 'quarter', dots: 0, rest: false };
  let chosen = source;
  for (const laid of event.notes) {
    if (laid.note.duration < chosen.duration) chosen = laid.note;
  }
  return { type: chosen.type, dots: chosen.dots, rest: false };
}

export function tabRhythmTop(tabTop: number, stringCount: number): number {
  return tabTop + TAB_SPACE * Math.max(stringCount - 1, 1) + TAB_RHYTHM_GAP;
}

/** Group consecutive beamable tab events by beat for stems drawn under the tab staff. */
export function tabBeamGroups(
  events: LaidEvent[],
  beatTicks: number,
  groupOf?: (onset: number) => number,
): LaidEvent[][] {
  const groups: LaidEvent[][] = [];
  let current: LaidEvent[] = [];
  let currentBeat = -1;
  const beatOf = groupOf ?? ((onset: number) => Math.floor(onset / Math.max(1, beatTicks)));
  const flush = () => {
    if (current.length >= 2) groups.push(current);
    current = [];
    currentBeat = -1;
  };
  for (const event of events) {
    const rhythm = eventRhythm(event);
    const beat = beatOf(event.onset);
    const beamable = !rhythm.rest && (rhythm.type === 'eighth' || rhythm.type === '16th' || rhythm.type === '32nd');
    if (!beamable) {
      flush();
      continue;
    }
    if (current.length && beat !== currentBeat) flush();
    currentBeat = beat;
    current.push(event);
  }
  flush();
  return groups;
}

/** Group stem-up eighths and sixteenths by beat so beams follow classical barring. */
export function beamGroups(
  events: LaidEvent[],
  beatTicks: number,
  groupOf?: (onset: number) => number,
): LaidNote[][] {
  const groups: LaidNote[][] = [];
  let current: LaidNote[] = [];
  let currentBeat = -1;
  const beatOf = groupOf ?? ((onset: number) => Math.floor(onset / Math.max(1, beatTicks)));
  const flush = () => {
    if (current.length >= 2) groups.push(current);
    current = [];
    currentBeat = -1;
  };
  for (const event of events) {
    const beat = beatOf(event.onset);
    const beamable = event.notes.filter((note) => note.stemUp && beamLevel(note.note.type) > 0);
    if (!beamable.length) {
      // A held bass note on its own stem must not break the upper-voice beam.
      const breaksBeam = Boolean(event.rest) || event.notes.some((note) => note.stemUp);
      if (breaksBeam) flush();
      continue;
    }
    if (current.length && beat !== currentBeat) flush();
    currentBeat = beat;
    current.push(...beamable);
  }
  flush();
  return groups;
}
