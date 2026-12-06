import { Chord } from 'tonal';
import { describe, expect, it } from 'vitest';
import {
  CHORD_QUALITIES,
  IDENTIFY_NEED_NOTES,
  IDENTIFY_NO_MATCH,
  ROOTS,
  canonicalRoot,
  chordMarkerState,
  identifyStatusCopy,
  openChordTarget,
  rootOptionLabel,
  splitChordSymbol,
} from './catalog';

describe('canonicalRoot', () => {
  it('spells flats as the sharp names used by the pickers', () => {
    expect(canonicalRoot('Bb')).toBe('A#');
    expect(canonicalRoot('Eb')).toBe('D#');
    expect(canonicalRoot('C#')).toBe('C#');
    expect(canonicalRoot('F')).toBe('F');
  });

  it('rejects names that are not pitch classes', () => {
    expect(canonicalRoot('H')).toBeNull();
    expect(canonicalRoot('')).toBeNull();
  });
});

describe('splitChordSymbol', () => {
  it('keeps a sharp root and its quality', () => {
    expect(splitChordSymbol('F#m7')).toEqual({ root: 'F#', quality: 'm7' });
  });

  it('rewrites a flat root so it matches a dropdown option', () => {
    expect(splitChordSymbol('Bbmaj7')).toEqual({ root: 'A#', quality: 'maj7' });
    expect(splitChordSymbol('Ebm')).toEqual({ root: 'D#', quality: 'm' });
  });

  it('keeps a double accidental on the root instead of leaking it into the quality', () => {
    expect(splitChordSymbol('C##maj7')).toEqual({ root: 'D', quality: 'maj7' });
    expect(splitChordSymbol('Dbbm7')).toEqual({ root: 'C', quality: 'm7' });
  });

  it('falls back for an unparseable symbol', () => {
    expect(splitChordSymbol('nope')).toEqual({ root: 'C', quality: '' });
  });

  it('still keeps a slash bass on the quality so callers can see it', () => {
    expect(splitChordSymbol('C/E')).toEqual({ root: 'C', quality: '/E' });
    expect(splitChordSymbol('C6/9')).toEqual({ root: 'C', quality: '6/9' });
  });
});

describe('rootOptionLabel', () => {
  it('shows both enharmonic names and leaves natural roots unchanged', () => {
    expect(rootOptionLabel('C#')).toBe('Db / C#');
    expect(rootOptionLabel('D#')).toBe('Eb / D#');
    expect(rootOptionLabel('F#')).toBe('F# / Gb');
    expect(rootOptionLabel('G#')).toBe('Ab / G#');
    expect(rootOptionLabel('A#')).toBe('Bb / A#');
    for (const root of ['C', 'D', 'E', 'F', 'G', 'A', 'B']) {
      expect(rootOptionLabel(root)).toBe(root);
    }
  });

  it('does not change the sharp values stored in ROOTS', () => {
    expect(ROOTS).toEqual(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
    expect(ROOTS.map(rootOptionLabel)).not.toEqual(ROOTS);
  });
});

describe('openChordTarget', () => {
  it('drops a slash bass and keeps a 6/9 quality', () => {
    expect(openChordTarget('C/E')).toEqual({ root: 'C', quality: '', display: 'C' });
    expect(openChordTarget('CM/E')).toEqual({ root: 'C', quality: '', display: 'C' });
    expect(openChordTarget('Cmaj/E')).toEqual({ root: 'C', quality: '', display: 'C' });
    expect(openChordTarget('Cmaj7/G')).toEqual({ root: 'C', quality: 'maj7', display: 'Cmaj7' });
    expect(openChordTarget('C6/9')).toEqual({ root: 'C', quality: '6/9', display: 'C6/9' });
    expect(openChordTarget('C6/9/E')).toEqual({ root: 'C', quality: '6/9', display: 'C6/9' });
    expect(openChordTarget('F#m7/C#')).toEqual({ root: 'F#', quality: 'm7', display: 'F#m7' });
    expect(openChordTarget('Bb/D')).toEqual({ root: 'A#', quality: '', display: 'A#' });
  });

  it('opens the slash chord tonal detects for C major over E', () => {
    expect(Chord.detect(['E3', 'C4', 'G4'])).toContain('CM/E');
    const target = openChordTarget('CM/E');
    expect(target).toEqual({ root: 'C', quality: '', display: 'C' });
    expect(CHORD_QUALITIES.some((q) => q.suffix === target.quality)).toBe(true);
  });

  it('leaves a quality that is not in the catalog untouched', () => {
    expect(openChordTarget('Em#5')).toEqual({ root: 'E', quality: 'm#5', display: 'Em#5' });
    expect(CHORD_QUALITIES.some((q) => q.suffix === 'm#5')).toBe(false);
  });
});

describe('identifyStatusCopy', () => {
  it('asks for two notes until a real selection finds nothing', () => {
    expect(identifyStatusCopy(0)).toBe(IDENTIFY_NEED_NOTES);
    expect(identifyStatusCopy(1)).toBe(IDENTIFY_NEED_NOTES);
    expect(identifyStatusCopy(2)).toBe(IDENTIFY_NO_MATCH);
    expect(identifyStatusCopy(6)).toBe(IDENTIFY_NO_MATCH);
    expect(IDENTIFY_NO_MATCH).not.toBe(IDENTIFY_NEED_NOTES);
  });
});

describe('chordMarkerState', () => {
  it('disables fingerings without a voicing and shows degrees instead', () => {
    expect(chordMarkerState('finger', false)).toEqual({ active: 'degree', fingersDisabled: true });
    expect(chordMarkerState('note', false)).toEqual({ active: 'note', fingersDisabled: true });
    expect(chordMarkerState('degree', false)).toEqual({ active: 'degree', fingersDisabled: true });
  });

  it('keeps the selected marker when a voicing is on the board', () => {
    expect(chordMarkerState('finger', true)).toEqual({ active: 'finger', fingersDisabled: false });
    expect(chordMarkerState('note', true)).toEqual({ active: 'note', fingersDisabled: false });
  });
});
