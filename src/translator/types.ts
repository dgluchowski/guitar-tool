/** Shared score model for the tab ↔ notation translator. */

export type Accidental = 'sharp' | 'flat' | 'natural' | 'double-sharp' | 'double-flat';

export type NoteType =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | '16th'
  | '32nd'
  | '64th';

export type Technique = 'h' | 'p' | '/' | '\\' | 'b' | '~' | 'x' | 't';

export type PositionPref = 'auto' | 'open' | 'mid';

export type HarmonicKind = 'natural' | 'tapped' | 'pinch';

/** Right-hand percussion written above a tab column. */
export type PercussiveHit = 'S' | 'Th' | 'Pop';

export interface ScorePitch {
  /** MIDI note number of the sounding pitch. */
  midi: number;
  step: string;
  alter: number;
  octave: number;
}

export interface ScoreNote {
  rest: boolean;
  pitch: ScorePitch | null;
  /** Duration in MusicXML divisions. */
  duration: number;
  type: NoteType;
  dots: number;
  voice: number;
  /** True when this note sounds with the previous note. */
  chord: boolean;
  onset: number;
  /** 0 = lowest string, matching guitar-tool tunings. */
  string: number | null;
  fret: number | null;
  techniques: Technique[];
  unplayable: boolean;
  tieStart: boolean;
  tieStop: boolean;
  /** Muted / dead note (`x` in tab, x-notehead in notation). */
  dead: boolean;
  /** Harmonic node fret written as `<7>` / `<12>` / `5<17>`, or null. */
  harmonic: number | null;
  /** Natural vs tapped/artificial harmonic. */
  harmonicKind: HarmonicKind | null;
  /** Left-hand fret for a tapped harmonic (`5` in `5<17>`), or null. */
  tapFret: number | null;
  /** Ghost / parenthesized note (`(5)` in tab, parentheses on the notehead). */
  ghost: boolean;
  /** Bend distance in semitones (`7b8` = 1, `7b9` / `7b` = 2). Null when the note is not bent. */
  bendSemitones: number | null;
  /** True when a bend returns toward the starting fret (`7b9r7`). */
  bendRelease: boolean;
  /** Palm-muted (`P.M.` / `PM`). */
  palmMute: boolean;
  /** Let ring. */
  letRing: boolean;
  /** Slap, thump, or pop marker above the column. */
  percussive: PercussiveHit | null;
}

/** Default technique flags for a newly constructed note. */
export function emptyNoteTechniques(): Pick<
  ScoreNote,
  'ghost' | 'bendSemitones' | 'bendRelease' | 'palmMute' | 'letRing' | 'percussive'
> {
  return {
    ghost: false,
    bendSemitones: null,
    bendRelease: false,
    palmMute: false,
    letRing: false,
    percussive: null,
  };
}

/** Concise bend interval text: `½`, `full`, `1½`. */
export function bendIntervalLabel(semitones: number): string {
  if (semitones === 1) return '½';
  if (semitones === 2) return 'full';
  if (semitones === 3) return '1½';
  if (semitones > 0 && semitones % 2 === 0) return String(semitones / 2);
  if (semitones > 0) return `${Math.floor(semitones / 2)}½`;
  return 'full';
}

export interface ScoreMeasure {
  number: number;
  notes: ScoreNote[];
  beats: number;
  beatType: number;
}

export interface MidiTrackInfo {
  index: number;
  name: string;
  noteCount: number;
}

export interface Score {
  title: string;
  composer: string;
  divisions: number;
  keyFifths: number;
  beats: number;
  beatType: number;
  tempo: number;
  measures: ScoreMeasure[];
  sourceTuning: string[] | null;
  warnings: string[];
  midiTracks?: MidiTrackInfo[];
  selectedMidiTrack?: number;
}

export interface TranslateFailure {
  ok: false;
  error: string;
}

export interface TranslateSuccess {
  ok: true;
  score: Score;
}

export type TranslateResult = TranslateSuccess | TranslateFailure;

export const DEFAULT_DIVISIONS = 480;
/** Translator fret range. High-register guitar parts routinely use frets 16–24. */
export const MAX_FRETS = 24;

export function translatorMaxFret(requested?: number, scoreMax = 0): number {
  return Math.max(requested ?? MAX_FRETS, MAX_FRETS, scoreMax);
}

export function highestScoreFret(score: {
  measures: { notes: { fret: number | null; harmonic: number | null; tapFret?: number | null }[] }[];
}): number {
  let highest = 0;
  for (const measure of score.measures) {
    for (const note of measure.notes) {
      if (note.fret != null) highest = Math.max(highest, note.fret);
      if (note.harmonic != null) highest = Math.max(highest, note.harmonic);
      if (note.tapFret != null) highest = Math.max(highest, note.tapFret);
    }
  }
  return highest;
}
