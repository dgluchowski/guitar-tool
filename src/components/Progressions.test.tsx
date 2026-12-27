import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Progressions from './Progressions';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const noop = () => {};

describe('Progressions view', () => {
  it('renders a pasted Em7–A7–D–Bm7 list with analysis and next-chord suggestions', () => {
    const html = renderToStaticMarkup(
      <Progressions
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="D"
        keyMode="major"
        progression={['Em7', 'A7', 'D', 'Bm7']}
        selectedChord="Bm7"
        onSelectChord={noop}
        onKeyChange={noop}
        onProgressionChange={noop}
      />,
    );
    expect(html).toContain('aria-label="Chord name or Roman numeral"');
    expect(html).toContain('aria-label="Chord 1"');
    expect(html).toContain('>Em7<');
    expect(html).toContain('>A7<');
    expect(html).toContain('>D<');
    expect(html).toContain('>Bm7<');
    expect(html).toContain('Suggested next');
    expect(html).toContain('Add chord');
  });

  it('keeps slash chords and accidentals visible after a mixed-separator list', () => {
    const html = renderToStaticMarkup(
      <Progressions
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="C"
        keyMode="major"
        progression={['F#m', 'Bb', 'Am/F#']}
        selectedChord="Am/F#"
        onSelectChord={noop}
        onKeyChange={noop}
        onProgressionChange={noop}
      />,
    );
    expect(html).toContain('>F#m<');
    expect(html).toContain('>Bb<');
    expect(html).toContain('>Am/F#<');
  });
});
