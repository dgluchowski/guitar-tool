import { describe, expect, it } from 'vitest';
import bank from '../../public/samples/bank.json';
import {
  GUITAR_CAB_MAKEUP,
  GUITAR_TONE_GAINS,
  createGuitarEngine,
  guitarBankForTone,
  guitarMidiFromHz,
  guitarSampleCacheView,
  guitarSamplePitchRatio,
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
  it('keeps the tabkit loudness-matched output and cab makeup gains', () => {
    expect(GUITAR_TONE_GAINS).toEqual({ nylon: 0.55, clean: 0.94, crunch: 0.64 });
    expect(GUITAR_CAB_MAKEUP).toEqual({ nylon: 1, clean: 2.18, crunch: 1.71 });
    expect(guitarBankForTone('nylon')).toBe('nylon');
    expect(guitarBankForTone('clean')).toBe('electric');
    expect(guitarBankForTone('crunch')).toBe('electric');
  });
});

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
