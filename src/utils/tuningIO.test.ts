import { describe, expect, it } from 'vitest';
import { Note } from 'tonal';
import { noteWithOctave, parseTuningText, pitchChoices, tuningToText } from './tuningIO';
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

  it('keeps a flat accidental when only the octave changes', () => {
    expect(noteWithOctave('Eb3', 2)).toBe('Eb2');
    expect(noteWithOctave('Db2', 4)).toBe('Db4');
    expect(noteWithOctave('Gb3', 5)).toBe('Gb5');
    expect(noteWithOctave('F#3', 1)).toBe('F#1');
    expect(noteWithOctave('Eb3', Number.NaN)).toBeNull();
  });

  it('puts the written accidental in the pitch dropdown slot', () => {
    const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const flats = pitchChoices('Eb3', sharps);
    expect(flats).toContain('Eb');
    expect(flats).not.toContain('D#');
    expect(pitchChoices('F#4', sharps)).toContain('F#');
    expect(pitchChoices('F#4', sharps)).not.toContain('Gb');
    expect(flats).toHaveLength(sharps.length);
  });

  it('round-trips every preset tuning, spelling included', () => {
    for (const t of TUNINGS) {
      const parsed = parseTuningText(tuningToText(t.strings));
      expect(parsed, t.name).toEqual(t.strings);
    }
  });
});