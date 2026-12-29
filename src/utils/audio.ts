// Tone.js is large (~300kB). Import it lazily on first playback so it lands in
// its own chunk and never weighs down the initial page load.
import type * as ToneNS from 'tone';
import { clampTempo } from './tempo';
import type { Instrument } from './notes';

let Tone: typeof ToneNS | null = null;
let synth: ToneNS.PolySynth | null = null;
let bassSynth: ToneNS.PolySynth | null = null;
let click: ToneNS.Synth | null = null;
let playbackInstrument: Instrument = 'guitar';

/** Guitar vs bass playback. Bass uses a warmer partial set so B0/E1 stay audible. */
export function setPlaybackInstrument(instrument: Instrument): void {
  playbackInstrument = instrument;
}

function activeSynth(): ToneNS.PolySynth {
  return playbackInstrument === 'bass' ? bassSynth! : synth!;
}

/**
 * A short woodblock. The accent is the higher pitch so a phone speaker can
 * actually move air; the old C2/G1 membrane click sat under the noise floor.
 */
export const METRONOME_CLICK = {
  accent: 'C5',
  weak: 'G4',
  duration: '64n',
  volume: -6,
  envelope: { attack: 0.001, decay: 0.045, sustain: 0, release: 0.02 },
} as const;

/** Shown when the audio context or the Tone chunk cannot start. */
export function audioStartMessage(): string {
  return 'Audio could not start. Allow sound for this page, or reload if you are offline.';
}

/** Lazily load + start the audio context (must be called from a user gesture) and build instruments. */
export async function ensureAudio(): Promise<void> {
  if (!Tone) {
    Tone = await import('tone');
  }
  // The browser can suspend the context after the first gesture (tab hidden,
  // another app took audio, iOS interruption). Resume whenever it is not running.
  if (Tone.getContext().state !== 'running') {
    await Tone.start();
  }
  if (!synth) {
    // A short attack, a decaying sustain, and a falling harmonic series: a
    // plucked string rather than a buzzing organ.
    synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'custom', partials: [1, 0.55, 0.3, 0.16, 0.08, 0.04] },
      envelope: { attack: 0.004, decay: 0.45, sustain: 0.12, release: 1.15 },
      volume: -10,
    }).toDestination();
  }
  if (!bassSynth) {
    // Stronger 2nd and 3rd harmonics so B0 (30.87 Hz) and E1 (41.2 Hz) stay
    // audible on laptop speakers. Volume stays conservative to avoid clipping.
    bassSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'custom', partials: [1, 0.78, 0.5, 0.22, 0.1, 0.04] },
      envelope: { attack: 0.008, decay: 0.72, sustain: 0.2, release: 1.35 },
      volume: -8,
    }).toDestination();
  }
  if (!click) {
    click = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { ...METRONOME_CLICK.envelope },
      volume: METRONOME_CLICK.volume,
    }).toDestination();
  }
}

/**
 * Pending playback timers. We trigger each note from a setTimeout (rather than
 * pre-scheduling far ahead on Tone's clock) so that stopAll can cancel anything
 * that hasn't sounded yet — otherwise notes scheduled ahead keep playing after
 * "stop" and rapid presses stack on top of each other.
 */
let timers: ReturnType<typeof setTimeout>[] = [];
// Bumped by stopAll so a play call that is still awaiting the audio context
// does not sound after the user has already stopped.
let playbackEpoch = 0;

function later(ms: number, fn: () => void): void {
  // A due callback runs now. setTimeout(0) would miss the gesture and, under a
  // frozen clock, would never flush at the timestamp it was queued.
  if (ms <= 0) {
    fn();
    return;
  }
  const id = setTimeout(() => {
    timers = timers.filter((timer) => timer !== id);
    fn();
  }, ms);
  timers.push(id);
}

/** One metronome click. The downbeat is the higher, brighter pitch. */
export async function playMetronomeClick(accent: boolean): Promise<void> {
  await ensureAudio();
  click!.triggerAttackRelease(
    accent ? METRONOME_CLICK.accent : METRONOME_CLICK.weak,
    METRONOME_CLICK.duration,
    Tone!.now() + 0.005,
  );
}

/** Stop all sound and cancel any not-yet-sounded notes / callbacks. */
export function stopAll(): void {
  playbackEpoch++;
  timers.forEach(clearTimeout);
  timers = [];
  synth?.releaseAll();
  bassSynth?.releaseAll();
}

/** Rough MIDI number so a strum can be ordered low to high without pulling in tonal. */
function midiOfName(note: string): number {
  const match = note.match(/^([A-G])([#b]{0,2})(-?\d+)$/);
  if (!match) return 0;
  const pitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]] ?? 0;
  // '#' / 'b' are ±1; '##' / 'bb' are ±2. A mixed pair cancels.
  const accidental = [...match[2]].reduce((offset, mark) => offset + (mark === '#' ? 1 : -1), 0);
  return (Number(match[3]) + 1) * 12 + pitch + accidental;
}

/** Delay between strings in a downstroke, inside the 22–30ms guitar range. */
const STRUM_MS = 26;

function strumNotes(notes: string[], duration: string | number, epoch: number): void {
  const ordered = [...notes].sort((a, b) => midiOfName(a) - midiOfName(b));
  ordered.forEach((note, i) => {
    later(i * STRUM_MS, () => {
      if (epoch !== playbackEpoch) return;
      activeSynth().triggerAttackRelease(note, duration, Tone!.now() + 0.01);
    });
  });
}

/** Play a chord as a low-to-high strum. Layers on top of anything already ringing — call stopAll first if you don't want that. */
export async function playChord(notes: string[], duration = '1n'): Promise<void> {
  if (!notes.length) return;
  const epoch = playbackEpoch;
  await ensureAudio();
  if (epoch !== playbackEpoch) return;
  strumNotes(notes, duration, epoch);
}

/** Play notes one after another (scale / arpeggio). Cancels any current playback first. */
export async function playSequence(notes: string[], noteSeconds = 0.32): Promise<void> {
  if (!notes.length) return;
  // Claim this playback before the audio context can suspend the await.
  // A stop (or a newer play) during that await bumps the epoch and this call bails.
  stopAll();
  const epoch = playbackEpoch;
  await ensureAudio();
  if (epoch !== playbackEpoch) return;
  const ms = noteSeconds * 1000;
  notes.forEach((n, i) => {
    later(i * ms, () => {
      if (epoch !== playbackEpoch) return;
      activeSynth().triggerAttackRelease(n, noteSeconds * 0.9, Tone!.now() + 0.01);
    });
  });
}

export interface ProgressionStep {
  /** Notes with octave for this chord. */
  notes: string[];
  /** When set, each beat plays this single note instead of strumming `notes`. */
  beats?: string[];
}

export interface PlayProgressionOptions {
  bpm?: number;
  /** Read on each beat so a tempo change updates the next interval without restarting. */
  getBpm?: () => number;
  beatsPerChord?: number;
  /** Repeat until stopAll() instead of ending after one pass. */
  loop?: boolean;
  /** Read when a cycle ends so a mid-play toggle applies to the next cycle. */
  getLoop?: () => boolean;
  /** Called with the current chord index as it plays, then -1 when a non-looping pass finishes. */
  onStep?: (index: number) => void;
}

/**
 * Play a chord progression with a metronome click on every beat.
 * stopAll() cancels anything that has not sounded yet.
 */
export async function playProgression(
  steps: ProgressionStep[],
  options: PlayProgressionOptions = {},
): Promise<void> {
  if (!steps.length) return;
  // Same epoch rule as playSequence: stop first, then bail if a newer stop landed
  // while the context was resuming. Looping stays inside this call so Tone is not restarted.
  stopAll();
  const epoch = playbackEpoch;
  await ensureAudio();
  if (epoch !== playbackEpoch) return;

  const beatsPerChord = Math.max(1, options.beatsPerChord ?? 4);
  const { onStep } = options;
  const readBpm = () => clampTempo(options.getBpm?.() ?? options.bpm ?? 90);
  const readLoop = () => options.getLoop?.() ?? options.loop ?? false;
  const alive = () => epoch === playbackEpoch;

  // One beat at a time. Tempo is read when the beat is scheduled onward, and
  // loop is read at the cycle boundary so a mid-play toggle waits for the next pass.
  const scheduleBeat = (chordIndex: number, beat: number, when: number) => {
    later(when - performance.now(), () => {
      if (!alive()) return;
      const bpm = readBpm();
      const beatMs = 60000 / bpm;
      const step = steps[chordIndex];
      if (step?.beats?.length) {
        const note = step.beats[beat] ?? step.beats[step.beats.length - 1];
        if (note) {
          activeSynth().triggerAttackRelease(note, beatsPerChord * (60 / bpm) * 0.9, Tone!.now() + 0.01);
        }
        if (beat === 0) onStep?.(chordIndex);
      } else if (beat === 0 && step) {
        if (step.notes.length) {
          strumNotes(step.notes, beatsPerChord * (60 / bpm) * 0.95, epoch);
        }
        onStep?.(chordIndex);
      }
      click!.triggerAttackRelease(
        beat === 0 ? METRONOME_CLICK.accent : METRONOME_CLICK.weak,
        METRONOME_CLICK.duration,
        Tone!.now() + 0.01,
      );
      if (!alive()) return;
      const grid = when + beatMs;
      const lag = performance.now() - grid;
      const nextWhen = lag > beatMs ? performance.now() + beatMs : grid;
      if (beat + 1 < beatsPerChord) {
        scheduleBeat(chordIndex, beat + 1, nextWhen);
        return;
      }
      if (chordIndex + 1 < steps.length) {
        scheduleBeat(chordIndex + 1, 0, nextWhen);
        return;
      }
      later(nextWhen - performance.now(), () => {
        if (!alive()) return;
        if (readLoop()) scheduleBeat(0, 0, performance.now());
        else onStep?.(-1);
      });
    });
  };

  scheduleBeat(0, 0, performance.now());
}

export interface TimedChord {
  /** Notes with octave for this attack. Empty means a rest. */
  notes: string[];
  /** Duration in quarter notes. */
  quarters: number;
}

export interface PlayTimedChordsOptions {
  bpm?: number;
  getBpm?: () => number;
  onEvent?: (index: number) => void;
}

/**
 * Play a sequence of chords or single notes with independent durations.
 * stopAll() cancels anything that has not sounded yet.
 */
export async function playTimedChords(
  events: TimedChord[],
  options: PlayTimedChordsOptions = {},
): Promise<void> {
  if (!events.length) return;
  stopAll();
  const epoch = playbackEpoch;
  await ensureAudio();
  if (epoch !== playbackEpoch) return;

  const readBpm = () => clampTempo(options.getBpm?.() ?? options.bpm ?? 90);
  const alive = () => epoch === playbackEpoch;

  const schedule = (index: number, when: number) => {
    later(when - performance.now(), () => {
      if (!alive()) return;
      const event = events[index];
      if (!event) {
        options.onEvent?.(-1);
        return;
      }
      const bpm = readBpm();
      const seconds = Math.max(0.05, event.quarters * (60 / bpm));
      if (event.notes.length === 1) {
        activeSynth().triggerAttackRelease(event.notes[0], seconds * 0.92, Tone!.now() + 0.01);
      } else if (event.notes.length > 1) {
        strumNotes(event.notes, seconds * 0.92, epoch);
      }
      options.onEvent?.(index);
      if (index + 1 < events.length) schedule(index + 1, when + seconds * 1000);
      else {
        later(seconds * 1000, () => {
          if (alive()) options.onEvent?.(-1);
        });
      }
    });
  };

  schedule(0, performance.now());
}
