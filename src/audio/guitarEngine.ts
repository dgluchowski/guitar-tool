/* Modular guitar playback engine, ported from tabkit. No DOM coupling.
   Public helpers stay usable from Node tests; live playback needs Web Audio. */

import {
  guitarColorOf,
  guitarHas,
  guitarLevel,
  guitarNoteDuration,
  guitarNoteTime,
  guitarPitchAt,
  guitarRandom,
  guitarRingSeconds,
  guitarVoicesToChoke,
  synthesizeGuitarNote,
  synthesizeGuitarPhrase,
} from './guitarSynth';
import type { GuitarNote, GuitarToneId, GuitarVoice, SampleBankId, SampleBankManifest, SampleZone, ToneChain } from './types';

const GUITAR_ENGINE_CHOKE = 0.024;
const GUITAR_CHOKE_FALLBACK_TAU = 0.008;
const GUITAR_PERC_BOOST = 2.3;
const GUITAR_LIMITER_THRESHOLD = -3;
const GUITAR_LIMITER_RELEASE = 0.05;
export const GUITAR_TONE_IDS: GuitarToneId[] = ["nylon", "clean", "crunch"];
export const GUITAR_TONE_LABELS: Record<GuitarToneId, string> = {
  nylon: "Nylon",
  clean: "Clean Electric",
  crunch: "Crunch Electric",
};
/* Tabkit matched these stages on a hot synthetic pluck. Sampled voices arrive
   about 16 dB quieter, so the electric compressor barely moves and the old cab
   makeup left Clean/Crunch far above Nylon. These values are fitted to the
   sampled chord and Original riff instead. */
export const GUITAR_TONE_GAINS: Record<GuitarToneId, number> = {
  nylon: 0.65,
  clean: 1.42,
  crunch: 1.08,
};
export const GUITAR_CAB_MAKEUP: Record<GuitarToneId, number> = {
  nylon: 1,
  clean: 1.12,
  crunch: 1.08,
};
export const GUITAR_BASS_GAIN = 2.36;
const GUITAR_OFFLINE_TRIM = {
  nylon: 1,
  clean: 1.85,
  crunch: 1.19,
};
export const GUITAR_SAMPLE_MATCH_SCALE = 0.16;
export const GUITAR_GLUE = {
  nylon: { threshold: -24, ratio: 3.0 },
  clean: { threshold: -34, ratio: 7.0 },
  crunch: { threshold: -28, ratio: 4.4 },
};
export const GUITAR_NYLON_GLUE_MAKEUP = 1.72;

const GUITAR_NYLON_ZONE_MIDI = [40, 43, 45, 48, 50, 52, 55, 58, 61, 64, 67, 69, 72, 75, 78, 81, 83, 84];
const GUITAR_ELECTRIC_ZONE_MIDI = [40, 45, 48, 52, 55, 59, 64, 67, 71, 74, 77, 80, 82, 85];

interface LoadedZone extends SampleZone {
  buffer: AudioBuffer;
}

interface GuitarSampleCache {
  promise: Promise<GuitarSampleCache> | null;
  ready: boolean;
  failed: boolean;
  buffers: { nylon: LoadedZone[]; electric: LoadedZone[]; bass: LoadedZone[] };
  loaded: { nylon: boolean; electric: boolean; bass: boolean; cab: boolean; room: boolean };
  ir: { cab: AudioBuffer | null; room: AudioBuffer | null };
  manifest: SampleBankManifest | null;
}

const guitarSampleCache: GuitarSampleCache = {
  promise: null,
  ready: false,
  failed: false,
  buffers: { nylon: [], electric: [], bass: [] },
  loaded: { nylon: false, electric: false, bass: false, cab: false, room: false },
  ir: { cab: null, room: null },
  manifest: null,
};

const GUITAR_BASS_ZONE_MIDI = [28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40];
const GUITAR_MAX_VOICES = 16;


function guitarEngineClamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}

function guitarEngineHz(midi: number) {
  return 440 * (2 ** ((Number(midi) - 69) / 12));
}

export function guitarMidiFromHz(hz: number) {
  const freq = Number(hz);
  if (!(freq > 0)) return 0;
  return 69 + 12 * Math.log2(freq / 440);
}

function guitarEngineHas(note: GuitarNote | null | undefined, kind: string) {
  if (typeof guitarHas === "function") return guitarHas(note, kind);
  const kinds = note && note.techniques;
  if (!kinds) return false;
  for (let index = 0; index < kinds.length; index += 1) {
    if (kinds[index] === kind) return true;
  }
  return false;
}

function guitarEngineColor(note: GuitarNote | null | undefined) {
  if (typeof guitarColorOf === "function") return guitarColorOf(note);
  return (note && note.color) || "pluck";
}

function guitarEngineLevel(note: GuitarNote | null | undefined, color: string) {
  if (typeof guitarLevel === "function") return guitarLevel(note, color);
  return 0.18;
}

function guitarEngineRandom(seed: number) {
  if (typeof guitarRandom === "function") return guitarRandom(seed);
  let state = (Number(seed) || 1) >>> 0;
  if (!state) state = 1;
  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function guitarDefaultZones(bank: SampleBankId): SampleZone[] {
  const midi = bank === "electric" ? GUITAR_ELECTRIC_ZONE_MIDI : bank === "bass" ? GUITAR_BASS_ZONE_MIDI : GUITAR_NYLON_ZONE_MIDI;
  return midi.map((pitch: number) => ({ midi: pitch, bank }));
}

export function selectGuitarSampleZone(zones: SampleZone[] | null | undefined, midi: number, velocity: number, rrIndex: number) {
  const list = zones && zones.length ? zones : guitarDefaultZones("nylon");
  const target = Number(midi) || 60;
  const wantedVel = Number(velocity) >= 0.62 ? "hard" : "soft";
  let bestMidi = null;
  let bestDist = Infinity;
  for (let index = 0; index < list.length; index += 1) {
    const zoneMidi = Number(list[index].midi);
    const dist = Math.abs(zoneMidi - target);
    if (dist < bestDist) {
      bestDist = dist;
      bestMidi = zoneMidi;
    }
  }
  const same = list.filter((zone: SampleZone) => Number(zone.midi) === bestMidi);
  const velMatch = same.filter((zone: SampleZone) => !zone.velocity || zone.velocity === "mf" || zone.velocity === wantedVel);
  const pool = velMatch.length ? velMatch : same;
  const rr = Math.abs(Number(rrIndex) || 0) % pool.length;
  const chosen: SampleZone = pool[rr] || pool[0] || list[0];
  return {
    midi: Number(chosen.midi),
    file: chosen.file || "",
    velocity: chosen.velocity || "mf",
    rr: Number(chosen.rr) || 1,
    distance: Math.abs(Number(chosen.midi) - target),
    playbackRate: guitarSamplePitchRatio(guitarEngineHz(target), Number(chosen.midi), 0),
  };
}

export function guitarSamplePitchRatio(targetHz: number, zoneMidi: number, cents: number) {
  const zoneHz = guitarEngineHz(zoneMidi);
  const hz = Number(targetHz) || zoneHz;
  const detune = Number(cents) || 0;
  if (!(zoneHz > 0)) return 1;
  return (hz / zoneHz) * (2 ** (detune / 1200));
}

interface GuitarSongMeta {
  instrument?: unknown;
  genre?: unknown;
  style?: unknown;
  title?: unknown;
  artist?: unknown;
  album?: unknown;
  tone?: unknown;
  tags?: unknown[];
  genres?: unknown[];
  techniques?: unknown[];
  parts?: Array<{ instrument?: unknown } | null | undefined>;
}

function guitarMetaText(meta: GuitarSongMeta | Record<string, unknown> | null | undefined) {
  const song = (meta || {}) as GuitarSongMeta;
  const bits: unknown[] = [
    song.instrument,
    song.genre,
    song.style,
    song.title,
    song.artist,
    song.album,
    song.tone,
  ];
  const tags = song.tags || song.genres || [];
  for (let index = 0; index < tags.length; index += 1) bits.push(tags[index]);
  const techniques = song.techniques || [];
  for (let index = 0; index < techniques.length; index += 1) bits.push(techniques[index]);
  const parts = song.parts || [];
  for (let index = 0; index < parts.length; index += 1) {
    if (parts[index] && parts[index]?.instrument) bits.push(parts[index]?.instrument);
  }
  return bits.filter(Boolean).join(" ").toLowerCase();
}

export function detectGuitarTonePreset(meta: GuitarSongMeta | Record<string, unknown> | null | undefined) {
  const text = guitarMetaText(meta);
  const crunch = [
    "rock", "hard rock", "metal", "punk", "crunch", "overdrive", "distortion",
    "power chord", "power-chord", "powerchord",
  ];
  const nylon = [
    "classical", "nylon", "acoustic", "fingerstyle", "finger-style", "spanish",
  ];
  const clean = [
    "jazz", "blues", "funk", "pop", "clean", "electric",
  ];
  for (let index = 0; index < crunch.length; index += 1) {
    if (text.indexOf(crunch[index]) !== -1) return "crunch";
  }
  for (let index = 0; index < nylon.length; index += 1) {
    if (text.indexOf(nylon[index]) !== -1) return "nylon";
  }
  for (let index = 0; index < clean.length; index += 1) {
    if (text.indexOf(clean[index]) !== -1) return "clean";
  }
  const instrument = String((meta && meta.instrument) || "").toLowerCase();
  if (instrument === "electric") return "clean";
  if (instrument === "acoustic" || instrument === "classical") return "nylon";
  return "nylon";
}

export function normalizeGuitarTone(value: unknown): GuitarToneId {
  const text = String(value || "").toLowerCase();
  if (text === "clean" || text === "clean electric") return "clean";
  if (text === "crunch" || text === "crunch electric") return "crunch";
  return "nylon";
}

export function guitarToneLabel(id: unknown) {
  return GUITAR_TONE_LABELS[normalizeGuitarTone(id)] || GUITAR_TONE_LABELS.nylon;
}

export function guitarBankForTone(id: unknown): SampleBankId {
  return normalizeGuitarTone(id) === "nylon" ? "nylon" : "electric";
}

export function guitarSampleBaseUrl() {
  const base = typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL
    ? import.meta.env.BASE_URL
    : "./";
  return `${base}samples/`;
}

export function guitarSamplesReady(bank: SampleBankId | string) {
  const name: SampleBankId = bank === "electric" || bank === "bass" ? bank : "nylon";
  return guitarSampleCache.buffers[name].length > 0;
}

function guitarEngineFetch(url: string) {
  if (typeof fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
  return fetch(url).then((response: Response) => {
    if (!response.ok) throw new Error("missing " + url);
    return response;
  });
}

function guitarDecodeAudio(ctx: BaseAudioContext, bytes: ArrayBuffer) {
  const copy = bytes.slice(0);
  return new Promise<AudioBuffer>((resolve, reject) => {
    const done = ctx.decodeAudioData(copy, resolve, reject);
    if (done && typeof done.then === "function") done.then(resolve, reject);
  });
}

function guitarLoadManifest(base: string) {
  if (guitarSampleCache.manifest) return Promise.resolve(guitarSampleCache.manifest);
  return guitarEngineFetch(base + "bank.json")
    .then((response: Response) => response.json())
    .then((manifest: SampleBankManifest) => {
      guitarSampleCache.manifest = manifest;
      return manifest;
    });
}

function guitarDecodeContext(preferred?: BaseAudioContext) {
  if (preferred) return preferred;
  if (typeof OfflineAudioContext === "function") return new OfflineAudioContext(1, 1, 44100);
  const Ctor = typeof window !== "undefined"
    ? (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    : undefined;
  if (!Ctor) return null;
  return new Ctor();
}

export function preloadGuitarSamples(options?: { context?: BaseAudioContext; baseUrl?: string; banks?: SampleBankId[] }): Promise<GuitarSampleCache> {
  const opts = options || {};
  const banks = opts.banks && opts.banks.length ? opts.banks : (["nylon"] as SampleBankId[]);
  const pending = banks.filter((bank) => !guitarSampleCache.loaded[bank]);
  const needsCab = banks.some((bank) => bank === "electric") && !guitarSampleCache.loaded.cab;
  const needsRoom = banks.some((bank) => bank !== "bass") && !guitarSampleCache.loaded.room;
  if (!pending.length && !needsCab && !needsRoom) return Promise.resolve(guitarSampleCache);
  if (guitarSampleCache.promise) {
    return guitarSampleCache.promise.then(() => preloadGuitarSamples(options));
  }
  const ctx = guitarDecodeContext(opts.context);
  if (!ctx) {
    guitarSampleCache.failed = true;
    return Promise.resolve(guitarSampleCache);
  }
  const decodeCtx: BaseAudioContext = ctx;
  const base = opts.baseUrl || guitarSampleBaseUrl();
  guitarSampleCache.promise = guitarLoadManifest(base).then((manifest: SampleBankManifest) => {
    const jobs: Promise<unknown>[] = [];
    function loadZone(bank: SampleBankId, zone: SampleZone) {
      if (!zone.file) return;
      jobs.push(
        guitarEngineFetch(base + zone.file)
          .then((response: Response) => response.arrayBuffer())
          .then((bytes: ArrayBuffer) => guitarDecodeAudio(decodeCtx, bytes))
          .then((buffer: AudioBuffer) => {
            guitarSampleCache.buffers[bank].push({
              midi: Number(zone.midi),
              file: zone.file,
              velocity: zone.velocity || "mf",
              rr: Number(zone.rr) || 1,
              buffer,
            });
          }),
      );
    }
    for (const bank of pending) {
      const zones = (manifest[bank] && manifest[bank]?.zones) || [];
      for (let index = 0; index < zones.length; index += 1) loadZone(bank, zones[index]);
    }
    if (needsCab && manifest.ir && manifest.ir.cab) {
      jobs.push(
        guitarEngineFetch(base + manifest.ir.cab)
          .then((response: Response) => response.arrayBuffer())
          .then((bytes: ArrayBuffer) => guitarDecodeAudio(decodeCtx, bytes))
          .then((buffer: AudioBuffer) => { guitarSampleCache.ir.cab = buffer; }),
      );
    }
    if (needsRoom && manifest.ir && manifest.ir.room) {
      jobs.push(
        guitarEngineFetch(base + manifest.ir.room)
          .then((response: Response) => response.arrayBuffer())
          .then((bytes: ArrayBuffer) => guitarDecodeAudio(decodeCtx, bytes))
          .then((buffer: AudioBuffer) => { guitarSampleCache.ir.room = buffer; }),
      );
    }
    return Promise.all(jobs.map((job: Promise<unknown>) => job.catch(() => null)));
  }).then(() => {
    for (const bank of pending) {
      guitarSampleCache.buffers[bank].sort((left, right) => {
        const midi = Number(left.midi) - Number(right.midi);
        if (midi) return midi;
        const velocity = String(left.velocity || "").localeCompare(String(right.velocity || ""));
        if (velocity) return velocity;
        const rr = (Number(left.rr) || 1) - (Number(right.rr) || 1);
        if (rr) return rr;
        return String(left.file || "").localeCompare(String(right.file || ""));
      });
      guitarSampleCache.loaded[bank] = guitarSampleCache.buffers[bank].length > 0;
    }
    if (needsCab) guitarSampleCache.loaded.cab = Boolean(guitarSampleCache.ir.cab);
    if (needsRoom) guitarSampleCache.loaded.room = Boolean(guitarSampleCache.ir.room);
    guitarSampleCache.ready = guitarSampleCache.buffers.nylon.length > 0
      || guitarSampleCache.buffers.electric.length > 0
      || guitarSampleCache.buffers.bass.length > 0;
    guitarSampleCache.failed = !guitarSampleCache.ready;
    guitarSampleCache.promise = null;
    return guitarSampleCache;
  }).catch(() => {
    guitarSampleCache.failed = true;
    guitarSampleCache.promise = null;
    return guitarSampleCache;
  });
  return guitarSampleCache.promise;
}

export function resetGuitarSampleCache() {
  guitarSampleCache.promise = null;
  guitarSampleCache.ready = false;
  guitarSampleCache.failed = false;
  guitarSampleCache.buffers = { nylon: [], electric: [], bass: [] };
  guitarSampleCache.loaded = { nylon: false, electric: false, bass: false, cab: false, room: false };
  guitarSampleCache.ir = { cab: null, room: null };
  guitarSampleCache.manifest = null;
}

export function guitarSampleCacheView() {
  return guitarSampleCache;
}

function guitarMakeTubeCurve(amount: number, asymmetric: boolean) {
  const size = 2048;
  const curve = new Float32Array(size);
  const drive = Math.max(0.4, Number(amount) || 1);
  for (let index = 0; index < size; index += 1) {
    const x = (index * 2) / (size - 1) - 1;
    const driven = x >= 0 || !asymmetric ? Math.tanh(x * drive) : Math.tanh(x * drive * 0.72);
    curve[index] = driven;
  }
  return curve;
}

function guitarMakeNoiseBuffer(ctx: BaseAudioContext, seconds: number, seed: number) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const random = guitarEngineRandom(seed);
  for (let index = 0; index < length; index += 1) {
    data[index] = (random() * 2 - 1) * (1 - index / length);
  }
  return buffer;
}

export function createGuitarToneChain(ctx: BaseAudioContext, toneId: unknown): ToneChain {
  const tone = normalizeGuitarTone(toneId);
  const input = ctx.createGain();
  const output = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = GUITAR_LIMITER_THRESHOLD;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = GUITAR_LIMITER_RELEASE;
  output.gain.value = GUITAR_TONE_GAINS[tone];

  if (tone === "nylon") {
    const body = ctx.createBiquadFilter();
    body.type = "lowshelf";
    body.frequency.value = 180;
    body.gain.value = 2.1;
    const air = ctx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 4200;
    air.gain.value = -1.2;
    input.connect(body);
    body.connect(air);
    let tail: AudioNode = air;
    if (guitarSampleCache.ir.room && ctx.createConvolver) {
      const room = ctx.createConvolver();
      room.buffer = guitarSampleCache.ir.room;
      const wet = ctx.createGain();
      const dry = ctx.createGain();
      wet.gain.value = 0.12;
      dry.gain.value = 0.9;
      air.connect(dry);
      air.connect(room);
      room.connect(wet);
      const mix = ctx.createGain();
      dry.connect(mix);
      wet.connect(mix);
      tail = mix;
    }
    const nylonGlue = ctx.createDynamicsCompressor();
    nylonGlue.threshold.value = GUITAR_GLUE.nylon.threshold;
    nylonGlue.knee.value = 8;
    nylonGlue.ratio.value = GUITAR_GLUE.nylon.ratio;
    nylonGlue.attack.value = 0.008;
    nylonGlue.release.value = 0.14;
    const nylonMakeup = ctx.createGain();
    nylonMakeup.gain.value = GUITAR_NYLON_GLUE_MAKEUP;
    tail.connect(nylonGlue);
    nylonGlue.connect(nylonMakeup);
    nylonMakeup.connect(output);
  } else {
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.value = tone === "crunch" ? 95 : 90;
    hpf.Q.value = 0.7;
    input.connect(hpf);
    let cursor: AudioNode = hpf;
    if (tone === "clean") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 10;
      comp.ratio.value = 2.4;
      comp.attack.value = 0.008;
      comp.release.value = 0.12;
      cursor.connect(comp);
      cursor = comp;
    }
    const shaper = ctx.createWaveShaper();
    shaper.curve = guitarMakeTubeCurve(tone === "crunch" ? 3.6 : 1.25, tone === "crunch");
    shaper.oversample = tone === "crunch" ? "4x" : "2x";
    cursor.connect(shaper);
    cursor = shaper;
    if (guitarSampleCache.ir.cab && ctx.createConvolver) {
      const cab = ctx.createConvolver();
      cab.buffer = guitarSampleCache.ir.cab;
      const makeup = ctx.createGain();
      makeup.gain.value = GUITAR_CAB_MAKEUP[tone] || 1;
      cursor.connect(cab);
      cab.connect(makeup);
      cursor = makeup;
    } else {
      const makeup = ctx.createGain();
      makeup.gain.value = tone === "crunch" ? 1.87 : 1.12;
      const cabLow = ctx.createBiquadFilter();
      cabLow.type = "peaking";
      cabLow.frequency.value = 120;
      cabLow.gain.value = 2.4;
      cabLow.Q.value = 0.9;
      const cabMid = ctx.createBiquadFilter();
      cabMid.type = "peaking";
      cabMid.frequency.value = 780;
      cabMid.gain.value = tone === "crunch" ? 1.6 : 0.8;
      cursor.connect(cabLow);
      cabLow.connect(cabMid);
      cabMid.connect(makeup);
      cursor = makeup;
    }
    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = tone === "crunch" ? 6400 : 7600;
    lpf.Q.value = 0.7;
    cursor.connect(lpf);
    cursor = lpf;
    const glue = ctx.createDynamicsCompressor();
    const glueSpec = GUITAR_GLUE[tone] || GUITAR_GLUE.clean;
    glue.threshold.value = glueSpec.threshold;
    glue.knee.value = 8;
    glue.ratio.value = glueSpec.ratio;
    glue.attack.value = 0.006;
    glue.release.value = 0.14;
    cursor.connect(glue);
    cursor = glue;
    if (tone === "crunch" && ctx.createStereoPanner) {
      const dry = ctx.createGain();
      const wide = ctx.createGain();
      const delay = ctx.createDelay(0.03);
      const pan = ctx.createStereoPanner();
      dry.gain.value = 0.92;
      wide.gain.value = 0.14;
      delay.delayTime.value = 0.009;
      pan.pan.value = 0.28;
      glue.connect(dry);
      glue.connect(delay);
      delay.connect(pan);
      pan.connect(wide);
      const mix = ctx.createGain();
      dry.connect(mix);
      wide.connect(mix);
      cursor = mix;
    } else if (tone === "clean" && guitarSampleCache.ir.room && ctx.createConvolver) {
      const room = ctx.createConvolver();
      room.buffer = guitarSampleCache.ir.room;
      const wet = ctx.createGain();
      const dry = ctx.createGain();
      wet.gain.value = 0.08;
      dry.gain.value = 0.94;
      glue.connect(dry);
      glue.connect(room);
      room.connect(wet);
      const mix = ctx.createGain();
      dry.connect(mix);
      wet.connect(mix);
      cursor = mix;
    }
    cursor.connect(output);
  }
  output.connect(limiter);
  return { input, output: limiter, limiter, tone };
}

function guitarPercBoost(kind: string) {
  return kind === "harmonic" ? 1 : GUITAR_PERC_BOOST;
}

function guitarExpGainAt(from: number, to: number, start: number, end: number, at: number) {
  const begin = Math.max(0.0001, Number(from) || 0.0001);
  const finish = Math.max(0.0001, Number(to) || 0.0001);
  if (at <= start) return begin;
  if (at >= end) return finish;
  const span = Math.max(1e-6, end - start);
  return begin * ((finish / begin) ** ((at - start) / span));
}

function guitarVoiceGainAt(env: { peak?: number; start?: number; startLevel?: number; attackEnd?: number; holdEnd?: number; end?: number } | null | undefined, at: number) {
  const peak = Math.max(0.0001, Number(env && env.peak) || 0.0001);
  const start = Number(env && env.start) || 0;
  const startLevel = Math.max(0.0001, Number(env && env.startLevel) || 0.0001);
  const attackEnd = Number(env && env.attackEnd);
  const holdEnd = Number(env && env.holdEnd);
  const end = Number(env && env.end);
  if (at <= start) return startLevel;
  if (Number.isFinite(attackEnd) && attackEnd > start && at < attackEnd) {
    return guitarExpGainAt(startLevel, peak, start, attackEnd, at);
  }
  if (Number.isFinite(holdEnd) && at <= holdEnd) return peak;
  if (!Number.isFinite(end) || at >= end) return 0.0001;
  const decayFrom = Number.isFinite(holdEnd) ? holdEnd : start;
  return guitarExpGainAt(peak, 0.0001, decayFrom, end, at);
}

function guitarHoldGainParam(param: AudioParam | null | undefined, at: number, current: number) {
  if (!param) return;
  const held = Math.max(0.0001, Number(current) || Number(param.value) || 0.0001);
  if (typeof param.cancelAndHoldAtTime === "function") {
    try {
      param.cancelAndHoldAtTime(at);
      return;
    } catch { /* fall through to an estimated hold */ }
  }
  try { param.cancelScheduledValues(at); } catch { /* finished */ }
  try { param.setValueAtTime(held, at); } catch { /* finished */ }
}

function guitarChokeGainParam(param: AudioParam | null | undefined, at: number, current: number) {
  if (!param) return;
  const when = Math.max(0, Number(at) || 0);
  guitarHoldGainParam(param, when, current);
  try {
    param.linearRampToValueAtTime(0.0001, when + GUITAR_ENGINE_CHOKE);
  } catch {
    try { param.setTargetAtTime(0.0001, when, GUITAR_CHOKE_FALLBACK_TAU); } catch { /* finished */ }
  }
}

function guitarPickNoise(ctx: BaseAudioContext, destination: AudioNode, time: number, velocity: number, color: string, seed: number) {
  const amount = color === "legato" ? 0.012 : color === "damped" || color === "ghost" ? 0.028 : 0.034;
  const level = amount * guitarEngineClamp(velocity, 0.25, 1);
  if (level < 0.004) return;
  const buffer = guitarMakeNoiseBuffer(ctx, color === "thud" ? 0.03 : 0.018, seed);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = color === "thud" || color === "damped" ? "lowpass" : "bandpass";
  filter.frequency.value = color === "harmonic" ? 3200 : color === "thud" ? 180 : 1800 + velocity * 1400;
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + (color === "thud" ? 0.04 : 0.022));
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(time);
  try { source.stop(time + 0.05); } catch { /* already scheduled */ }
}

export function guitarPercussionKind(note: GuitarNote | null | undefined) {
  if (!note) return "";
  const color = guitarEngineColor(note);
  if (color === "thud" || note.dead || guitarEngineHas(note, "dead-note")) return "thud";
  if (guitarEngineHas(note, "slap")) return "slap";
  if (guitarEngineHas(note, "thump")) return "thump";
  if (guitarEngineHas(note, "pop")) return "pop";
  if (guitarEngineHas(note, "tap")) return "tap";
  if (color === "damped" || guitarEngineHas(note, "palm-mute")) return "palm";
  if (color === "harmonic" || note.harmonic_type || guitarEngineHas(note, "harmonic")) return "harmonic";
  return "";
}

export function guitarPercussionVoice(ctx: BaseAudioContext, destination: AudioNode, time: number, note: GuitarNote, toneId: unknown) {
  const kind = guitarPercussionKind(note);
  if (!kind) return null;
  const tone = normalizeGuitarTone(toneId || (note && note.tone) || "nylon");
  const toneScale = tone === "nylon" ? 1 : 0.42;
  const velocity = guitarEngineClamp(
    note.velocity == null || note.velocity === "" ? 0.86 : Number(note.velocity) / 127,
    0.28,
    1,
  );
  const string = Number(note.string) || 3;
  const seed = (Number(note.seed) || 1) + string * 29 + Math.round((Number(note.hz) || 80) * 3);
  const random = guitarEngineRandom(seed);
  const accent = guitarEngineHas(note, "accent") ? 1.16 : 1;
  const stops: Array<{ source: AudioScheduledSourceNode; end: number }> = [];
  const gains: Array<{ gain: GainNode; peak: number; start: number; startLevel: number; attackEnd: number; holdEnd: number; end: number }> = [];
  const boost = guitarPercBoost(kind);

  function track(
    source: AudioScheduledSourceNode,
    gain: GainNode,
    env: { peak: number; start: number; startLevel: number; attackEnd: number; holdEnd: number; end: number; stopAt: number },
  ) {
    stops.push({ source, end: env.stopAt });
    gains.push({
      gain,
      peak: env.peak,
      start: env.start,
      startLevel: env.startLevel,
      attackEnd: env.attackEnd,
      holdEnd: env.holdEnd,
      end: env.end,
    });
  }

  if (kind === "thud" || kind === "palm" || kind === "thump" || kind === "slap") {
    const body = ctx.createOscillator();
    body.type = "sine";
    const bodyHz = kind === "thump" ? 78 + string * 4 : kind === "palm" ? 92 + string * 6 : 108 + string * 7;
    body.frequency.setValueAtTime(bodyHz * (0.98 + random() * 0.04), time);
    body.frequency.exponentialRampToValueAtTime(Math.max(48, bodyHz * 0.62), time + 0.07);
    const bodyGain = ctx.createGain();
    const bodyPeak = (kind === "thud" ? 0.14 : kind === "palm" ? 0.1 : kind === "thump" ? 0.13 : 0.07) * velocity * accent * toneScale * boost;
    const bodyEnd = time + (kind === "palm" ? 0.09 : 0.11);
    bodyGain.gain.setValueAtTime(0.0001, time);
    bodyGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, bodyPeak), time + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, bodyEnd);
    body.connect(bodyGain);
    bodyGain.connect(destination);
    body.start(time);
    try { body.stop(time + 0.13); } catch { /* already scheduled */ }
    track(body, bodyGain, {
      peak: Math.max(0.0002, bodyPeak),
      start: time,
      startLevel: 0.0001,
      attackEnd: time + 0.004,
      holdEnd: time + 0.004,
      end: bodyEnd,
      stopAt: time + 0.13,
    });
  }

  const noiseSeconds = kind === "pop" ? 0.028 : kind === "tap" ? 0.022 : kind === "harmonic" ? 0.02 : 0.045;
  const buffer = guitarMakeNoiseBuffer(ctx, noiseSeconds, seed + 11);
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  if (kind === "thud" || kind === "palm" || kind === "thump") {
    filter.type = "lowpass";
    filter.frequency.value = kind === "palm" ? 420 : kind === "thump" ? 280 : 240;
    filter.Q.value = 0.9;
  } else if (kind === "pop") {
    filter.type = "highpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.7;
  } else if (kind === "harmonic") {
    filter.type = "bandpass";
    filter.frequency.value = Math.max(900, Number(note.hz) || 660);
    filter.Q.value = 2.4;
  } else {
    filter.type = "bandpass";
    filter.frequency.value = kind === "tap" ? 1400 : 2100;
    filter.Q.value = 0.85;
  }
  const noiseGain = ctx.createGain();
  const noisePeak = (
    kind === "thud" ? 0.18
      : kind === "palm" ? 0.13
        : kind === "slap" ? 0.17
          : kind === "pop" ? 0.16
            : kind === "tap" ? 0.11
              : kind === "thump" ? 0.14
                : 0.08
  ) * velocity * accent * toneScale * boost;
  const noiseHold = kind === "palm" ? 0.055 : kind === "thud" ? 0.05 : 0.032;
  noiseGain.gain.setValueAtTime(Math.max(0.0002, noisePeak), time);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + noiseHold);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(destination);
  noise.start(time);
  try { noise.stop(time + noiseHold + 0.02); } catch { /* already scheduled */ }
  track(noise, noiseGain, {
    peak: Math.max(0.0002, noisePeak),
    start: time,
    startLevel: Math.max(0.0002, noisePeak),
    attackEnd: time,
    holdEnd: time,
    end: time + noiseHold,
    stopAt: time + noiseHold + 0.02,
  });

  if (kind === "thud" || kind === "slap" || kind === "thump") {
    const chuckSeconds = 0.016;
    const chuckBuffer = guitarMakeNoiseBuffer(ctx, chuckSeconds, seed + 23);
    const chuck = ctx.createBufferSource();
    chuck.buffer = chuckBuffer;
    const chuckFilter = ctx.createBiquadFilter();
    chuckFilter.type = "bandpass";
    chuckFilter.frequency.value = kind === "thump" ? 1650 : kind === "slap" ? 2850 : 2250;
    chuckFilter.Q.value = 1.15;
    const chuckGain = ctx.createGain();
    const chuckPeak = (kind === "slap" ? 0.13 : 0.11) * velocity * accent * toneScale * boost;
    const chuckEnd = time + 0.018;
    chuckGain.gain.setValueAtTime(Math.max(0.0002, chuckPeak), time);
    chuckGain.gain.exponentialRampToValueAtTime(0.0001, chuckEnd);
    chuck.connect(chuckFilter);
    chuckFilter.connect(chuckGain);
    chuckGain.connect(destination);
    chuck.start(time);
    try { chuck.stop(chuckEnd + 0.012); } catch { /* already scheduled */ }
    track(chuck, chuckGain, {
      peak: Math.max(0.0002, chuckPeak),
      start: time,
      startLevel: Math.max(0.0002, chuckPeak),
      attackEnd: time,
      holdEnd: time,
      end: chuckEnd,
      stopAt: chuckEnd + 0.012,
    });
  }

  if (kind === "harmonic") {
    const hz = Math.max(80, Number(note.hz) || 660);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, time);
    const partial = ctx.createOscillator();
    partial.type = "sine";
    partial.frequency.setValueAtTime(hz * 2, time);
    const harmGain = ctx.createGain();
    const partialGain = ctx.createGain();
    const peak = 0.11 * velocity * accent * toneScale;
    harmGain.gain.setValueAtTime(0.0001, time);
    harmGain.gain.exponentialRampToValueAtTime(peak, time + 0.008);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
    partialGain.gain.setValueAtTime(0.0001, time);
    partialGain.gain.exponentialRampToValueAtTime(peak * 0.28, time + 0.006);
    partialGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    osc.connect(harmGain);
    partial.connect(partialGain);
    harmGain.connect(destination);
    partialGain.connect(destination);
    osc.start(time);
    partial.start(time);
    try { osc.stop(time + 0.45); } catch { /* already scheduled */ }
    try { partial.stop(time + 0.25); } catch { /* already scheduled */ }
    track(osc, harmGain, {
      peak,
      start: time,
      startLevel: 0.0001,
      attackEnd: time + 0.008,
      holdEnd: time + 0.008,
      end: time + 0.42,
      stopAt: time + 0.45,
    });
    track(partial, partialGain, {
      peak: peak * 0.28,
      start: time,
      startLevel: 0.0001,
      attackEnd: time + 0.006,
      holdEnd: time + 0.006,
      end: time + 0.22,
      stopAt: time + 0.25,
    });
  }

  const end = time + (kind === "harmonic" ? 0.46 : 0.14);
  return {
    time,
    end,
    string,
    kind,
    stop(when: number) {
      const at = Math.max(0, Number(when) || 0);
      for (let index = 0; index < gains.length; index += 1) {
        try {
          gains[index].gain.gain.cancelScheduledValues(at);
          gains[index].gain.gain.setValueAtTime(0.0001, at);
        } catch { /* finished */ }
      }
      for (let index = 0; index < stops.length; index += 1) {
        try { stops[index].source.stop(at + 0.01); } catch { /* already stopped */ }
      }
    },
    choke(when: number) {
      const at = Math.max(0, Number(when) || 0);
      for (let index = 0; index < gains.length; index += 1) {
        const item = gains[index];
        try {
          guitarChokeGainParam(item.gain.gain, at, guitarVoiceGainAt(item, at));
        } catch { /* finished */ }
      }
      for (let index = 0; index < stops.length; index += 1) {
        try { stops[index].source.stop(at + GUITAR_ENGINE_CHOKE + 0.012); } catch { /* already stopped */ }
      }
    },
  };
}

function guitarSchedulePitchMotion(source: AudioBufferSourceNode, note: GuitarNote, time: number, ratio: number, duration: number) {
  if (!source || !source.playbackRate) return;
  const span = Math.max(0.04, Number(duration) || 0.2);
  const baseHz = Math.max(40, Number(note.hz) || 110);
  const moving = (typeof guitarPitchAt === "function") && (
    guitarEngineHas(note, "slide")
    || guitarEngineHas(note, "bend")
    || guitarEngineHas(note, "release")
    || guitarEngineHas(note, "whammy")
    || guitarEngineHas(note, "vibrato")
    || guitarEngineHas(note, "trill")
    || note.slide_mode
  );
  if (!moving) return;
  const steps = Math.max(8, Math.min(28, Math.round(span / 0.03)));
  for (let step = 1; step <= steps; step += 1) {
    const local = (step / steps) * span;
    const hz = guitarPitchAt(note, local, span);
    const next = ratio * (hz / baseHz);
    try {
      source.playbackRate.linearRampToValueAtTime(Math.max(0.25, next), time + local);
    } catch { /* finished */ }
  }
}

export function guitarSampleVoice(ctx: BaseAudioContext, destination: AudioNode, time: number, note: GuitarNote, toneId: unknown, bankOverride?: SampleBankId) {
  const bank = bankOverride || guitarBankForTone(toneId);
  const zones = guitarSampleCache.buffers[bank];
  if (!zones.length) return null;
  const hz = Number(note.hz) || 0;
  if (!(hz > 0) || guitarEngineColor(note) === "thud") return null;
  const midi = guitarMidiFromHz(hz);
  const velocity = guitarEngineClamp(
    note.velocity == null || note.velocity === "" ? 0.82 : Number(note.velocity) / 127,
    0.2,
    1,
  );
  const seed = (Number(note.seed) || 1) + Math.round(hz * 10) + (Number(note.string) || 0) * 17;
  const random = guitarEngineRandom(seed);
  const rrIndex = Math.floor(random() * 8);
  const zone = selectGuitarSampleZone(zones, midi, velocity, rrIndex);
  const match = zones.find((item: LoadedZone) => item.file === zone.file) || zones.find((item: LoadedZone) => item.midi === zone.midi);
  if (!match || !match.buffer) return null;
  const color = guitarEngineColor(note);
  const source = ctx.createBufferSource();
  source.buffer = match.buffer;
  const cents = (random() - 0.5) * 7;
  const ratio = guitarSamplePitchRatio(hz, match.midi, cents);
  source.playbackRate.setValueAtTime(ratio, time);
  const duration = Math.max(0.04, Number(note.duration) || 0.2);
  guitarSchedulePitchMotion(source, note, time, ratio, duration);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  const bright = color === "damped" || color === "ghost" ? 980 : 1800 + velocity * 5200;
  filter.frequency.setValueAtTime(bright, time);
  if (color === "harmonic") {
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(Math.max(500, hz), time);
    filter.Q.value = 1.6;
  }
  const gain = ctx.createGain();
  let peak = guitarEngineLevel(note, color) * (0.72 + velocity * 0.4);
  if (color === "harmonic") peak *= 1.18;
  if (color === "damped") peak *= 1.12;
  const attack = color === "legato" ? 0.018 : 0.003;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + attack);
  const ring = typeof guitarRingSeconds === "function" ? guitarRingSeconds(note, String(toneId || "")) : 0.28;
  const hold = color === "damped" || color === "ghost"
    ? Math.min(duration, color === "damped" ? 0.09 : 0.07)
    : duration;
  const end = time + hold + ring;
  let holdPeak = Math.max(0.0002, peak);
  if (bank === "nylon" && color === "pluck" && hold > 0.8) {
    // Nylon samples decay faster than the electric bank, so long chord holds
    // lose loudness even when short riff notes still match.
    holdPeak = Math.max(0.0002, peak * (1 + Math.min(1.35, hold * 0.72)));
    gain.gain.linearRampToValueAtTime(holdPeak, time + hold);
  } else {
    gain.gain.setValueAtTime(holdPeak, time + hold);
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  const offset = Math.min(0.012, Math.max(0, match.buffer.duration - 0.05)) * random() * 0.45;
  source.start(time, offset);
  try { source.stop(end + 0.03); } catch { /* already scheduled */ }
  guitarPickNoise(ctx, destination, time, velocity, color, seed + 9);
  return {
    time,
    end,
    string: Number(note.string) || 0,
    stop(when: number) {
      const at = Math.max(0, Number(when) || 0);
      try {
        gain.gain.cancelScheduledValues(at);
        gain.gain.setValueAtTime(0.0001, at);
      } catch { /* finished */ }
      try { source.stop(at + 0.01); } catch { /* already stopped */ }
    },
    choke(when: number) {
      const at = Math.max(0, Number(when) || 0);
      const current = guitarVoiceGainAt({
        peak: holdPeak,
        start: time,
        startLevel: 0.0001,
        attackEnd: time + attack,
        holdEnd: time + hold,
        end,
      }, at);
      try {
        guitarChokeGainParam(gain.gain, at, current);
      } catch { /* finished */ }
      try { source.stop(at + GUITAR_ENGINE_CHOKE + 0.012); } catch { /* already stopped */ }
    },
  };
}

function guitarFallbackVoice(ctx: BaseAudioContext, destination: AudioNode, time: number, note: GuitarNote) {
  if (typeof synthesizeGuitarNote !== "function") return null;
  const samples = synthesizeGuitarNote(note, ctx.sampleRate);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const env = ctx.createGain();
  env.gain.setValueAtTime(1, time);
  source.connect(env);
  env.connect(destination);
  source.start(time);
  const stopAt = time + samples.length / ctx.sampleRate;
  try { source.stop(stopAt); } catch { /* already scheduled */ }
  return {
    time,
    end: stopAt,
    string: Number(note.string) || 0,
    stop(when: number) {
      const at = Math.max(0, Number(when) || 0);
      try {
        env.gain.cancelScheduledValues(at);
        env.gain.setValueAtTime(0.0001, at);
      } catch { /* finished */ }
      try { source.stop(at + 0.01); } catch { /* already stopped */ }
    },
    choke(when: number) {
      const at = Math.max(0, Number(when) || 0);
      try {
        env.gain.cancelScheduledValues(at);
        env.gain.setValueAtTime(1, at);
        env.gain.linearRampToValueAtTime(0.0001, at + GUITAR_ENGINE_CHOKE);
      } catch { /* finished */ }
      try { source.stop(at + 0.04); } catch { /* already stopped */ }
    },
  };
}

function guitarCombineVoices(parts: Array<GuitarVoice | null | undefined>, time: number, string: number) {
  const list = (parts || []).filter((part): part is GuitarVoice => Boolean(part));
  if (!list.length) return null;
  let end = time;
  for (let index = 0; index < list.length; index += 1) {
    end = Math.max(end, Number(list[index]?.end) || time);
  }
  return {
    time,
    end,
    string: Number(string) || 0,
    parts: list.filter((part): part is GuitarVoice => Boolean(part)),
    stop(when: number) {
      for (let index = 0; index < list.length; index += 1) {
        if (list[index] && typeof list[index].stop === "function") list[index].stop(when);
      }
    },
    choke(when: number) {
      for (let index = 0; index < list.length; index += 1) {
        if (list[index] && typeof list[index].choke === "function") list[index].choke(when);
        else if (list[index] && typeof list[index].stop === "function") list[index].stop(when);
      }
    },
  };
}

function guitarSamplePhrase(ctx: BaseAudioContext, destination: AudioNode, time: number, phrase: GuitarNote[], toneId: unknown) {
  const notes = phrase || [];
  if (!notes.length) return null;
  const start = guitarNoteTime(notes[0]);
  const parts: GuitarVoice[] = [];
  for (let index = 0; index < notes.length; index += 1) {
    const raw = notes[index] || {};
    const at = Math.max(0, time + (guitarNoteTime(raw) - start));
    if (index > 0) {
      for (let prev = 0; prev < parts.length; prev += 1) {
        if (typeof parts[prev].choke === "function") parts[prev].choke(at);
        parts[prev].stopped = true;
      }
    }
    const spec = Object.assign({}, raw, {
      duration: typeof guitarNoteDuration === "function" ? guitarNoteDuration(raw) : (Number(raw.duration) || 0.2),
      color: index === 0 ? (raw.color || guitarEngineColor(raw)) : (raw.color === "pluck" || !raw.color ? "legato" : raw.color),
    });
    let voice = guitarSampleVoice(ctx, destination, at, spec, toneId);
    if (!voice) voice = guitarFallbackVoice(ctx, destination, at, spec);
    const perc = guitarPercussionVoice(ctx, destination, at, spec, toneId);
    const combined = guitarCombineVoices([voice, perc], at, spec.string || 0);
    if (combined) parts.push(combined);
  }
  return guitarCombineVoices(parts, time, (notes[0] && notes[0].string) || 0);
}

function createBassToneChain(ctx: BaseAudioContext): ToneChain {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = GUITAR_LIMITER_THRESHOLD;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = GUITAR_LIMITER_RELEASE;
  output.gain.value = GUITAR_BASS_GAIN;
  const hpf = ctx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 28;
  hpf.Q.value = 0.7;
  const body = ctx.createBiquadFilter();
  body.type = "lowshelf";
  body.frequency.value = 90;
  body.gain.value = 1.1;
  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 780;
  presence.gain.value = 0.6;
  presence.Q.value = 0.9;
  const lpf = ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.value = 4200;
  lpf.Q.value = 0.7;
  input.connect(hpf);
  hpf.connect(body);
  body.connect(presence);
  presence.connect(lpf);
  lpf.connect(output);
  output.connect(limiter);
  return { input, output: limiter, limiter, tone: "clean" };
}

function limitGuitarVoices(voices: GuitarVoice[], when: number) {
  while (voices.length >= GUITAR_MAX_VOICES) {
    const oldest = voices.shift();
    if (!oldest) break;
    if (typeof oldest.choke === "function") oldest.choke(when);
    else if (typeof oldest.stop === "function") oldest.stop(when);
    oldest.stopped = true;
  }
}

export function createGuitarEngine(ctx: BaseAudioContext, options?: { tone?: unknown; destination?: AudioNode | null; baseUrl?: string; bank?: SampleBankId }) {
  const opts = options || {};
  let tone = normalizeGuitarTone(opts.tone || "nylon");
  let bank: SampleBankId = opts.bank || guitarBankForTone(tone);
  let chain = bank === "bass" ? createBassToneChain(ctx) : createGuitarToneChain(ctx, tone);
  const destination = Object.prototype.hasOwnProperty.call(opts, "destination")
    ? opts.destination
    : ctx.destination;
  if (destination) chain.output.connect(destination);
  const voices: GuitarVoice[] = [];

  function rebuild(nextTone: GuitarToneId, nextBank: SampleBankId) {
    const when = ctx.currentTime;
    try { chain.output.disconnect(); } catch { /* already disconnected */ }
    chain = nextBank === "bass" ? createBassToneChain(ctx) : createGuitarToneChain(ctx, nextTone);
    if (destination) chain.output.connect(destination);
    tone = nextTone;
    bank = nextBank;
    return when;
  }

  const engine = {
    context: ctx,
    get tone() { return tone; },
    get bank() { return bank; },
    get input() { return chain.input; },
    get output() { return chain.output; },
    setTone(next: unknown) {
      const id = normalizeGuitarTone(next);
      const nextBank = bank === "bass" ? "bass" : guitarBankForTone(id);
      if (id === tone && nextBank === bank) return tone;
      rebuild(id, nextBank);
      return tone;
    },
    setBank(next: SampleBankId) {
      if (next === bank) return bank;
      rebuild(tone, next);
      return bank;
    },
    preload() {
      const needed: SampleBankId[] = bank === "bass" ? ["bass"] : [guitarBankForTone(tone)];
      return preloadGuitarSamples({ context: ctx, baseUrl: opts.baseUrl, banks: needed });
    },
    playNote(time: number, note: GuitarNote) {
      const spec = Object.assign({}, note || {}, { tone });
      const at = Math.max(0, Number(time) || 0);
      if (spec.string) engine.chokeString(spec.string, at);
      const parts: Array<GuitarVoice | null> = [];
      const perc = bank === "bass" ? null : guitarPercussionVoice(ctx, chain.input, at, spec, tone);
      if (perc) parts.push(perc);
      const thud = guitarEngineColor(spec) === "thud" || spec.dead || guitarEngineHas(spec, "dead-note");
      if (!thud) {
        let voice: GuitarVoice | null = null;
        if (guitarSamplesReady(bank)) {
          voice = guitarSampleVoice(ctx, chain.input, at, spec, tone, bank);
        }
        if (!voice) voice = guitarFallbackVoice(ctx, chain.input, at, spec);
        if (voice) parts.push(voice);
      } else if (!perc) {
        const fallback = guitarFallbackVoice(ctx, chain.input, at, spec);
        if (fallback) parts.push(fallback);
      }
      const voice = guitarCombineVoices(parts, at, spec.string || 0);
      if (voice) {
        limitGuitarVoices(voices, at);
        voices.push(voice);
      }
      return voice;
    },
    playPhrase(time: number, notes: GuitarNote[]) {
      const phrase = notes || [];
      if (phrase.length <= 1) return engine.playNote(time, phrase[0] || {});
      const at = Math.max(0, Number(time) || 0);
      const string = Number(phrase[0] && phrase[0].string) || 0;
      if (string) engine.chokeString(string, at);
      if (guitarSamplesReady(bank)) {
        const sampled = guitarSamplePhrase(ctx, chain.input, at, phrase, tone);
        if (sampled) {
          limitGuitarVoices(voices, at);
          voices.push(sampled);
          return sampled;
        }
      }
      if (typeof synthesizeGuitarPhrase === "function") {
        const samples = synthesizeGuitarPhrase(phrase, ctx.sampleRate);
        const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
        buffer.getChannelData(0).set(samples);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const env = ctx.createGain();
        env.gain.setValueAtTime(1, time);
        source.connect(env);
        env.connect(chain.input);
        source.start(time);
        const stopAt = time + samples.length / ctx.sampleRate;
        try { source.stop(stopAt); } catch { /* already scheduled */ }
        const voice = {
          time,
          end: stopAt,
          string,
          stop(when: number) {
            const stopAtTime = Math.max(0, Number(when) || 0);
            try {
              env.gain.cancelScheduledValues(stopAtTime);
              env.gain.setValueAtTime(0.0001, stopAtTime);
            } catch { /* finished */ }
            try { source.stop(stopAtTime + 0.01); } catch { /* already stopped */ }
          },
          choke(when: number) {
            const chokeAt = Math.max(0, Number(when) || 0);
            try {
              env.gain.cancelScheduledValues(chokeAt);
              env.gain.setValueAtTime(1, chokeAt);
              env.gain.linearRampToValueAtTime(0.0001, chokeAt + GUITAR_ENGINE_CHOKE);
            } catch { /* finished */ }
            try { source.stop(chokeAt + 0.04); } catch { /* already stopped */ }
          },
        };
        limitGuitarVoices(voices, time);
        voices.push(voice);
        return voice;
      }
      return engine.playNote(time, phrase[0] || {});
    },
    chokeString(string: number, when: number) {
      const chosen = typeof guitarVoicesToChoke === "function"
        ? guitarVoicesToChoke(voices, string, when)
        : [];
      for (let index = 0; index < chosen.length; index += 1) {
        const voice = chosen[index];
        if (typeof voice.choke === "function") voice.choke(when);
        else if (typeof voice.stop === "function") voice.stop(when);
        voice.stopped = true;
      }
    },
    stopAll(when: number) {
      const at = Math.max(0, Number(when) || 0);
      for (let index = 0; index < voices.length; index += 1) {
        const voice = voices[index];
        if (voice && typeof voice.choke === "function") voice.choke(at);
        else if (voice && typeof voice.stop === "function") voice.stop(at);
      }
      voices.length = 0;
    },
    voiceCount() {
      return voices.length;
    },
    dispose() {
      engine.stopAll(ctx.currentTime);
      try { chain.output.disconnect(); } catch { /* already disconnected */ }
    },
  };
  return engine;
}

export function createGuitarToneBus(ctx: BaseAudioContext, toneId: unknown) {
  const clicks = ctx.createGain();
  clicks.gain.value = 1;
  const mix = ctx.createGain();
  mix.gain.value = 0.78;
  const engine = createGuitarEngine(ctx, { tone: toneId, destination: mix });
  clicks.connect(mix);
  mix.connect(ctx.destination);
  engine.setTone(toneId);
  return { notes: engine.input, clicks, engine, mix };
}

function guitarOfflineBiquad(sampleRate: number, type: string, freq: number, q: number, gainDb: number) {
  const rate = sampleRate;
  const w0 = (2 * Math.PI * guitarEngineClamp(freq, 20, rate * 0.45)) / rate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const A = 10 ** ((Number(gainDb) || 0) / 40);
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;
  if (type === "highpass") {
    const alpha = sin / (2 * Math.max(0.2, q || 0.7));
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "lowpass") {
    const alpha = sin / (2 * Math.max(0.2, q || 0.7));
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "lowshelf") {
    const alpha = (sin / 2) * Math.SQRT2;
    const tsaa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cos + tsaa);
    b1 = 2 * A * ((A - 1) - (A + 1) * cos);
    b2 = A * ((A + 1) - (A - 1) * cos - tsaa);
    a0 = (A + 1) + (A - 1) * cos + tsaa;
    a1 = -2 * ((A - 1) + (A + 1) * cos);
    a2 = (A + 1) + (A - 1) * cos - tsaa;
  } else if (type === "highshelf") {
    const alpha = (sin / 2) * Math.SQRT2;
    const tsaa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cos + tsaa);
    b1 = -2 * A * ((A - 1) + (A + 1) * cos);
    b2 = A * ((A + 1) + (A - 1) * cos - tsaa);
    a0 = (A + 1) - (A - 1) * cos + tsaa;
    a1 = 2 * ((A - 1) - (A + 1) * cos);
    a2 = (A + 1) - (A - 1) * cos - tsaa;
  }
  return {
    b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0,
    x1: 0, x2: 0, y1: 0, y2: 0,
  };
}

function guitarOfflineRunBiquad(filter: ReturnType<typeof guitarOfflineBiquad>, sample: number) {
  const y = filter.b0 * sample + filter.b1 * filter.x1 + filter.b2 * filter.x2
    - filter.a1 * filter.y1 - filter.a2 * filter.y2;
  filter.x2 = filter.x1;
  filter.x1 = sample;
  filter.y2 = filter.y1;
  filter.y1 = y;
  return y;
}

function guitarOfflineFilter(samples: Float32Array, sampleRate: number, type: string, freq: number, q: number, gainDb: number) {
  const filter = guitarOfflineBiquad(sampleRate, type, freq, q, gainDb);
  const out = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    out[index] = guitarOfflineRunBiquad(filter, samples[index]);
  }
  return out;
}

function guitarOfflineConvolve(samples: Float32Array, ir: Float32Array | null | undefined, normalize?: boolean) {
  if (!ir || !ir.length) return samples;
  let scale = 1;
  if (normalize !== false) {
    let power = 0;
    for (let index = 0; index < ir.length; index += 1) power += ir[index] * ir[index];
    if (power > 1e-12) scale = 1 / Math.sqrt(power);
  }
  const out = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    let sum = 0;
    const maxTap = Math.min(ir.length, index + 1);
    for (let tap = 0; tap < maxTap; tap += 1) sum += samples[index - tap] * ir[tap] * scale;
    out[index] = sum;
  }
  return out;
}

function guitarOfflineWaveshape(samples: Float32Array, drive: number, asymmetric: boolean) {
  const out = new Float32Array(samples.length);
  const amount = Math.max(0.4, Number(drive) || 1);
  for (let index = 0; index < samples.length; index += 1) {
    const x = samples[index];
    out[index] = x >= 0 || !asymmetric ? Math.tanh(x * amount) : Math.tanh(x * amount * 0.72);
  }
  return out;
}

function guitarOfflineCompress(samples: Float32Array, sampleRate: number, thresholdDb: number, ratio: number, attack: number, release: number) {
  const thresh = 10 ** (thresholdDb / 20);
  const at = Math.exp(-1 / (sampleRate * Math.max(0.0002, attack)));
  const rt = Math.exp(-1 / (sampleRate * Math.max(0.0002, release)));
  const out = new Float32Array(samples.length);
  let env = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const mag = Math.abs(sample);
    const coeff = mag > env ? at : rt;
    env = coeff * env + (1 - coeff) * mag;
    const gain = env <= thresh ? 1 : (env / thresh) ** (1 / ratio - 1);
    out[index] = sample * gain;
  }
  return out;
}

function guitarOfflineLimit(samples: Float32Array, sampleRate: number) {
  const limited = guitarOfflineCompress(samples, sampleRate, GUITAR_LIMITER_THRESHOLD, 12, 0.003, GUITAR_LIMITER_RELEASE);
  const out = new Float32Array(limited.length);
  for (let index = 0; index < limited.length; index += 1) {
    out[index] = guitarEngineClamp(limited[index], -0.95, 0.95);
  }
  return out;
}

export function renderGuitarToneOffline(samples: Float32Array, sampleRate: number, toneId: unknown, impulses?: { cab?: Float32Array | null; room?: Float32Array | null }) {
  const tone = normalizeGuitarTone(toneId);
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const ir = impulses || {};
  let cursor = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  if (tone === "nylon") {
    cursor = guitarOfflineFilter(cursor, rate, "lowshelf", 180, 0.7, 2.1);
    cursor = guitarOfflineFilter(cursor, rate, "highshelf", 4200, 0.7, -1.2);
    if (ir.room) {
      const wet = guitarOfflineConvolve(cursor, ir.room, true);
      const mix = new Float32Array(cursor.length);
      for (let index = 0; index < cursor.length; index += 1) mix[index] = cursor[index] * 0.9 + wet[index] * 0.12;
      cursor = mix;
    }
    cursor = guitarOfflineCompress(cursor, rate, GUITAR_GLUE.nylon.threshold, GUITAR_GLUE.nylon.ratio, 0.008, 0.14);
    const nylonBoosted = new Float32Array(cursor.length);
    for (let index = 0; index < cursor.length; index += 1) nylonBoosted[index] = cursor[index] * GUITAR_NYLON_GLUE_MAKEUP;
    cursor = nylonBoosted;
  } else {
    cursor = guitarOfflineFilter(cursor, rate, "highpass", tone === "crunch" ? 95 : 90, 0.7, 0);
    if (tone === "clean") cursor = guitarOfflineCompress(cursor, rate, -18, 2.4, 0.008, 0.12);
    cursor = guitarOfflineWaveshape(cursor, tone === "crunch" ? 3.6 : 1.25, tone === "crunch");
    if (ir.cab) {
      cursor = guitarOfflineConvolve(cursor, ir.cab, true);
      const makeup = GUITAR_CAB_MAKEUP[tone] || 1;
      const boosted = new Float32Array(cursor.length);
      for (let index = 0; index < cursor.length; index += 1) boosted[index] = cursor[index] * makeup;
      cursor = boosted;
    }
    cursor = guitarOfflineFilter(cursor, rate, "lowpass", tone === "crunch" ? 6400 : 7600, 0.7, 0);
    const glueSpec = GUITAR_GLUE[tone] || GUITAR_GLUE.clean;
    cursor = guitarOfflineCompress(cursor, rate, glueSpec.threshold, glueSpec.ratio, 0.006, 0.14);
    if (tone === "clean" && ir.room) {
      const wet = guitarOfflineConvolve(cursor, ir.room, true);
      const mix = new Float32Array(cursor.length);
      for (let index = 0; index < cursor.length; index += 1) mix[index] = cursor[index] * 0.94 + wet[index] * 0.08;
      cursor = mix;
    }
  }
  const gained = new Float32Array(cursor.length);
  const outGain = GUITAR_TONE_GAINS[tone];
  for (let index = 0; index < cursor.length; index += 1) gained[index] = cursor[index] * outGain;
  const limited = guitarOfflineLimit(gained, rate);
  const trim = GUITAR_OFFLINE_TRIM[tone] || 1;
  const out = new Float32Array(limited.length);
  for (let index = 0; index < limited.length; index += 1) {
    out[index] = guitarEngineClamp(limited[index] * trim, -0.95, 0.95);
  }
  return out;
}

export function guitarBufferRms(samples: Float32Array, sampleRate: number, startSec: number, endSec: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const from = Math.max(0, Math.floor((Number(startSec) || 0) * rate));
  const to = Math.min(samples.length, Math.floor((Number(endSec) || samples.length / rate) * rate));
  let sum = 0;
  for (let index = from; index < to; index += 1) sum += samples[index] * samples[index];
  return Math.sqrt(sum / Math.max(1, to - from));
}

export function guitarMakeReferencePluck(sampleRate: number, hz: number, seconds: number) {
  const rate = Math.max(8000, Number(sampleRate) || 44100);
  const length = Math.max(1, Math.floor(rate * (Number(seconds) || 0.5)));
  const out = new Float32Array(length);
  const freq = Math.max(40, Number(hz) || 164.81);
  const random = guitarEngineRandom(19);
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    const env = Math.exp(-time * 3.4);
    const noise = index < rate * 0.008 ? (random() * 2 - 1) * (1 - index / (rate * 0.008)) * 0.18 : 0;
    out[index] = (Math.sin(2 * Math.PI * freq * time) * 0.72 + noise) * env;
  }
  return out;
}

export const TabkitGuitarEngine = {
  tones: GUITAR_TONE_IDS.slice(),
  labels: GUITAR_TONE_LABELS,
  gains: GUITAR_TONE_GAINS,
  cabMakeup: GUITAR_CAB_MAKEUP,
  bassGain: GUITAR_BASS_GAIN,
  nylonGlueMakeup: GUITAR_NYLON_GLUE_MAKEUP,
  sampleMatchScale: GUITAR_SAMPLE_MATCH_SCALE,
  glue: GUITAR_GLUE,
  detectTonePreset: detectGuitarTonePreset,
  selectSampleZone: selectGuitarSampleZone,
  pitchRatio: guitarSamplePitchRatio,
  midiFromHz: guitarMidiFromHz,
  preload: preloadGuitarSamples,
  samplesReady: guitarSamplesReady,
  create: createGuitarEngine,
  createBus: createGuitarToneBus,
  normalizeTone: normalizeGuitarTone,
  label: guitarToneLabel,
  percussionKind: guitarPercussionKind,
  renderTone: renderGuitarToneOffline,
  rms: guitarBufferRms,
  referencePluck: guitarMakeReferencePluck,
  ringSeconds: typeof guitarRingSeconds === "function" ? guitarRingSeconds : null,
  maxVoices: GUITAR_MAX_VOICES,
};
