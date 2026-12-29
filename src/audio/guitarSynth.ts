/* Guitar synthesis fallback and phrasing helpers, ported from tabkit.
   Recorded playback lives in guitarEngine.ts. */

import type { GuitarNote } from './types';

const GUITAR_RELEASE = 0.04;
const GUITAR_CHOKE = 0.028;
const GUITAR_LEGATO_GAP = 0.09;

export function guitarRandom(seed: number) {
  let state = (Number(seed) || 1) >>> 0;
  if (!state) state = 1;
  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function guitarClamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}

export function guitarHz(midi: number) {
  return 440 * (2 ** ((Number(midi) - 69) / 12));
}

function guitarSemitoneRatio(semitones: number) {
  return 2 ** (Number(semitones) / 12);
}

export function guitarHas(note: GuitarNote | null | undefined, kind: string) {
  const kinds = note && note.techniques;
  if (!kinds) return false;
  for (let index = 0; index < kinds.length; index += 1) {
    if (kinds[index] === kind) return true;
  }
  return false;
}

export function guitarColorOf(note: GuitarNote | null | undefined) {
  if (!note) return "pluck";
  if (note.color) return note.color;
  if (note.dead || guitarHas(note, "dead-note")) return "thud";
  if (guitarHas(note, "ghost-note")) return "ghost";
  if (guitarHas(note, "palm-mute")) return "damped";
  if (note.harmonic_type || guitarHas(note, "harmonic")) return "harmonic";
  if (guitarHas(note, "hammer-on") || guitarHas(note, "pull-off") || guitarHas(note, "legato") || guitarHas(note, "tap")) {
    return "legato";
  }
  return "pluck";
}

export function guitarLevel(note: GuitarNote | null | undefined, color: string) {
  const rawVelocity = note && note.velocity;
  const velocity = rawVelocity == null || rawVelocity === "" ? NaN : Number(rawVelocity);
  const fromVelocity = Number.isFinite(velocity) ? guitarClamp(velocity / 127, 0.25, 1) : 1;
  const accent = guitarHas(note, "accent") ? 1.22 : 1;
  const levels: Record<string, number> = {
    pluck: 0.2,
    harmonic: 0.15,
    damped: 0.14,
    ghost: 0.055,
    legato: 0.11,
    thud: 0.16,
  };
  let level = (levels[color] || levels.pluck) * fromVelocity * accent;
  if (guitarHas(note, "slap") || guitarHas(note, "pop") || guitarHas(note, "thump")) level *= 1.18;
  if (guitarHas(note, "sweep")) level *= 0.86;
  const gain = Number(note && note.gain);
  if (Number.isFinite(gain) && gain > 0) level *= gain;
  return level;
}

function guitarBendAmount(note: GuitarNote | null | undefined) {
  const stored = Number(note && note.bend_amount);
  if (Number.isFinite(stored) && stored !== 0) return stored;
  if (guitarHas(note, "bend") || guitarHas(note, "release") || guitarHas(note, "whammy")) return 1;
  return 0;
}

function guitarSmoothstep(ratio: number) {
  const x = guitarClamp(ratio, 0, 1);
  return x * x * (3 - 2 * x);
}

export function guitarPitchAt(note: GuitarNote, time: number, duration: number) {
  const base = Math.max(40, Number(note.hz) || 110);
  let hz = base;
  const span = Math.max(0.03, duration);
  const slideMode = note.slide_mode;
  const direction = note.slide_direction;
  if (slideMode === "to" && note.slide_to_hz) {
    const hold = Math.min(0.045, span * 0.22);
    if (time > hold) {
      const ratio = guitarClamp((time - hold) / Math.max(0.02, span - hold), 0, 1);
      hz = base + (Number(note.slide_to_hz) - base) * guitarSmoothstep(ratio);
    }
  } else if (slideMode === "in" || slideMode === "in-out") {
    const into = Math.min(0.09, span * 0.28);
    if (time < into) {
      const start = direction === "down" ? base * guitarSemitoneRatio(2.4) : base * guitarSemitoneRatio(-2.4);
      const ratio = guitarClamp(time / into, 0, 1);
      hz = start + (base - start) * guitarSmoothstep(ratio);
    }
  }
  if (slideMode === "out" || slideMode === "in-out") {
    const out = Math.min(0.1, span * 0.3);
    if (time > span - out) {
      const ratio = guitarClamp((time - (span - out)) / out, 0, 1);
      const dest = direction === "down" ? hz * guitarSemitoneRatio(-2.6) : hz * guitarSemitoneRatio(2.6);
      hz += (dest - hz) * guitarSmoothstep(ratio);
    }
  }
  const bend = guitarBendAmount(note);
  if (bend) {
    const rising = guitarHas(note, "bend") || guitarHas(note, "whammy");
    const falling = guitarHas(note, "release");
    let amount = 0;
    if (rising && falling) {
      if (time < span * 0.38) amount = bend * guitarSmoothstep(time / Math.max(0.04, span * 0.38));
      else if (time < span * 0.62) amount = bend;
      else amount = bend * (1 - guitarSmoothstep((time - span * 0.62) / Math.max(0.04, span * 0.38)));
    } else if (falling && !rising) {
      amount = bend * (1 - guitarSmoothstep(time / Math.max(0.05, span * 0.7)));
    } else if (rising) {
      amount = bend * guitarSmoothstep((time - span * 0.08) / Math.max(0.05, span * 0.42));
    }
    if (guitarHas(note, "whammy") && !guitarHas(note, "bend")) {
      amount = bend * Math.sin(Math.PI * guitarClamp(time / span, 0, 1));
    }
    hz *= guitarSemitoneRatio(amount);
  }
  if (guitarHas(note, "vibrato") && time > 0.09) {
    const depth = 0.11 * guitarSmoothstep((time - 0.09) / 0.16);
    hz *= guitarSemitoneRatio(depth * Math.sin(2 * Math.PI * 4.2 * time));
  }
  if (note.trill_hz && guitarHas(note, "trill")) {
    const cycle = Math.floor(time / 0.07);
    const local = time - cycle * 0.07;
    const target = cycle % 2 === 1 ? Number(note.trill_hz) || hz : hz;
    const previous = cycle % 2 === 1 ? hz : Number(note.trill_hz) || hz;
    if (cycle === 0) hz = target;
    else hz = previous + (target - previous) * guitarSmoothstep(local / 0.012);
  }
  return guitarClamp(hz, 40, 4200);
}

export function guitarNoteTime(note: GuitarNote | null | undefined) {
  if (note && note.time != null && Number.isFinite(Number(note.time))) return Number(note.time);
  return Number(note && note.onset) || 0;
}

export function guitarNoteDuration(note: GuitarNote | null | undefined) {
  if (note && note.duration != null && Number.isFinite(Number(note.duration))) {
    return Math.max(0.02, Number(note.duration));
  }
  return Math.max(0.02, Number(note && note.quarters) || 0.2);
}

function guitarIsMuted(note: GuitarNote | null | undefined) {
  const color = guitarColorOf(note);
  return color === "damped" || color === "ghost" || color === "thud" || guitarHas(note, "staccato");
}

function guitarLetsRing(note: GuitarNote | null | undefined) {
  if (!note || guitarIsMuted(note)) return false;
  return true;
}

export function guitarFullSustain(note: GuitarNote | null | undefined) {
  if (!note || guitarIsMuted(note)) return false;
  if (guitarHas(note, "let-ring")) return true;
  if (note.strum || note.chord) return true;
  return false;
}

export function guitarRingSeconds(note: GuitarNote | null | undefined, tone?: string) {
  if (!guitarLetsRing(note)) {
    if (guitarHas(note, "staccato")) return 0.05;
    const color = guitarColorOf(note);
    if (color === "ghost") return 0.03;
    if (color === "damped" || color === "thud") return GUITAR_RELEASE;
    return GUITAR_RELEASE;
  }
  if (guitarFullSustain(note)) {
    const string = Number(note && note.string) || 3;
    if (string >= 5) return 1.85;
    if (string === 4) return 1.55;
    if (string === 3) return 1.35;
    return 1.15;
  }
  const duration = guitarNoteDuration(note);
  let tail = guitarClamp(0.07 + duration * 0.58, 0.085, 0.34);
  const id = String(tone || (note && note.tone) || "").toLowerCase();
  if (id === "clean" || id === "crunch" || id === "clean electric" || id === "crunch electric") {
    tail *= 0.64;
  }
  return tail;
}

function guitarIsLegatoEvent(note: GuitarNote | null | undefined) {
  if (!note) return false;
  if (guitarColorOf(note) === "legato") return true;
  return guitarHas(note, "hammer-on")
    || guitarHas(note, "pull-off")
    || guitarHas(note, "legato")
    || guitarHas(note, "tap")
    || guitarHas(note, "trill")
    || guitarHas(note, "slide")
    || note.slide_mode === "to"
    || note.slide_mode === "in"
    || note.slide_direction === "legato";
}

function guitarContinuesPhrase(prev: GuitarNote | null | undefined, next: GuitarNote | null | undefined) {
  if (!prev || !next) return false;
  const prevString = Number(prev.string) || 0;
  const nextString = Number(next.string) || 0;
  if (!prevString || prevString !== nextString) return false;
  if (guitarColorOf(prev) === "thud" || guitarColorOf(next) === "thud") return false;
  if (guitarIsMuted(next) && guitarColorOf(next) !== "legato") return false;
  const gap = guitarNoteTime(next) - (guitarNoteTime(prev) + guitarNoteDuration(prev));
  if (gap > GUITAR_LEGATO_GAP || guitarNoteTime(next) <= guitarNoteTime(prev) + 0.008) return false;
  if (prev.slide_mode === "to" || guitarHas(prev, "slide")) return true;
  return guitarIsLegatoEvent(next);
}

export function chainGuitarPhrases(notes: GuitarNote[] | null | undefined) {
  const list = (notes || []).slice().sort((left: GuitarNote, right: GuitarNote) => {
    const time = guitarNoteTime(left) - guitarNoteTime(right);
    if (Math.abs(time) > 1e-6) return time;
    return (Number(left.string) || 0) - (Number(right.string) || 0);
  });
  const phrases = [];
  const open = new Map();
  for (let index = 0; index < list.length; index += 1) {
    const note = list[index];
    const string = Number(note.string) || 0;
    const current = string ? open.get(string) : null;
    if (current && guitarContinuesPhrase(current[current.length - 1], note)) {
      current.push(note);
      continue;
    }
    const phrase = [note];
    phrases.push(phrase);
    if (string) open.set(string, phrase);
  }
  return phrases;
}

function guitarSeedOf(note: GuitarNote | null | undefined, extra?: number) {
  return (Number(note && note.seed) || 1)
    + Math.round((Number(note && note.hz) || 110) * 10)
    + (Number(note && note.string) || 0) * 97
    + (Number(extra) || 0);
}

function guitarBeatWeight(note: GuitarNote | null | undefined) {
  const onset = Number(note && note.onset);
  if (!Number.isFinite(onset)) return 1;
  const bar = ((onset % 4) + 4) % 4;
  const beat = ((onset % 1) + 1) % 1;
  if (bar < 0.04) return 1.08;
  if (beat < 0.04) return 1.03;
  return 0.94;
}

function guitarExplicitStrum(group: GuitarNote[] | null | undefined) {
  const notes = group || [];
  if (notes.some((note: GuitarNote) => note.strum === "up" || guitarHas(note, "up-strum"))) return "up";
  if (notes.some((note: GuitarNote) => note.strum === "down" || guitarHas(note, "down-strum"))) return "down";
  return "";
}

export function guitarStrumSpread(groupLength: number, bpm: number) {
  const count = Math.max(1, Number(groupLength) || 1);
  const base = count >= 5 ? 0.022 : count >= 3 ? 0.016 : 0.011;
  const tempo = Math.max(40, Number(bpm) || 120);
  const scale = guitarClamp(120 / tempo, 0.58, 1.42);
  return base * scale;
}

function guitarDownbeat(note: GuitarNote | null | undefined) {
  const onset = Number(note && note.onset);
  if (!Number.isFinite(onset)) return false;
  const bar = ((onset % 4) + 4) % 4;
  return bar < 0.06;
}

export function guitarAutoStrumDirection(group: GuitarNote[], previous: { time: number; onset?: number; direction: string } | null) {
  const explicit = guitarExplicitStrum(group);
  if (explicit) return explicit;
  const time = guitarNoteTime(group[0]);
  const gap = previous && Number.isFinite(previous.time) ? time - previous.time : Infinity;
  const onsetGap = previous && Number.isFinite(Number(group[0].onset)) && Number.isFinite(Number(previous.onset))
    ? Number(group[0].onset) - Number(previous.onset)
    : gap;
  if (!previous || gap > 0.72 || onsetGap > 1.35 || guitarDownbeat(group[0])) return "down";
  return previous.direction === "down" ? "up" : "down";
}

export function humanizeGuitarNotes(notes: GuitarNote[] | null | undefined, options?: { bpm?: number }) {
  const source = notes || [];
  const bpm = options && options.bpm != null ? Number(options.bpm) : 120;
  const copied = source.map((note: GuitarNote, index: number) => Object.assign({ seed: guitarSeedOf(note, index * 13) }, note));
  const groups: GuitarNote[][] = [];
  const byKey = new Map<string, GuitarNote[]>();
  for (let index = 0; index < copied.length; index += 1) {
    const note = copied[index];
    const time = guitarNoteTime(note);
    const key = time.toFixed(4);
    if (!byKey.has(key)) {
      const group: GuitarNote[] = [];
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key)?.push(note);
  }
  let previousChord: { time: number; onset?: number; direction: string } | null = null;
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    const random = guitarRandom(guitarSeedOf(group[0], groupIndex * 19 + 7));
    const chord = group.length > 1;
    const direction: string = chord ? guitarAutoStrumDirection(group, previousChord) : "";
    const up = direction === "up";
    if (chord) {
      group.sort((left: GuitarNote, right: GuitarNote) => {
        const a = Number(left.string) || 0;
        const b = Number(right.string) || 0;
        return up ? a - b : b - a;
      });
      const spread = guitarStrumSpread(group.length, bpm);
      for (let index = 0; index < group.length; index += 1) {
        const note = group[index];
        const roll = spread * (index / Math.max(1, group.length - 1));
        const jitter = (random() - 0.5) * 0.008;
        const start = guitarNoteTime(note) + roll + jitter;
        if (note.time != null || note.duration != null) note.time = Math.max(0, start);
        else note.onset = Math.max(0, start);
        note.strum = direction;
      }
      previousChord = { time: guitarNoteTime(group[0]), onset: group[0].onset, direction };
    } else {
      const note = group[0];
      const jitter = (random() - 0.5) * 0.007;
      const start = guitarNoteTime(note) + jitter;
      if (note.time != null || note.duration != null) note.time = Math.max(0, start);
      else note.onset = Math.max(0, start);
    }
    for (let index = 0; index < group.length; index += 1) {
      const note = group[index];
      const voice = guitarBeatWeight(note);
      const inner = chord && index > 0 && index < group.length - 1 ? 0.9 : 1;
      const taper = chord ? 1.08 - 0.18 * (index / Math.max(1, group.length - 1)) : 1;
      const organic = 0.94 + random() * 0.12;
      note.gain = (Number(note.gain) || 1) * voice * inner * taper * organic;
      note.pick = 0.16 + random() * 0.14;
    }
  }
  copied.sort((left: GuitarNote, right: GuitarNote) => guitarNoteTime(left) - guitarNoteTime(right) || (Number(left.string) || 0) - (Number(right.string) || 0));
  return copied;
}

export function guitarVoicesToChoke<T extends { string?: number; time?: number; stopped?: boolean }>(voices: T[] | null | undefined, string: number, when: number) {
  const target = Number(string) || 0;
  const at = Number(when) || 0;
  const chosen: T[] = [];
  if (!target) return chosen;
  for (let index = 0; index < (voices || []).length; index += 1) {
    const voice = (voices || [])[index];
    if (!voice || voice.stopped || Number(voice.string) !== target) continue;
    if (voice.time != null && voice.time > at + 0.001) continue;
    chosen.push(voice);
  }
  return chosen;
}

function guitarMakeBiquad(sampleRate: number, freq: number, q: number, gain: number) {
  const rate = sampleRate;
  const w0 = (2 * Math.PI * guitarClamp(freq, 20, rate * 0.45)) / rate;
  const alpha = Math.sin(w0) / (2 * Math.max(0.2, q));
  const cos = Math.cos(w0);
  const a0 = 1 + alpha;
  return {
    b0: (alpha * gain) / a0,
    b1: 0,
    b2: (-alpha * gain) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
  };
}

function guitarRunBiquad(filter: { b0: number; b1: number; b2: number; a1: number; a2: number; x1: number; x2: number; y1: number; y2: number }, sample: number) {
  const y = filter.b0 * sample + filter.b1 * filter.x1 + filter.b2 * filter.x2
    - filter.a1 * filter.y1 - filter.a2 * filter.y2;
  filter.x2 = filter.x1;
  filter.x1 = sample;
  filter.y2 = filter.y1;
  filter.y1 = y;
  return y;
}

function guitarBodyState(sampleRate: number) {
  return {
    air: guitarMakeBiquad(sampleRate, 102, 4.2, 1.15),
    top: guitarMakeBiquad(sampleRate, 206, 5.1, 1.05),
    wood: guitarMakeBiquad(sampleRate, 468, 3.4, 0.82),
    low: 0,
  };
}

function guitarBody(sample: number, state: ReturnType<typeof guitarBodyState>, brightness: number) {
  const air = guitarRunBiquad(state.air, sample);
  const top = guitarRunBiquad(state.top, sample);
  const wood = guitarRunBiquad(state.wood, sample);
  state.low += 0.08 * (sample - state.low);
  return sample * brightness + air * 0.22 + top * 0.18 + wood * 0.1 + state.low * 0.16;
}

function guitarApplyRoom(samples: Float32Array, sampleRate: number) {
  const rate = sampleRate;
  const taps = [
    [Math.floor(rate * 0.007), 0.11],
    [Math.floor(rate * 0.013), 0.07],
    [Math.floor(rate * 0.021), 0.045],
    [Math.floor(rate * 0.031), 0.028],
    [Math.floor(rate * 0.043), 0.016],
  ];
  const out = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    let value = samples[index];
    for (let tap = 0; tap < taps.length; tap += 1) {
      const delay = taps[tap][0];
      if (index >= delay) value += samples[index - delay] * taps[tap][1];
    }
    out[index] = value;
  }
  return out;
}

function guitarThiranCoeff(frac: number) {
  const d = guitarClamp(frac, 0.12, 1.12);
  return (1 - d) / (1 + d);
}

function guitarReadFractional(delay: Float32Array, write: number, delaySamples: number, maxDelay: number, allpass: { x1: number; y1: number }) {
  let integer = Math.floor(delaySamples);
  let frac = delaySamples - integer;
  if (frac < 0.12) {
    integer -= 1;
    frac += 1;
  }
  integer = guitarClamp(integer, 2, maxDelay - 3);
  let read = write - integer;
  while (read < 0) read += maxDelay;
  const sample = delay[read] || 0;
  const coeff = guitarThiranCoeff(frac);
  const filtered = coeff * sample + allpass.x1 - coeff * allpass.y1;
  allpass.x1 = sample;
  allpass.y1 = filtered;
  return filtered;
}

function guitarStringProfile(string: number) {
  const wound = string >= 4;
  return {
    wound,
    brightness: string <= 2 ? 0.52 : wound ? 0.34 : 0.44,
    damp: wound ? 0.46 : string <= 2 ? 0.26 : 0.34,
    decay: wound ? 0.9976 : 0.9964,
    pick: wound ? 0.2 : 0.24,
  };
}

function guitarFillPluck(delay: Float32Array, maxDelay: number, rate: number, hz: number, note: GuitarNote, color: string, random: () => number, profile: ReturnType<typeof guitarStringProfile>) {
  const harmonic = color === "harmonic";
  const muted = color === "damped" || color === "ghost";
  const slap = guitarHas(note, "slap") || guitarHas(note, "pop") || guitarHas(note, "thump");
  const period = rate / Math.max(40, hz);
  const pick = Number(note.pick);
  const pickPos = harmonic ? 0.5 : slap ? 0.12 : Number.isFinite(pick) ? guitarClamp(pick, 0.12, 0.38) : profile.pick;
  const pickDelay = Math.max(1, Math.round(period * pickPos));
  let exciteLp = 0;
  const exciteCut = harmonic ? 0.55 : muted ? 0.12 : 0.34;
  const burst = harmonic ? 0.012 : muted ? 0.008 : 0.016;
  const burstSamples = Math.max(2, Math.floor(rate * burst));
  const fill = Math.min(maxDelay, Math.ceil(period) + pickDelay + 2);
  for (let index = 0; index < fill; index += 1) {
    const raw = index < burstSamples ? (random() * 2 - 1) * (1 - index / burstSamples) : 0;
    exciteLp += exciteCut * (raw - exciteLp);
    delay[index] = exciteLp;
  }
  if (harmonic) {
    const node = Math.max(2, Math.round(period));
    for (let index = 0; index < node; index += 1) {
      delay[index] = (delay[index] || 0) * 0.35 + Math.sin((2 * Math.PI * index) / node) * 0.18;
    }
  }
  for (let index = pickDelay; index < fill; index += 1) {
    delay[index] -= 0.72 * (delay[index - pickDelay] || 0);
  }
  const nail = muted ? 0.012 : 0.028;
  for (let index = 0; index < Math.min(fill, Math.floor(rate * 0.004)); index += 1) {
    delay[index] += (random() * 2 - 1) * nail * (1 - index / Math.max(1, rate * 0.004));
  }
  return fill;
}

function guitarInjectTransient(delay: Float32Array, write: number, maxDelay: number, rate: number, random: () => number, amount: number, bright: boolean) {
  const burst = Math.max(2, Math.floor(rate * 0.006));
  let lp = 0;
  const cut = bright ? 0.42 : 0.18;
  for (let index = 0; index < burst; index += 1) {
    const raw = (random() * 2 - 1) * amount * (1 - index / burst);
    lp += cut * (raw - lp);
    const at = write + index >= maxDelay ? write + index - maxDelay : write + index;
    delay[at] += lp;
  }
}

function guitarPhraseDuration(phrase: GuitarNote[]) {
  const first = phrase[0];
  const last = phrase[phrase.length - 1];
  const start = guitarNoteTime(first);
  const end = guitarNoteTime(last) + guitarNoteDuration(last);
  return Math.max(0.04, end - start);
}

export function synthesizeGuitarPhrase(notes: GuitarNote[] | GuitarNote, sampleRate: number) {
  const phrase = Array.isArray(notes) ? notes.filter(Boolean) : [];
  if (!phrase.length) return new Float32Array(1);
  if (phrase.length === 1) return synthesizeGuitarNote(phrase[0], sampleRate);
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const first = phrase[0];
  const last = phrase[phrase.length - 1];
  const color = guitarColorOf(first);
  if (color === "thud" || !(Number(first.hz) > 0)) return synthesizeGuitarNote(first, rate);

  const startTime = guitarNoteTime(first);
  const musical = guitarPhraseDuration(phrase);
  const tail = guitarRingSeconds(last);
  const total = musical + tail;
  const length = Math.max(1, Math.ceil(rate * total));
  const out = new Float32Array(length);
  const maxDelay = Math.ceil(rate / 40) + 8;
  const delay = new Float32Array(maxDelay);
  const random = guitarRandom(guitarSeedOf(first, 3));
  const string = Number(first.string) || 3;
  const profile = guitarStringProfile(string);
  const startHz = guitarPitchAt(first, 0, guitarNoteDuration(first));
  const filled = guitarFillPluck(delay, maxDelay, rate, startHz, first, color, random, profile);
  let write = Math.min(maxDelay - 1, filled);
  let prev = 0;
  const allpass = { x1: 0, y1: 0 };
  const body = guitarBodyState(rate);
  const brightness = profile.brightness;
  let measured = 0;
  let noteIndex = 0;
  let slideNoise = 0;
  const peak = guitarLevel(first, color);

  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    const absTime = startTime + time;
    while (noteIndex + 1 < phrase.length && absTime >= guitarNoteTime(phrase[noteIndex + 1]) - 1e-6) {
      noteIndex += 1;
      const incoming = phrase[noteIndex];
      const previous = phrase[noteIndex - 1];
      const rising = (Number(incoming.hz) || 0) >= (Number(previous.hz) || 0);
      const tap = guitarHas(incoming, "hammer-on") || guitarHas(incoming, "tap") || rising;
      guitarInjectTransient(delay, write, maxDelay, rate, random, tap ? 0.045 : 0.055, !profile.wound);
    }
    const note = phrase[noteIndex];
    const local = Math.max(0, absTime - guitarNoteTime(note));
    const span = guitarNoteDuration(note);
    let hz = guitarPitchAt(note, Math.min(local, span), span);
    if (noteIndex > 0) {
      const onset = guitarNoteTime(note) - startTime;
      const glide = guitarHas(note, "slide") || note.slide_mode === "to" || phrase[noteIndex - 1].slide_mode === "to"
        ? 0.045
        : guitarHas(note, "pull-off") ? 0.012 : 0.01;
      if (time < onset + glide) {
        const from = Number(phrase[noteIndex - 1].slide_to_hz) || Number(phrase[noteIndex - 1].hz) || hz;
        const ratio = guitarSmoothstep((time - onset) / Math.max(0.004, glide));
        hz = from + (hz - from) * ratio;
      }
    }
    const delaySamples = guitarClamp(rate / hz, 2, maxDelay - 3);
    const sample = guitarReadFractional(delay, write, delaySamples, maxDelay, allpass);
    const filtered = sample * (1 - profile.damp) + prev * profile.damp;
    prev = filtered;
    let next = filtered * profile.decay;
    const sliding = guitarHas(note, "slide") || note.slide_mode === "to" || note.slide_mode === "in" || note.slide_mode === "in-out";
    if (sliding && profile.wound && local < span) {
      slideNoise += 0.2 * ((random() * 2 - 1) - slideNoise);
      next += slideNoise * 0.012;
    }
    delay[write] = next;
    write = write + 1 >= maxDelay ? 0 : write + 1;
    const value = guitarBody(sample, body, brightness);
    let env = 1;
    if (time < 0.003) env = time / 0.003;
    if (time > musical) {
      const fade = (time - musical) / Math.max(0.04, tail);
      env *= Math.max(0, 1 - fade * fade);
    }
    const rendered = value * env;
    out[index] = Number.isFinite(rendered) ? rendered : 0;
    const mag = Math.abs(out[index]);
    if (mag > measured) measured = mag;
  }
  const room = guitarApplyRoom(out, rate);
  if (measured > 1e-6) {
    const scale = peak / measured;
    for (let index = 0; index < room.length; index += 1) room[index] *= scale;
  }
  return room;
}

export function synthesizeGuitarNote(note: GuitarNote, sampleRate: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const color = guitarColorOf(note);
  const duration = Math.max(0.04, Number(note.duration) || 0.2);
  const voiced = color === "damped" || color === "ghost"
    ? Math.min(duration, color === "ghost" ? 0.08 : 0.14)
    : guitarHas(note, "staccato")
      ? Math.min(duration, Math.max(0.06, duration * 0.45))
      : duration;
  const tail = guitarRingSeconds(note);
  const total = voiced + tail;
  const length = Math.max(1, Math.ceil(rate * total));
  const out = new Float32Array(length);
  if (color === "thud" || !(Number(note.hz) > 0)) {
    const random = guitarRandom(note.seed || 17);
    let low = 0;
    for (let index = 0; index < length; index += 1) {
      const time = index / rate;
      const noise = random() * 2 - 1;
      low += 0.08 * (noise - low);
      const env = time < 0.004 ? time / 0.004 : Math.exp(-(time - 0.004) / 0.028);
      out[index] = low * env * guitarLevel(note, "thud");
    }
    return out;
  }

  const startHz = guitarPitchAt(note, 0, voiced);
  const maxDelay = Math.ceil(rate / 40) + 8;
  const delay = new Float32Array(maxDelay);
  const random = guitarRandom(guitarSeedOf(note, 0));
  const harmonic = color === "harmonic";
  const legato = color === "legato";
  const muted = color === "damped" || color === "ghost";
  const string = Number(note.string) || 3;
  const profile = guitarStringProfile(string);
  const filled = guitarFillPluck(delay, maxDelay, rate, startHz, note, color, random, profile);
  let write = Math.min(maxDelay - 1, filled);
  let prev = 0;
  const allpass = { x1: 0, y1: 0 };
  const decay = harmonic ? 0.9974 : muted ? 0.972 : legato ? 0.9954 : profile.decay;
  const damp = harmonic ? 0.18 : muted ? 0.62 : legato ? 0.4 : profile.damp;
  const brightness = harmonic ? 0.72 : muted ? 0.18 : legato ? 0.38 : profile.brightness;
  const body = guitarBodyState(rate);
  const peak = guitarLevel(note, color);
  const tremolo = guitarHas(note, "tremolo-picking");
  let tremoloPhase = 0;
  let measured = 0;
  let slideNoise = 0;
  const wound = profile.wound;
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    const hz = guitarPitchAt(note, Math.min(time, voiced), voiced);
    const delaySamples = guitarClamp(rate / hz, 2, maxDelay - 3);
    const sample = guitarReadFractional(delay, write, delaySamples, maxDelay, allpass);
    const filtered = sample * (1 - damp) + prev * damp;
    prev = filtered;
    let next = filtered * decay;
    if (tremolo) {
      tremoloPhase += 1;
      if (tremoloPhase >= Math.floor(rate * 0.055)) {
        tremoloPhase = 0;
        next += (random() * 2 - 1) * 0.08 * (time < voiced ? 1 : 0);
      }
    }
    const sliding = guitarHas(note, "slide") || note.slide_mode === "to" || note.slide_mode === "in" || note.slide_mode === "in-out";
    if (sliding && wound && time < voiced) {
      slideNoise += 0.18 * ((random() * 2 - 1) - slideNoise);
      next += slideNoise * 0.01;
    }
    delay[write] = next;
    write = write + 1 >= maxDelay ? 0 : write + 1;
    let value = guitarBody(sample, body, brightness);
    if (harmonic) value = value * 0.55 + Math.sin(2 * Math.PI * hz * time) * Math.exp(-time * 1.6) * 0.22;
    let env = 1;
    if (time < 0.003) env = time / 0.003;
    if (legato && time < 0.012) env *= 0.35 + 0.65 * (time / 0.012);
    if (time > voiced) {
      if (guitarLetsRing(note)) {
        const fade = (time - voiced) / Math.max(0.05, tail);
        env *= Math.max(0, 1 - fade * fade);
      } else {
        env *= Math.max(0, 1 - (time - voiced) / Math.max(0.02, tail));
      }
    }
    const rendered = value * env;
    out[index] = Number.isFinite(rendered) ? rendered : 0;
    const mag = Math.abs(out[index]);
    if (mag > measured) measured = mag;
  }
  const room = guitarApplyRoom(out, rate);
  if (measured > 1e-6) {
    const scale = peak / measured;
    for (let index = 0; index < room.length; index += 1) room[index] *= scale;
  }
  return room;
}

function guitarFadeFrom(samples: Float32Array, sampleRate: number, fadeAt: number, fadeSeconds: number) {
  const rate = sampleRate;
  const start = Math.max(0, Math.floor(fadeAt * rate));
  const span = Math.max(1, Math.floor(fadeSeconds * rate));
  for (let index = start; index < samples.length; index += 1) {
    const remain = 1 - (index - start) / span;
    samples[index] *= remain > 0 ? remain : 0;
  }
}

export function mixGuitarNotes(notes: GuitarNote[] | null | undefined, sampleRate: number, tail: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const human = humanizeGuitarNotes(notes || []);
  const phrases = chainGuitarPhrases(human);
  let end = Number(tail) || 0.2;
  for (let index = 0; index < phrases.length; index += 1) {
    const phrase = phrases[index];
    const last = phrase[phrase.length - 1];
    end = Math.max(end, guitarNoteTime(last) + guitarNoteDuration(last) + guitarRingSeconds(last) + 0.06);
  }
  const mix = new Float32Array(Math.max(1, Math.ceil(rate * end)));
  const rendered = [];
  for (let index = 0; index < phrases.length; index += 1) {
    const phrase = phrases[index];
    const samples = phrase.length === 1
      ? synthesizeGuitarNote(Object.assign({}, phrase[0], { duration: guitarNoteDuration(phrase[0]) }), rate)
      : synthesizeGuitarPhrase(phrase, rate);
    rendered.push({ phrase, samples, start: guitarNoteTime(phrase[0]), string: Number(phrase[0].string) || 0 });
  }
  for (let index = 0; index < rendered.length; index += 1) {
    const current = rendered[index];
    if (current.string) {
      let chokeAt = Infinity;
      for (let next = 0; next < rendered.length; next += 1) {
        if (next === index) continue;
        const other = rendered[next];
        if (other.string !== current.string) continue;
        if (other.start > current.start + 0.01 && other.start < chokeAt) chokeAt = other.start;
      }
      if (Number.isFinite(chokeAt)) {
        guitarFadeFrom(current.samples, rate, Math.max(0, chokeAt - current.start), GUITAR_CHOKE);
      }
    }
    const offset = Math.max(0, Math.floor(current.start * rate));
    for (let sample = 0; sample < current.samples.length; sample += 1) {
      const at = offset + sample;
      if (at >= mix.length) break;
      mix[at] += current.samples[sample];
    }
  }
  let peak = 0;
  for (let index = 0; index < mix.length; index += 1) {
    const value = mix[index];
    if (!Number.isFinite(value)) mix[index] = 0;
    const mag = Math.abs(mix[index]);
    if (mag > peak) peak = mag;
  }
  if (peak > 0.89) {
    const scale = 0.89 / peak;
    for (let index = 0; index < mix.length; index += 1) mix[index] *= scale;
  }
  return mix;
}

export function scheduleWoodblockClick(ctx: BaseAudioContext, time: number, accent: boolean, destination?: AudioNode | null) {
  const samples = synthesizeWoodblockClick(accent, ctx.sampleRate);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(1, time);
  source.connect(gain);
  gain.connect(destination || ctx.destination);
  source.start(time);
  try {
    source.stop(time + samples.length / ctx.sampleRate);
  } catch {
    /* already scheduled */
  }
  return {
    osc: source,
    time,
    samples,
    stop(when: number) {
      const at = Math.max(0, Number(when) || 0);
      try {
        gain.gain.cancelScheduledValues(at);
        gain.gain.setValueAtTime(0.0001, at);
      } catch {
        /* finished */
      }
      try {
        source.stop(at + 0.005);
      } catch {
        /* already finished */
      }
    },
  };
}

function synthesizeWoodblockClick(accent: boolean, sampleRate: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const downbeat = Boolean(accent);
  const length = Math.max(1, Math.ceil(rate * (downbeat ? 0.09 : 0.07)));
  const out = new Float32Array(length);
  const random = guitarRandom(downbeat ? 91 : 47);
  const modes = downbeat
    ? [[812, 0.034, 0.55], [1284, 0.022, 0.32], [1960, 0.014, 0.18], [2740, 0.009, 0.1]]
    : [[968, 0.026, 0.42], [1510, 0.016, 0.24], [2280, 0.011, 0.12]];
  let stick = 0;
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    const noise = random() * 2 - 1;
    stick += 0.45 * (noise - stick);
    const impact = time < 0.0024 ? stick * (1 - time / 0.0024) * (downbeat ? 0.55 : 0.38) : 0;
    let body = 0;
    for (let mode = 0; mode < modes.length; mode += 1) {
      const freq = modes[mode][0];
      const decay = modes[mode][1];
      const amp = modes[mode][2];
      body += Math.sin(2 * Math.PI * freq * time) * Math.exp(-time / decay) * amp;
    }
    const env = time < 0.0012 ? time / 0.0012 : 1;
    out[index] = (impact + body) * env * (downbeat ? 0.34 : 0.22);
  }
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    const mag = Math.abs(out[index]);
    if (mag > peak) peak = mag;
  }
  const target = downbeat ? 0.34 : 0.22;
  if (peak > 1e-6) {
    const scale = target / peak;
    for (let index = 0; index < length; index += 1) out[index] *= scale;
  }
  return out;
}

export function guitarWavBytes(samples: Float32Array | null | undefined, sampleRate: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const data = samples || new Float32Array(0);
  const bytes = new ArrayBuffer(44 + data.length * 2);
  const view = new DataView(bytes);
  function writeString(offset: number, text: string) {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  }
  writeString(0, "RIFF");
  view.setUint32(4, 36 + data.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, data.length * 2, true);
  for (let index = 0; index < data.length; index += 1) {
    const clipped = guitarClamp(data[index], -1, 1);
    view.setInt16(44 + index * 2, Math.round(clipped * 32767), true);
  }
  return bytes;
}

export function estimateGuitarHz(samples: Float32Array, sampleRate: number, start: number, end: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const from = Math.max(0, Math.floor((Number(start) || 0) * rate));
  const to = Math.min(samples.length, Math.floor((Number(end) || samples.length / rate) * rate));
  const size = to - from;
  if (size < 64) return 0;
  let bestLag = 0;
  let best = -Infinity;
  const minLag = Math.floor(rate / 1200);
  const maxLag = Math.min(size - 2, Math.floor(rate / 60));
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    for (let index = 0; index < size - lag; index += 1) {
      sum += samples[from + index] * samples[from + index + lag];
    }
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag ? rate / bestLag : 0;
}
