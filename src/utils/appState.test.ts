import { describe, expect, it } from 'vitest';
import { decodeState, encodeState, DEFAULT_STATE } from './appState';

describe('decodeState', () => {
  it('spells flat roots and key tonics with sharps', () => {
    const state = decodeState('#r=Bb&q=m7&kt=Eb&km=major');
    expect(state.root).toBe('A#');
    expect(state.quality).toBe('m7');
    expect(state.keyTonic).toBe('D#');
    expect(state.keyMode).toBe('major');
  });

  it('ignores a root that is not a pitch class', () => {
    expect(decodeState('#r=H').root).toBeUndefined();
  });

  it('reads the fret count and the identify mode', () => {
    const state = decodeState('#m=identify&nf=22');
    expect(state.mode).toBe('identify');
    expect(state.numFrets).toBe(22);
    expect(decodeState('#nf=16').numFrets).toBeUndefined();
    expect(decodeState('#nf=15').numFrets).toBe(15);
  });

  it('round-trips a non-default fret count', () => {
    const encoded = encodeState({ ...DEFAULT_STATE, numFrets: 24, mode: 'identify' });
    expect(encoded).toContain('nf=24');
    expect(encoded).toContain('m=identify');
    const decoded = decodeState(encoded);
    expect(decoded.numFrets).toBe(24);
    expect(decoded.mode).toBe('identify');
  });

  it('rejects a tuning token without an octave, a nonsense note, or more than 12 strings', () => {
    expect(decodeState('#t=E,A2').tuning).toBeUndefined();
    expect(decodeState('#t=H2,Q9,Z4').tuning).toBeUndefined();
    const thirteen = Array.from({ length: 13 }, (_, i) => `C${2 + (i % 4)}`).join(',');
    expect(decodeState(`#t=${thirteen}`).tuning).toBeUndefined();
    expect(decodeState('#t=E2,A2').tuning).toEqual(['E2', 'A2']);
    const twelve = ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'F#2', 'G2', 'G#2', 'A2', 'A#2', 'B2'];
    expect(decodeState(`#t=${twelve.join(',')}`).tuning).toEqual(twelve);
  });

  it('accepts only catalog chord qualities and scale names', () => {
    expect(decodeState('#q=').quality).toBe('');
    expect(decodeState('#q=maj7').quality).toBe('maj7');
    expect(decodeState('#q=mmaj7').quality).toBe('mmaj7');
    expect(decodeState('#q=m11').quality).toBe('m11');
    expect(decodeState('#q=m(add9)').quality).toBe('m(add9)');
    expect(decodeState('#q=6/9').quality).toBe('6/9');
    expect(decodeState('#q=maj7%2311').quality).toBe('maj7#11');
    expect(decodeState('#q=quartal').quality).toBe('quartal');
    expect(decodeState('#q=notachord').quality).toBeUndefined();
    expect(decodeState('#sc=mixolydian').scaleType).toBe('mixolydian');
    expect(decodeState('#sc=bebop').scaleType).toBeUndefined();
  });

  it('round-trips every tabkit key plus handedness and fret count', () => {
    const hash =
      '#v=explore&t=E2,A2,D3,G3,B3,E4&lh=1&m=chord&r=A%23&q=maj7&sc=major&kt=A%23&km=major&p=I-V-vi-IV&nf=22';
    const decoded = decodeState(hash);
    expect(decoded).toEqual({
      view: 'explore',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      leftHanded: true,
      mode: 'chord',
      root: 'A#',
      quality: 'maj7',
      scaleType: 'major',
      keyTonic: 'A#',
      keyMode: 'major',
      progression: ['I', 'V', 'vi', 'IV'],
      numFrets: 22,
    });
    const encoded = encodeState({ ...DEFAULT_STATE, ...decoded } as typeof DEFAULT_STATE);
    const again = decodeState(encoded);
    expect(again).toEqual(decoded);
    expect(again.root).toBe('A#');
    expect(again.keyTonic).toBe('A#');
  });
});
