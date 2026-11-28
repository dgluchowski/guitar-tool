import { describe, expect, it } from 'vitest';
import { Note } from 'tonal';
import { parseTuningText, tuningToText } from './tuningIO';
import { TUNINGS } from './notes';

describe('tuning import/export', () => {
  it('exports a tuning as space-separated notes', () => {
    expect(tuningToText(['E2', 'A2', 'D3', 'G3', 'B3', 'E4'])).toBe('E2 A2 D3 G3 B3 E4');
  });

  it('parses space-separated text', () => {
    expect(parseTuningText('D2 G2 C3 F3 A3 D4')).toEqual(['D2', 'G2', 'C3', 'F3', 'A3', 'D4']);
  });

  it('parses comma-separated and messy whitespace', () => {
    expect(parseTuningText('  D2 ,G2,  C3 ,F3, A3 ,D4 ')).toEqual(['D2', 'G2', 'C3', 'F3', 'A3', 'D4']);
  });

  it('keeps the accidental spelling written in the input', () => {
    expect(parseTuningText('Eb2 Ab2 Db3 Gb3 Bb3 Eb4')).toEqual([
      'Eb2',
      'Ab2',
      'Db3',
      'Gb3',
      'Bb3',
      'Eb4',
    ]);
    expect(parseTuningText('F#2 C#3 G#3 D#4 A#3')).toEqual(['F#2', 'C#3', 'G#3', 'D#4', 'A#3']);
    // Same pitch, both spellings survive. Note.fromMidi would have flattened F#3 to Gb3.
    expect(parseTuningText('F#3 Gb3')).toEqual(['F#3', 'Gb3']);
    expect(Note.midi('F#3')).toBe(Note.midi('Gb3'));
  });

  it('rejects more than 12 strings and accepts exactly 12', () => {
    const twelve = ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'F#2', 'G2', 'G#2', 'A2', 'A#2', 'B2'];
    expect(parseTuningText(twelve.join(' '))).toEqual(twelve);
    expect(parseTuningText([...twelve, 'C3'].join(' '))).toBeNull();
  });

  it('rejects invalid or too-short input', () => {
    expect(parseTuningText('')).toBeNull();
    expect(parseTuningText('E2')).toBeNull(); // need at least two strings
    expect(parseTuningText('E A D G')).toBeNull(); // missing octaves
    expect(parseTuningText('banana E2')).toBeNull();
  });

  it('round-trips every preset tuning, spelling included', () => {
    for (const t of TUNINGS) {
      const parsed = parseTuningText(tuningToText(t.strings));
      expect(parsed, t.name).toEqual(t.strings);
    }
  });
});