import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../utils/notes';
import { listNeckVoicings } from '../utils/progressionUi';
import MiniChordDiagram from './MiniChordDiagram';

describe('MiniChordDiagram', () => {
  it('draws a readable chord box with nut, strings, and x/o marks', () => {
    const shape = listNeckVoicings('C', [...DEFAULT_TUNING.strings], 15)[0] ?? null;
    expect(shape).toBeTruthy();
    const html = renderToStaticMarkup(<MiniChordDiagram shape={shape} label="C diagram" />);
    expect(html).toContain('width="80"');
    expect(html).toContain('height="96"');
    expect(html).toContain('mini-chord-nut');
    expect(html).toContain('mini-chord-string');
    expect(html).toContain('mini-chord-fret');
    expect(html).toMatch(/mini-chord-mute[^>]*>×</);
    expect(html).toMatch(/mini-chord-open[^>]*>o</);
    expect(html).toContain('aria-label="C diagram"');
  });
});
