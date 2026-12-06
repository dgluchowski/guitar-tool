import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Genres, { LessonContentView } from './Genres';

const handlers = {
  onGenreChange: () => {},
  onLessonChange: () => {},
  onUseTuning: () => {},
  onOpenChord: () => {},
  onOpenScale: () => {},
  onOpenProgression: () => {},
};

describe('enharmonic tuning in use', () => {
  it('disables Open E when the current tuning is the same pitches spelled with Ab', () => {
    const html = renderToStaticMarkup(
      <Genres
        tuning={['E2', 'B2', 'E3', 'Ab3', 'B3', 'E4']}
        leftHanded={false}
        numFrets={15}
        genreId="blues"
        lessonId={null}
        {...handlers}
      />,
    );
    expect(html.match(/>✓ In use</g)).toHaveLength(1);
    expect(html).toMatch(/disabled=""[^>]*>✓ In use</);
    expect(html.match(/>Use</g)).toHaveLength(2);
  });

  it('marks a lesson tuning in use when Db and C# name the same strings', () => {
    const flats = ['Db2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];
    const sharps = ['C#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4'];
    const match = renderToStaticMarkup(
      <LessonContentView
        lessonId="drop-db"
        content={{ kind: 'tuning', name: 'Drop Db', strings: flats }}
        tuning={sharps}
        leftHanded={false}
        numFrets={15}
        onUseTuning={() => {}}
      />,
    );
    expect(match).toMatch(/<button[^>]*disabled=""[^>]*>✓ In use<\/button>/);
    expect(match).not.toContain('Use this tuning');

    const idle = renderToStaticMarkup(
      <LessonContentView
        lessonId="drop-db"
        content={{ kind: 'tuning', name: 'Drop Db', strings: flats }}
        tuning={['E2', 'A2', 'D3', 'G3', 'B3', 'E4']}
        leftHanded={false}
        numFrets={15}
        onUseTuning={() => {}}
      />,
    );
    expect(idle).toContain('>Use this tuning<');
    expect(idle).not.toContain('disabled');
    expect(idle).not.toContain('✓ In use');
  });
});
