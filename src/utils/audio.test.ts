import { afterEach, describe, expect, it, vi } from 'vitest';

const harness = vi.hoisted(() => ({
  clicks: [] as string[],
  constructed: [] as Array<{ volume?: number; envelope?: { decay?: number; sustain?: number } } | undefined>,
}));

vi.mock('tone', () => {
  class Synth {
    constructor(options?: { volume?: number; envelope?: { decay?: number; sustain?: number } }) {
      harness.constructed.push(options);
    }
    toDestination() {
      return this;
    }
    triggerAttackRelease(note: string) {
      harness.clicks.push(note);
    }
    releaseAll() {}
  }
  class PolySynth {
    toDestination() {
      return this;
    }
    triggerAttackRelease() {}
    releaseAll() {}
  }
  return {
    start: async () => {},
    getContext: () => ({ state: 'running' }),
    now: () => 0,
    Synth,
    PolySynth,
  };
});

import { METRONOME_CLICK, playMetronomeClick, playProgression, stopAll } from './audio';

describe('audible click', () => {
  afterEach(() => {
    stopAll();
    harness.clicks.length = 0;
  });

  it('triggers C5 on the accent and G4 on the offbeat', async () => {
    await playMetronomeClick(true);
    await playMetronomeClick(false);
    expect(harness.clicks).toEqual([METRONOME_CLICK.accent, METRONOME_CLICK.weak]);
    expect(harness.clicks).toEqual(['C5', 'G4']);
    const click = harness.constructed.find((options) => options?.volume === -6);
    expect(click?.envelope?.decay).toBeLessThan(0.1);
    expect(click?.envelope?.sustain).toBe(0);
  });
});

describe('playProgression tempo and loop', () => {
  afterEach(() => {
    stopAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Fake timers do not move performance.now, which the scheduler uses as its grid. */
  function clock() {
    let now = 0;
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return async (ms: number) => {
      now += ms;
      await vi.advanceTimersByTimeAsync(ms);
    };
  }

  it('applies a new tempo on the next beat and a loop toggle on the next cycle', async () => {
    const advance = clock();
    const seen: number[] = [];
    let loop = false;
    let bpm = 60;
    await playProgression(
      [{ notes: ['C4'] }, { notes: ['E4'] }],
      {
        getBpm: () => bpm,
        beatsPerChord: 1,
        getLoop: () => loop,
        onStep: (index) => seen.push(index),
      },
    );

    expect(seen).toEqual([0]);
    await advance(1000);
    expect(seen).toEqual([0, 1]);

    loop = true;
    bpm = 120;
    await advance(1000);
    expect(seen).toEqual([0, 1, 0]);

    await advance(499);
    expect(seen).toEqual([0, 1, 0]);
    await advance(1);
    expect(seen).toEqual([0, 1, 0, 1]);
  });

  it('ends a single pass when loop stays off', async () => {
    const advance = clock();
    const seen: number[] = [];
    await playProgression([{ notes: ['C4'] }], {
      bpm: 60,
      beatsPerChord: 1,
      loop: false,
      onStep: (index) => seen.push(index),
    });
    await advance(0);
    expect(seen).toEqual([0]);
    await advance(1000);
    expect(seen).toEqual([0, -1]);
    await advance(5000);
    expect(seen).toEqual([0, -1]);
  });
});
