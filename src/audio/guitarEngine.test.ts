import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import bank from '../../public/samples/bank.json';
import {
  GUITAR_BASS_GAIN,
  GUITAR_CAB_MAKEUP,
  GUITAR_SAMPLE_MATCH_SCALE,
  GUITAR_TONE_GAINS,
  createGuitarEngine,
  guitarBankForTone,
  guitarBufferRms,
  guitarMakeReferencePluck,
  guitarMidiFromHz,
  guitarSampleCacheView,
  guitarSamplePitchRatio,
  renderGuitarToneOffline,
  resetGuitarSampleCache,
  selectGuitarSampleZone,
} from './guitarEngine';
import type { SampleZone } from './types';

describe('sample-bank mapping', () => {
  const nylon: SampleZone[] = [40, 43, 45, 48, 52, 55, 64, 69, 76, 84].map((midi) => ({
    midi,
    file: `nylon/${String(midi).padStart(3, '0')}.ogg`,
    velocity: 'mf',
    rr: 1,
  }));

  it('picks the nearest recorded pitch and the playbackRate that retunes it', () => {
    const zone = selectGuitarSampleZone(nylon, 41, 0.8, 0);
    expect(zone.midi).toBe(40);
    expect(zone.distance).toBeLessThanOrEqual(2);
    const targetHz = 440 * 2 ** ((41 - 69) / 12);
    expect(zone.playbackRate).toBeCloseTo(guitarSamplePitchRatio(targetHz, 40, 0), 8);
    expect(zone.playbackRate).toBeGreaterThan(1);

    const high = selectGuitarSampleZone(nylon, 88, 0.5, 0);
    expect(high.midi).toBe(84);
    expect(high.playbackRate).toBeGreaterThan(1);
  });

  it('chooses a matching velocity layer and round-robin take', () => {
    const electric: SampleZone[] = [
      { midi: 52, velocity: 'soft', rr: 1, file: 'electric/052_soft_rr1.ogg' },
      { midi: 52, velocity: 'soft', rr: 2, file: 'electric/052_soft_rr2.ogg' },
      { midi: 52, velocity: 'hard', rr: 1, file: 'electric/052_hard_rr1.ogg' },
      { midi: 52, velocity: 'hard', rr: 2, file: 'electric/052_hard_rr2.ogg' },
    ];
    const soft = selectGuitarSampleZone(electric, 52, 0.4, 1);
    const hard = selectGuitarSampleZone(electric, 53, 0.9, 0);
    expect(soft.velocity).toBe('soft');
    expect(soft.rr).toBe(2);
    expect(hard.velocity).toBe('hard');
    expect(hard.midi).toBe(52);
  });

  it('maps concert A to playbackRate 1 from the A4 zone', () => {
    expect(guitarSamplePitchRatio(440, 69, 0)).toBeCloseTo(1, 9);
    expect(guitarMidiFromHz(82.41)).toBeCloseTo(40, 1);
  });

  it('lists nylon, electric, and bass zones in the bundled bank', () => {
    expect(bank.nylon.zones.length).toBeGreaterThanOrEqual(12);
    expect(bank.electric.zones.length).toBeGreaterThanOrEqual(12);
    expect(bank.bass.zones.length).toBeGreaterThanOrEqual(12);
    expect(bank.nylon.zones[0]?.file).toMatch(/^nylon\//);
    expect(bank.electric.zones[0]?.file).toMatch(/^electric\//);
    expect(bank.bass.zones[0]?.file).toMatch(/^bass\//);
  });
});

describe('tone preset gains', () => {
  it('keeps sampled Nylon, Clean, and Crunch within 1.5 dB at sampled drive', () => {
    expect(GUITAR_TONE_GAINS).toEqual({ nylon: 0.65, clean: 1.42, crunch: 1.08 });
    expect(GUITAR_CAB_MAKEUP).toEqual({ nylon: 1, clean: 1.12, crunch: 1.08 });
    expect(GUITAR_BASS_GAIN).toBe(2.36);
    expect(guitarBankForTone('nylon')).toBe('nylon');
    expect(guitarBankForTone('clean')).toBe('electric');
    expect(guitarBankForTone('crunch')).toBe('electric');

    const cab = readWavMono(new URL('../../public/samples/ir/cab.wav', import.meta.url));
    const room = readWavMono(new URL('../../public/samples/ir/room.wav', import.meta.url));
    const hot = guitarMakeReferencePluck(cab.rate, 164.81, 0.55);
    const quiet = new Float32Array(hot.length);
    for (let index = 0; index < hot.length; index += 1) quiet[index] = hot[index] * GUITAR_SAMPLE_MATCH_SCALE;
    const impulses = { cab: cab.samples, room: room.samples };
    const rms: Record<string, number> = {};
    for (const tone of ['nylon', 'clean', 'crunch'] as const) {
      const rendered = renderGuitarToneOffline(quiet, cab.rate, tone, impulses);
      rms[tone] = guitarBufferRms(rendered, cab.rate, 0.02, 0.38);
      expect(rms[tone]).toBeGreaterThan(0.01);
      let peak = 0;
      for (let index = 0; index < rendered.length; index += 1) peak = Math.max(peak, Math.abs(rendered[index]));
      expect(peak).toBeLessThan(0.891);
    }
    for (const tone of ['clean', 'crunch'] as const) {
      const delta = 20 * Math.log10(rms[tone] / rms.nylon);
      expect(Math.abs(delta), `${tone} vs nylon ${delta.toFixed(2)} dB`).toBeLessThanOrEqual(1.5);
    }
    const crunchVsClean = 20 * Math.log10(rms.crunch / rms.clean);
    expect(Math.abs(crunchVsClean)).toBeLessThanOrEqual(1.5);
  });
});

function readWavMono(url: URL) {
  const bytes = readFileSync(url);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = view.getUint16(22, true);
  const rate = view.getUint32(24, true);
  const bits = view.getUint16(34, true);
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = view.getUint32(offset + 4, true);
    if (id === 'data') {
      const dataOffset = offset + 8;
      const count = Math.floor(size / (bits / 8) / channels);
      const samples = new Float32Array(count);
      for (let index = 0; index < count; index += 1) {
        let sum = 0;
        for (let channel = 0; channel < channels; channel += 1) {
          const at = dataOffset + (index * channels + channel) * (bits / 8);
          sum += bits === 16 ? view.getInt16(at, true) / 32768 : 0;
        }
        samples[index] = sum / channels;
      }
      return { samples, rate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`missing data chunk in ${url.pathname}`);
}

describe('voice limiting', () => {
  it('caps overlapping voices at the engine limit', () => {
    resetGuitarSampleCache();
    const cache = guitarSampleCacheView();
    cache.buffers.nylon = [
      {
        midi: 64,
        file: 'nylon/064.ogg',
        velocity: 'mf',
        rr: 1,
        buffer: {
          duration: 1.1,
          length: 8,
          sampleRate: 44100,
          numberOfChannels: 1,
          getChannelData: () => new Float32Array(8),
        } as unknown as AudioBuffer,
      },
    ];
    cache.loaded.nylon = true;
    cache.ready = true;

    const ctx = mockContext();
    const engine = createGuitarEngine(ctx, { tone: 'nylon', destination: ctx.destination });
    for (let index = 0; index < 20; index += 1) {
      engine.playNote(index * 0.01, {
        hz: 329.63,
        duration: 0.4,
        velocity: 110,
        string: (index % 6) + 1,
      });
    }
    expect(engine.voiceCount()).toBe(16);
    engine.stopAll(1);
    expect(engine.voiceCount()).toBe(0);
  });
});

function mockContext(): BaseAudioContext {
  const param = (value: number) => ({
    value,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
    cancelAndHoldAtTime() {},
  });
  const node = () => ({
    connect() {},
    disconnect() {},
  });
  return {
    sampleRate: 44100,
    currentTime: 0,
    destination: node(),
    createGain: () => ({ ...node(), gain: param(1) }),
    createBiquadFilter: () => ({
      ...node(),
      type: 'lowpass',
      frequency: param(350),
      Q: param(1),
      gain: param(0),
    }),
    createDynamicsCompressor: () => ({
      ...node(),
      threshold: param(-24),
      knee: param(30),
      ratio: param(12),
      attack: param(0.003),
      release: param(0.25),
    }),
    createWaveShaper: () => ({ ...node(), curve: null, oversample: 'none' }),
    createBufferSource: () => ({
      ...node(),
      buffer: null,
      playbackRate: param(1),
      start() {},
      stop() {},
    }),
    createOscillator: () => ({
      ...node(),
      type: 'sine',
      frequency: param(440),
      start() {},
      stop() {},
    }),
    createBuffer: (_channels: number, length: number, rate: number) => ({
      length,
      duration: length / rate,
      sampleRate: rate,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(length),
    }),
  } as unknown as BaseAudioContext;
}
