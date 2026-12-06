import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Fretboard from './Fretboard';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const FLAT = ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];

function tabCounts(html: string) {
  return {
    zero: (html.match(/tabindex="0"/g) ?? []).length,
    minus: (html.match(/tabindex="-1"/g) ?? []).length,
    buttons: (html.match(/role="button"/g) ?? []).length,
  };
}

function activeTag(html: string): string {
  const at = html.indexOf('tabindex="0"');
  const start = html.lastIndexOf('<g', at);
  const end = html.indexOf('>', at);
  return html.slice(start, end);
}

describe('fretboard roving tabindex', () => {
  it('puts tabIndex 0 on one cell and -1 on the rest', () => {
    const html = renderToStaticMarkup(
      <Fretboard
        tuning={['E2', 'A2']}
        numFrets={2}
        fretRange={[0, 2]}
        showAllNotes
        onCellClick={() => {}}
      />,
    );
    // Two strings, frets 0–2.
    expect(tabCounts(html)).toEqual({ zero: 1, minus: 5, buttons: 6 });
    expect(activeTag(html)).toContain('aria-label="A2 string, fret 0, A"');
  });

  it('starts on the visual top-left cell when the neck is mirrored', () => {
    const html = renderToStaticMarkup(
      <Fretboard
        tuning={['E2', 'A2']}
        numFrets={2}
        fretRange={[0, 2]}
        leftHanded
        showAllNotes
        onCellClick={() => {}}
      />,
    );
    expect(tabCounts(html).zero).toBe(1);
    expect(activeTag(html)).toContain('aria-label="A2 string, fret 2, B"');
  });

  it('does not give the background cell a second tab stop under a position marker', () => {
    const html = renderToStaticMarkup(
      <Fretboard
        tuning={['E2', 'A2']}
        numFrets={2}
        fretRange={[0, 2]}
        showAllNotes
        positions={[{ string: 0, fret: 0, color: '#D55E00', label: 'R' }]}
        onCellClick={() => {}}
      />,
    );
    expect(tabCounts(html)).toEqual({ zero: 1, minus: 5, buttons: 6 });
    expect(html).toContain('aria-hidden="true"');
  });
});

describe('fretboard description spelling', () => {
  it('spells open strings with spellFlats instead of the stored accidental', () => {
    const sharp = renderToStaticMarkup(
      <Fretboard
        tuning={FLAT}
        spellFlats={false}
        positions={[{ string: 0, fret: 3, color: '#111', label: 'R' }]}
        mutedStrings={[1]}
        numFrets={3}
        fretRange={[0, 3]}
      />,
    );
    expect(sharp).toContain('D# string, fret 3 (R)');
    expect(sharp).toContain('Muted: G#');
    expect(sharp).not.toContain('Eb string');

    const flat = renderToStaticMarkup(
      <Fretboard
        tuning={FLAT}
        spellFlats
        positions={[{ string: 0, fret: 3, color: '#111', label: 'R' }]}
        mutedStrings={[1]}
        numFrets={3}
        fretRange={[0, 3]}
      />,
    );
    expect(flat).toContain('Eb string, fret 3 (R)');
    expect(flat).toContain('Muted: Ab');
    expect(flat).not.toContain('D# string');
  });

  it('keeps per-cell labels on the spelled pitch', () => {
    const html = renderToStaticMarkup(
      <Fretboard tuning={STANDARD} spellFlats numFrets={0} fretRange={[0, 0]} showAllNotes onCellClick={() => {}} />,
    );
    expect(html).toContain('aria-label="E2 string, fret 0, E"');
  });
});
