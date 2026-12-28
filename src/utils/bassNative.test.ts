import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Dictionary from '../components/Dictionary';
import NoteTrainer from '../components/NoteTrainer';
import Progressions from '../components/Progressions';
import { GENRES } from '../data/genres';
import { genreForInstrument } from '../data/genreBass';
import { bassFeelBeats, defaultFeelFor } from './bassPlayback';
import { notesForDictionaryPlayback } from './dictionaryPlayback';
import { findChordShapes, findChordShapesByPosition } from './engine';

const BASS4 = ['E1', 'A1', 'D2', 'G2'];
const BASS5 = ['B0', 'E1', 'A1', 'D2', 'G2'];
const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const noop = () => {};

function soundingCount(frets: (number | null)[]): number {
  return frets.filter((fret) => fret != null).length;
}

describe('bass Dictionary voicings', () => {
  it('ranks 2–3 note shells ahead of muddy 5-string block chords', () => {
    const shapes = findChordShapes('C', BASS5, { instrument: 'bass', maxFrets: 15, limit: 6 });
    expect(shapes.length).toBeGreaterThan(0);
    expect(soundingCount(shapes[0].frets)).toBeGreaterThanOrEqual(2);
    expect(soundingCount(shapes[0].frets)).toBeLessThanOrEqual(3);
    expect(shapes.slice(0, 3).every((shape) => soundingCount(shape.frets) <= 3)).toBe(true);
    expect(shapes[0].frets.filter((fret) => fret != null).length).not.toBe(5);
  });

  it('keeps the first shapes in each 5-string zone to 2–3 notes', () => {
    const buckets = findChordShapesByPosition('C', BASS5, { instrument: 'bass', maxFrets: 15 });
    const open = buckets.find((bucket) => bucket.zone.id === 'open');
    expect(open?.shapes.length).toBeGreaterThan(0);
    expect(soundingCount(open!.shapes[0].frets)).toBeLessThanOrEqual(3);
  });

  it('plays a short bass shell rather than a 5-note stack', () => {
    const notes = notesForDictionaryPlayback('C', BASS5, 'bass');
    expect(notes.length).toBeGreaterThanOrEqual(2);
    expect(notes.length).toBeLessThanOrEqual(3);
    const guitar = notesForDictionaryPlayback('C', STANDARD, 'guitar');
    expect(guitar.length).toBeGreaterThanOrEqual(3);
  });

  it('renders Dictionary voicing cards without a 5-string low block as the first grip', () => {
    const html = renderToStaticMarkup(
      createElement(Dictionary, {
        root: 'C',
        quality: '',
        tuning: BASS5,
        instrument: 'bass',
        leftHanded: false,
        numFrets: 15,
        keyTonic: 'C',
        keyMode: 'major',
        onSelectChord: noop,
        onKeyChange: noop,
      }),
    );
    expect(html).toContain('Playable voicings');
    expect(html).not.toContain('>1</span><span class="voicing-cell">0</span><span class="voicing-cell">3</span><span class="voicing-cell">2</span><span class="voicing-cell">0<');
  });
});

describe('bass Progressions playback', () => {
  it('defaults bass to a bassline feel and guitar to strum', () => {
    expect(defaultFeelFor('bass')).toBe('bassline');
    expect(defaultFeelFor('guitar')).toBe('strum');
  });

  it('builds a root–5th bassline and a root–5th alternate', () => {
    const notes = ['C2', 'G2', 'C3'];
    expect(bassFeelBeats(notes, 'C', 'bassline', 4)).toEqual(['C2', 'G2', 'C3', 'G2']);
    expect(bassFeelBeats(notes, 'C', 'root-fifth', 4)).toEqual(['C2', 'G2', 'C2', 'G2']);
    expect(bassFeelBeats(notes, 'C', 'arpeggio', 4)).toEqual(['C2', 'G2', 'C3', 'C2']);
    expect(bassFeelBeats(notes, 'C', 'strum', 4)).toEqual([]);
  });

  it('shows a labeled Feel selector only in bass mode', () => {
    const bass = renderToStaticMarkup(
      createElement(Progressions, {
        tuning: BASS4,
        instrument: 'bass',
        leftHanded: false,
        numFrets: 15,
        keyTonic: 'C',
        keyMode: 'major',
        progression: ['C', 'G', 'Am', 'F'],
        selectedChord: 'C',
        onSelectChord: noop,
        onKeyChange: noop,
        onProgressionChange: noop,
      }),
    );
    expect(bass).toContain('aria-label="Bass playback feel"');
    expect(bass).toContain('Bassline');
    expect(bass).toContain('Root–5th');
    expect(bass).toContain('Arpeggio');

    const guitar = renderToStaticMarkup(
      createElement(Progressions, {
        tuning: STANDARD,
        instrument: 'guitar',
        leftHanded: false,
        numFrets: 15,
        keyTonic: 'C',
        keyMode: 'major',
        progression: ['C', 'G', 'Am', 'F'],
        selectedChord: 'C',
        onSelectChord: noop,
        onKeyChange: noop,
        onProgressionChange: noop,
      }),
    );
    expect(guitar).not.toContain('Bass playback feel');
    expect(guitar).not.toContain('>Bassline<');
  }, 20000);
});

describe('bass Genres and Practice copy', () => {
  it('leaves guitar genre copy unchanged and rewrites guitar-only bass tips', () => {
    const folk = GENRES.find((genre) => genre.id === 'folk')!;
    expect(genreForInstrument(folk, 'guitar')).toBe(folk);
    expect(folk.lessons[0].practice).toContain('strum');

    const bassFolk = genreForInstrument(folk, 'bass');
    expect(bassFolk.blurb).not.toMatch(/DADGAD|open chords/i);
    expect(bassFolk.tunings.every((tuning) => tuning.strings.length >= 4 && tuning.strings.length <= 6)).toBe(true);
    const bassCopy = bassFolk.lessons.map((lesson) => `${lesson.explainer} ${lesson.practice}`).join(' ');
    expect(bassCopy).not.toMatch(/strum the open strings|6-string barre|barre the low three strings/i);
    expect(bassCopy).toMatch(/bass/i);

    const rock = GENRES.find((genre) => genre.id === 'rock')!;
    expect(rock.lessons[1].practice).toContain('barre the low three strings');
    expect(genreForInstrument(rock, 'bass').lessons[1].practice).not.toContain('barre the low three strings');
  });

  it('adapts the note-trainer hint for bass and keeps the guitar hint', () => {
    const guitar = renderToStaticMarkup(
      createElement(NoteTrainer, {
        tuning: STANDARD,
        instrument: 'guitar',
        leftHanded: false,
        numFrets: 15,
      }),
    );
    const bass = renderToStaticMarkup(
      createElement(NoteTrainer, {
        tuning: BASS4,
        instrument: 'bass',
        leftHanded: false,
        numFrets: 15,
      }),
    );
    expect(guitar).toContain('New to guitar?');
    expect(guitar).not.toContain('New to bass?');
    expect(bass).toContain('New to bass?');
    expect(bass).not.toContain('New to guitar?');
  });
});
