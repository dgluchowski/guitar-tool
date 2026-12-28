import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Translator from './Translator';

describe('Translator', () => {
  it('offers a private drop zone, paste box, and public-domain examples', () => {
    const html = renderToStaticMarkup(<Translator tuning={['E2', 'A2', 'D3', 'G3', 'B3', 'E4']} numFrets={15} />);
    expect(html).toContain('Tab ↔ Notation');
    expect(html).toContain('100% in your browser — files never leave your device.');
    expect(html).toContain('Sor Op. 60 No. 1');
    expect(html).toContain('Carcassi Prelude 2');
    expect(html).toContain('Original riff');
    expect(html).toContain('translator-dropzone');
    expect(html).toContain('Paste ASCII tab');
  });

  it('offers the bass groove example in bass mode', () => {
    const html = renderToStaticMarkup(
      <Translator tuning={['E1', 'A1', 'D2', 'G2']} numFrets={15} instrument="bass" />,
    );
    expect(html).toContain('Bass groove');
    expect(html).not.toContain('Sor Op. 60 No. 1');
  });
});
