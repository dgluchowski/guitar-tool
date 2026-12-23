import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Dictionary from './Dictionary';
import EarQuiz from './EarQuiz';
import EarTraining from './EarTraining';
import Genres from './Genres';
import Metronome from './Metronome';
import NoteTrainer from './NoteTrainer';
import ProgressionPlayer from './ProgressionPlayer';
import Progressions from './Progressions';
import Tuner from './Tuner';
import type { EarQuestion } from '../utils/earExercises';
import { trainerIdleCopy } from '../utils/trainerCopy';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];

const noop = () => {};

describe('practice screens', () => {
  it('gives the metronome steppers, an exact tempo, and a start control', () => {
    const html = renderToStaticMarkup(<Metronome />);
    expect(html).toContain('▶ Start');
    expect(html).toContain('Tap tempo');
    expect(html).toContain('aria-label="Decrease tempo"');
    expect(html).toContain('aria-label="Increase tempo"');
    expect(html).toContain('type="number"');
    expect(html).toContain('aria-label="Tempo in beats per minute"');
    expect(html).toContain('value="90"');
    expect(html).not.toContain('Tap again');
    expect(html).not.toContain('Audio could not start');
    expect(html).toContain('Space starts and stops');
  });

  it('offers Play tonic and starts on Play for a session-tonic question', () => {
    const question: EarQuestion = {
      choices: ['1', '3', '5'],
      answerIndex: 0,
      reveal: 'Scale degree 1 — C3 over C3',
      notes: ['E3'],
      play: 'sequence',
      tonic: 'C3',
    };
    const html = renderToStaticMarkup(<EarQuiz make={() => question} storageKey="gt-test-ear-tonic" />);
    expect(html).toContain('▶ Play');
    expect(html).not.toContain('↻ Replay');
    expect(html).toContain('▶ Play tonic (C3)');
    expect(html).toContain('R or Space plays it again');
    expect(html).toContain('Enter loads the next question');
  });

  it('hides Play tonic until a question carries a session tonic', () => {
    const html = renderToStaticMarkup(<EarTraining />);
    expect(html).toContain('▶ Play');
    expect(html).not.toContain('▶ Play tonic');
    expect(html).toContain('Scale Degree');
  });

  it('exposes a meter and a reference tone before a string is locked', () => {
    const html = renderToStaticMarkup(<Tuner tuning={STANDARD} />);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuemin="-50"');
    expect(html).toContain('aria-valuemax="50"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('▶ Play E4');
    expect(html).toContain('>Auto<');
    expect(html.indexOf('role="meter"')).toBeGreaterThan(-1);
    expect(html.indexOf('role="meter"')).toBeLessThan(html.indexOf('Options'));
  });

  it('numbers strings from thick to thin and explains an empty natural window', () => {
    const html = renderToStaticMarkup(
      <NoteTrainer tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(html).toContain('6 · E2');
    expect(html).toContain('1 · E4');
    expect(html).not.toContain('1 · E2');
    expect(html).not.toContain('1 is lowest');
    expect(html).toContain('6 is the thickest string');
    expect(html).toContain('1 is the thinnest string');
    expect(html).toContain(trainerIdleCopy(false));
    expect(html).not.toContain(trainerIdleCopy(true));

    const empty = renderToStaticMarkup(
      <NoteTrainer tuning={['F#2']} leftHanded={false} numFrets={0} />,
    );
    expect(empty).toContain('No notes match this string/fret window with Naturals only enabled.');
    expect(empty).toContain('Widen the window or uncheck Naturals only.');
    expect(empty).toContain('class="alert"');
  });

  it('can delete any numeral, names an unrecognized one, and steps the tempo', () => {
    const html = renderToStaticMarkup(
      <Progressions
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="C"
        keyMode="major"
        progression={['I', 'not-a-chord', 'V']}
        selectedChord="C"
        onSelectChord={noop}
        onKeyChange={noop}
        onProgressionChange={noop}
      />,
    );
    expect(html).toContain('aria-label="Remove chord 1"');
    expect(html).toContain('aria-label="Remove chord 2"');
    expect(html).toContain('aria-label="Remove chord 3"');
    expect(html).toContain('>?</button>');
    expect(html).toContain('A ? means that numeral is not recognized');
    expect(html).toContain('Options');
    expect(html).toContain('aria-label="Decrease tempo"');
    expect(html).toContain('type="number"');
    expect(html).toContain('max="200"');
  });

  it('shows the last progression chord on the fretboard and one preview button per suggestion', () => {
    const html = renderToStaticMarkup(
      <Progressions
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="D"
        keyMode="major"
        progression={['Em7', 'A7']}
        selectedChord="C"
        onSelectChord={noop}
        onKeyChange={noop}
        onProgressionChange={noop}
      />,
    );
    expect(html).toContain('class="title">A7<');
    expect(html).not.toContain('class="title">C<');
    expect(html).toContain('aria-label="Preview D"');
    expect(html).not.toContain('Hear D alone');
    expect(html).not.toContain('Hear this chord alone');
    const previewButtons = html.match(/aria-label="Preview /g) ?? [];
    const suggestionAdds = html.match(/class="btn btn-primary btn-sm">Add</g) ?? [];
    expect(previewButtons.length).toBeGreaterThan(0);
    expect(previewButtons.length).toBe(suggestionAdds.length);
  });

  it('loops a lesson player without restarting when only the tempo would have changed', () => {
    const html = renderToStaticMarkup(
      <ProgressionPlayer numerals={['I', 'V']} keyTonic="C" keyMode="major" tuning={STANDARD} />,
    );
    expect(html).toContain('>Loop<');
    expect(html).toContain('aria-label="Decrease tempo"');
    expect(html).toContain('type="number"');
    expect(html).toContain('max="200"');
  });

  it('keeps dictionary layering quiet until chords are allowed to stack', () => {
    const html = renderToStaticMarkup(
      <Dictionary
        root="C"
        quality=""
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="C"
        keyMode="major"
        onSelectChord={noop}
        onKeyChange={noop}
      />,
    );
    expect(html).toContain('One chord at a time');
    expect(html).not.toContain('>■ Stop<');
  });

  it('mounts the lesson player for a progression lesson', () => {
    const html = renderToStaticMarkup(
      <Genres
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        genreId="jazz"
        lessonId="jazz-1"
        onGenreChange={noop}
        onLessonChange={noop}
        onUseTuning={noop}
        onOpenChord={noop}
        onOpenScale={noop}
        onOpenProgression={noop}
      />,
    );
    expect(html).toContain('The ii–V–I cadence');
    expect(html).toContain('>Loop<');
    expect(html).toContain('ii7');
  });
});
