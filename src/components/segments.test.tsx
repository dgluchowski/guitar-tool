import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Explore from './Explore';
import Practice from './Practice';

describe('segment groups', () => {
  it('names the Explore and Practice controls', () => {
    const explore = renderToStaticMarkup(
      <Explore
        mode="identify"
        root="C"
        quality=""
        scaleType="major"
        tuning={['E2', 'A2', 'D3', 'G3', 'B3', 'E4']}
        leftHanded={false}
        numFrets={15}
        onChange={() => {}}
      />,
    );
    expect(explore).toContain('role="group" aria-label="Explore mode"');

    const practice = renderToStaticMarkup(
      <Practice
        tuning={['E2', 'A2', 'D3', 'G3', 'B3', 'E4']}
        leftHanded={false}
        numFrets={15}
        tool="metronome"
        onToolChange={() => {}}
      />,
    );
    expect(practice).toContain('role="group" aria-label="Practice tool"');
  });
});
