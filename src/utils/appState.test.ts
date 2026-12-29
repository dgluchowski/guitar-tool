import { describe, expect, it } from 'vitest';
import {
  applyProgressionQuery,
  bootAppState,
  decodeState,
  encodeState,
  mergeHashState,
  readProgressionQuery,
  DEFAULT_STATE,
} from './appState';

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

  it('opens the translator view from a hash', () => {
    expect(decodeState('#v=translator').view).toBe('translator');
    expect(encodeState({ ...DEFAULT_STATE, view: 'translator' })).toContain('v=translator');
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
      instrument: 'guitar',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      custom: false,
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

  it('restores an en-dash Roman progression from a shared hash', () => {
    expect(decodeState('#v=progressions&p=I–V–vi–IV').progression).toEqual(['I', 'V', 'vi', 'IV']);
  });

  it('reads lh=0 as right-handed and ignores other lh values', () => {
    expect(decodeState('#lh=0').leftHanded).toBe(false);
    expect(decodeState('#lh=1').leftHanded).toBe(true);
    expect(decodeState('#lh=2').leftHanded).toBeUndefined();
    expect(mergeHashState({ ...DEFAULT_STATE, leftHanded: true }, '#lh=0').leftHanded).toBe(false);
  });

  it('trims progression tokens, caps them at 32, and ignores an empty result', () => {
    expect(decodeState('#p=%20I%20-%20V%20-%20vi%20-%20IV%20').progression).toEqual(['I', 'V', 'vi', 'IV']);
    expect(decodeState('#p=I--V').progression).toEqual(['I', 'V']);
    expect(decodeState('#p=---').progression).toBeUndefined();
    expect(decodeState('#p=%20-%20').progression).toBeUndefined();
    expect(decodeState('#p=').progression).toBeUndefined();
    const many = Array.from({ length: 40 }, (_, i) => `v${i + 1}`);
    expect(decodeState(`#p=${many.join('-')}`).progression).toEqual(many.slice(0, 32));
    expect(mergeHashState({ ...DEFAULT_STATE, progression: ['ii', 'V'] }, '#p=---').progression).toEqual(['ii', 'V']);
  });

  it('clears the custom tuning editor when a tuning decodes', () => {
    expect(decodeState('#t=E2,A2,D3,G3,B3,E4').custom).toBe(false);
    expect(decodeState('#t=E2').custom).toBeUndefined();
    expect(decodeState('#t=H2,Q9').custom).toBeUndefined();
    const current = { ...DEFAULT_STATE, custom: true };
    expect(mergeHashState(current, '#t=D2,A2,D3,G3,B3,E4').custom).toBe(false);
    expect(mergeHashState(current, '#r=G').custom).toBe(true);
  });

  it('round-trips practice tools and genre lessons, and rejects unknown ones', () => {
    const practice = encodeState({ ...DEFAULT_STATE, view: 'practice', practiceTool: 'metronome' });
    expect(new URLSearchParams(practice).get('pt')).toBe('metronome');
    expect(decodeState(practice).practiceTool).toBe('metronome');
    expect(new URLSearchParams(encodeState({ ...DEFAULT_STATE, view: 'practice', practiceTool: 'tuner' })).has('pt')).toBe(
      false,
    );

    const lesson = encodeState({ ...DEFAULT_STATE, view: 'genres', genreId: 'jazz', lessonId: 'jazz-2' });
    const lessonParams = new URLSearchParams(lesson);
    expect(lessonParams.get('g')).toBe('jazz');
    expect(lessonParams.get('l')).toBe('jazz-2');
    expect(decodeState(lesson)).toMatchObject({ view: 'genres', genreId: 'jazz', lessonId: 'jazz-2' });

    expect(decodeState('#pt=ear').practiceTool).toBe('ear');
    expect(decodeState('#pt=tuner').practiceTool).toBe('tuner');
    expect(decodeState('#pt=banjo').practiceTool).toBeUndefined();
    expect(decodeState('#g=no-such-genre').genreId).toBeUndefined();
    expect(decodeState('#g=no-such-genre&l=jazz-2').lessonId).toBeUndefined();
    expect(decodeState('#l=jazz-2').lessonId).toBeUndefined();
    expect(decodeState('#g=jazz&l=blues-1').genreId).toBe('jazz');
    expect(decodeState('#g=jazz&l=blues-1').lessonId).toBeUndefined();
    expect(decodeState('#g=jazz&l=jazz-2')).toMatchObject({ genreId: 'jazz', lessonId: 'jazz-2' });
  });

  it('keeps optional keys off explore links and keeps tabkit roots sharp', () => {
    const params = new URLSearchParams(
      encodeState({
        ...DEFAULT_STATE,
        view: 'explore',
        practiceTool: 'metronome',
        genreId: 'jazz',
        lessonId: 'jazz-2',
        root: 'A#',
        keyTonic: 'D#',
      }),
    );
    expect(params.get('r')).toBe('A#');
    expect(params.get('kt')).toBe('D#');
    expect(params.has('pt')).toBe(false);
    expect(params.has('g')).toBe(false);
    expect(params.has('l')).toBe(false);
    expect(params.has('lh')).toBe(false);
    expect(params.has('nf')).toBe(false);
    const defaults = new URLSearchParams(encodeState(DEFAULT_STATE));
    expect(defaults.get('v')).toBe('explore');
    expect(defaults.get('r')).toBe('C');
    expect(defaults.get('kt')).toBe('C');
    expect(defaults.has('pt')).toBe(false);
    expect(defaults.has('g')).toBe(false);
    expect(defaults.has('l')).toBe(false);
  });
});

describe('mergeHashState', () => {
  it('resets omitted handedness and fret count when a full link replaces the session', () => {
    const current = { ...DEFAULT_STATE, leftHanded: true, numFrets: 24 };
    const full = encodeState(DEFAULT_STATE);
    const fullParams = new URLSearchParams(full);
    expect(fullParams.has('v')).toBe(true);
    expect(fullParams.has('lh')).toBe(false);
    expect(fullParams.has('nf')).toBe(false);

    const next = mergeHashState(current, `#${full}`);
    expect(next.leftHanded).toBe(false);
    expect(next.numFrets).toBe(15);

    const partial = mergeHashState(current, '#r=G');
    expect(partial.leftHanded).toBe(true);
    expect(partial.numFrets).toBe(24);
    expect(partial.root).toBe('G');
  });

  it('clears a progression when a full link omits p', () => {
    const current = { ...DEFAULT_STATE, progression: ['Em7', 'A7'] };
    const next = mergeHashState(current, '#v=progressions');
    expect(next.progression).toEqual([]);
    expect(next.view).toBe('progressions');
  });

  it('treats omitted practice, genre, and lesson keys on a full link as defaults', () => {
    const current = {
      ...DEFAULT_STATE,
      view: 'practice' as const,
      practiceTool: 'metronome' as const,
      genreId: 'jazz',
      lessonId: 'jazz-2',
      leftHanded: true,
      numFrets: 24,
    };
    const tuner = encodeState({ ...DEFAULT_STATE, view: 'practice', practiceTool: 'tuner' });
    expect(new URLSearchParams(tuner).has('pt')).toBe(false);
    const tuned = mergeHashState(current, tuner);
    expect(tuned.view).toBe('practice');
    expect(tuned.practiceTool).toBe('tuner');
    expect(tuned.genreId).toBeNull();
    expect(tuned.lessonId).toBeNull();
    expect(tuned.leftHanded).toBe(false);
    expect(tuned.numFrets).toBe(15);

    const stayed = mergeHashState(current, '#r=G');
    expect(stayed.practiceTool).toBe('metronome');
    expect(stayed.genreId).toBe('jazz');
    expect(stayed.lessonId).toBe('jazz-2');
    expect(stayed.leftHanded).toBe(true);
    expect(stayed.numFrets).toBe(24);

    const lesson = encodeState({ ...DEFAULT_STATE, view: 'genres', genreId: 'jazz', lessonId: 'jazz-2' });
    const opened = mergeHashState(DEFAULT_STATE, lesson);
    expect(opened.view).toBe('genres');
    expect(opened.genreId).toBe('jazz');
    expect(opened.lessonId).toBe('jazz-2');

    const genrePage = encodeState({ ...DEFAULT_STATE, view: 'genres', genreId: 'jazz', lessonId: null });
    const clearedLesson = mergeHashState(
      { ...DEFAULT_STATE, view: 'genres', genreId: 'jazz', lessonId: 'jazz-2' },
      genrePage,
    );
    expect(clearedLesson.genreId).toBe('jazz');
    expect(clearedLesson.lessonId).toBeNull();
  });

  it('closes the custom editor when a full link repeats the current tuning', () => {
    const current = { ...DEFAULT_STATE, custom: true };
    const next = mergeHashState(current, encodeState(current));
    expect(next.custom).toBe(false);
    expect(next).not.toBe(current);
  });

  it('keeps the same state object when the hash changes nothing', () => {
    const current = { ...DEFAULT_STATE };
    expect(mergeHashState(current, `#${encodeState(current)}`)).toBe(current);
  });

  it('accepts an explicit lh=0 on a full link and still defaults an omitted fret count', () => {
    const next = mergeHashState({ ...DEFAULT_STATE, leftHanded: true, numFrets: 24 }, '#v=explore&lh=0');
    expect(next.leftHanded).toBe(false);
    expect(next.numFrets).toBe(15);
    expect(next.view).toBe('explore');
  });
});

describe('progression query boot', () => {
  it('reads comma-separated and encoded progression queries', () => {
    expect(readProgressionQuery('?progression=Em7,A7,D,Bm7', '')).toBe('Em7,A7,D,Bm7');
    expect(readProgressionQuery('?progression=Em7%2CA7%2CD%2CBm7', '')).toBe('Em7,A7,D,Bm7');
    expect(readProgressionQuery('', '#progressions?progression=Em7,A7,D,Bm7')).toBe('Em7,A7,D,Bm7');
    expect(readProgressionQuery('', '#v=explore')).toBeNull();
    expect(readProgressionQuery('', '')).toBeNull();
  });

  it('boots Progressions from ?progression= and leaves the default landing alone otherwise', () => {
    const booted = bootAppState('?progression=Em7,A7,D,Bm7', '');
    expect(booted.view).toBe('progressions');
    expect(booted.progression).toEqual(['Em7', 'A7', 'D', 'Bm7']);

    const encoded = bootAppState('?progression=Em7%2CA7%2CD%2CBm7', '');
    expect(encoded.view).toBe('progressions');
    expect(encoded.progression).toEqual(['Em7', 'A7', 'D', 'Bm7']);

    const hashed = bootAppState('', '#progressions?progression=C - G - Am - F');
    expect(hashed.view).toBe('progressions');
    expect(hashed.progression).toEqual(['C', 'G', 'Am', 'F']);

    const slash = bootAppState('?progression=Am/F%23,C/G,F%23m7b5', '');
    expect(slash.progression).toEqual(['Am/F#', 'C/G', 'F#m7b5']);

    const defaults = bootAppState('', '');
    expect(defaults.view).toBe('explore');
    expect(defaults.progression).toEqual([]);
  });

  it('opens Progressions from a hash query after the session is already running', () => {
    const next = applyProgressionQuery(
      mergeHashState(DEFAULT_STATE, '#progressions?progression=Em7 A7 D Bm7'),
      '',
      '#progressions?progression=Em7 A7 D Bm7',
    );
    expect(next.view).toBe('progressions');
    expect(next.progression).toEqual(['Em7', 'A7', 'D', 'Bm7']);
  });
});
