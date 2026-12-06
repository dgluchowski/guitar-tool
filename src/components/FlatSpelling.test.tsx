import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { notesForScale } from '../utils/engine';
import ChordView from './ChordView';
import Dictionary from './Dictionary';
import Explore from './Explore';
import { IdentifyResults, IdentifyView } from './IdentifyView';
import Progressions from './Progressions';
import ScaleView, { ScaleLegend } from './ScaleView';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const HALF_STEP = ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];

function textOf(html: string, className: string): string {
  const match = html.match(new RegExp(`class="${className}">([^<]*)<`));
  return match?.[1] ?? '';
}

describe('ScaleView spelling', () => {
  it('keeps C# major sharp in the title and the note list', () => {
    const html = renderToStaticMarkup(
      <ScaleView root="C#" scaleType="major" tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(textOf(html, 'title capitalize')).toBe('C# major');
    expect(textOf(html, 'muted')).toBe('C# · D# · F · F# · G# · A# · C');
    expect(textOf(html, 'muted')).not.toMatch(/Db|Eb|Gb|Ab|Bb/);
    expect(html).toContain('>Whole neck</option>');
    expect(html).not.toContain('Whole neck (');
    expect(html).toMatch(/Box 1 \(\d+–\d+\)/);
    expect(html).toMatch(/3NPS [^<]+ \(\d+–\d+\)/);
    expect(html).not.toContain('is-muted');
  });

  it('spells A#, Eb, Ab, and F as flat keys in the title and the notes', () => {
    const aSharp = renderToStaticMarkup(
      <ScaleView root="A#" scaleType="major" tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(textOf(aSharp, 'title capitalize')).toBe('Bb major');
    expect(textOf(aSharp, 'muted')).toBe('Bb · C · D · Eb · F · G · A');

    const eFlat = renderToStaticMarkup(
      <ScaleView root="Eb" scaleType="major" tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(textOf(eFlat, 'title capitalize')).toBe('Eb major');
    expect(textOf(eFlat, 'muted')).toContain('Ab');

    const fMajor = renderToStaticMarkup(
      <ScaleView root="F" scaleType="major" tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(textOf(fMajor, 'title capitalize')).toBe('F major');
    expect(textOf(fMajor, 'muted')).toBe('F · G · A · Bb · C · D · E');
  });

  it('lets a flat tuning spell C# with flats, including the title', () => {
    const html = renderToStaticMarkup(
      <ScaleView root="C#" scaleType="major" tuning={HALF_STEP} leftHanded={false} numFrets={15} />,
    );
    expect(textOf(html, 'title capitalize')).toBe('Db major');
    expect(textOf(html, 'muted')).toBe('Db · Eb · F · Gb · Ab · Bb · C');
  });
});

describe('ScaleLegend', () => {
  it('dims tones outside the selected chord with the muted swatch', () => {
    const pitches = notesForScale('C', 'major').pitches;
    const html = renderToStaticMarkup(<ScaleLegend pitches={pitches} flats={false} chordChromas={[0, 4, 7]} />);
    const items = [...html.matchAll(/class="(legend-item(?: is-muted)?)"><span class="swatch" style="background:([^"]+)"><\/span>([^<]+)/g)];
    const byNote = Object.fromEntries(items.map((item) => [item[3].trim(), { cls: item[1], color: item[2] }]));
    expect(byNote.C.cls).toBe('legend-item');
    expect(byNote.E.cls).toBe('legend-item');
    expect(byNote.G.cls).toBe('legend-item');
    expect(byNote.D.cls).toBe('legend-item is-muted');
    expect(byNote.F.cls).toBe('legend-item is-muted');
    expect(byNote.D.color.toLowerCase()).toBe('#c4bfb4');
    expect(byNote.C.color.toLowerCase()).not.toBe('#c4bfb4');
  });

  it('leaves every tone active when the chord filter is off', () => {
    const pitches = notesForScale('C', 'major').pitches;
    const html = renderToStaticMarkup(<ScaleLegend pitches={pitches} flats={false} chordChromas={null} />);
    expect(html).not.toContain('is-muted');
  });
});

describe('root dropdowns', () => {
  it('keeps sharp option values and shows enharmonic labels', () => {
    const html = renderToStaticMarkup(
      <Explore
        mode="chord"
        root="A#"
        quality=""
        scaleType="major"
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        onChange={() => {}}
      />,
    );
    expect(html).toContain('<option value="C#">Db / C#</option>');
    expect(html).toContain('<option value="D#">Eb / D#</option>');
    expect(html).toContain('<option value="F#">F# / Gb</option>');
    expect(html).toContain('<option value="G#">Ab / G#</option>');
    expect(html).toContain('<option value="A#" selected="">Bb / A#</option>');
    expect(html).toContain('<option value="C">C</option>');
  });
});

describe('Dictionary matrix', () => {
  it('respells flat-key rows and still selects the sharp symbol', () => {
    const html = renderToStaticMarkup(
      <Dictionary
        root="A#"
        quality=""
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="C#"
        keyMode="major"
        onSelectChord={() => {}}
        onKeyChange={() => {}}
      />,
    );
    const table = html.slice(html.indexOf('<table'), html.indexOf('</table>'));
    expect(table).toContain('>Bb<');
    expect(table).toContain('>Eb<');
    expect(table).toContain('>Ab<');
    expect(table).toContain('>C#<');
    expect(table).toContain('>F#<');
    expect(table).toContain('Bbmaj7');
    expect(table).toContain('C#m');
    expect(table).not.toContain('A#');
    expect(table).not.toContain('D#');
    expect(table).not.toContain('G#');
    expect(table).not.toContain('Db');
    expect(table).not.toContain('Gb');
    expect(table).toMatch(/aria-pressed="true"[^>]*>Bb</);
  });
});

describe('Identify results', () => {
  it('uses a different sentence once two notes have no match', () => {
    const empty = renderToStaticMarkup(
      <IdentifyView tuning={STANDARD} leftHanded={false} numFrets={15} onOpenChord={() => {}} />,
    );
    expect(empty).toContain('Select at least two notes. The lowest sounding string is the bass.');
    expect(empty).not.toContain('These notes do not match a chord.');

    const none = renderToStaticMarkup(
      <IdentifyResults noteCount={3} symbols={[]} flats={false} onOpen={() => {}} />,
    );
    expect(none).toContain('These notes do not match a chord. The lowest sounding string is the bass.');
    expect(none).not.toContain('Select at least two notes');

    const one = renderToStaticMarkup(
      <IdentifyResults noteCount={1} symbols={[]} flats={false} onOpen={() => {}} />,
    );
    expect(one).toContain('Select at least two notes. The lowest sounding string is the bass.');
  });

  it('opens a slash chord as its base symbol and explains an unknown quality', () => {
    const slash = renderToStaticMarkup(
      <IdentifyResults noteCount={3} symbols={['CM/E', 'C6/9']} flats={false} onOpen={() => {}} />,
    );
    expect(slash).toContain('>Open C<');
    expect(slash).toContain('>Open C6/9<');
    expect(slash).not.toContain('Open is unavailable');

    const unknown = renderToStaticMarkup(
      <IdentifyResults noteCount={3} symbols={['Em#5']} flats={false} onOpen={() => {}} />,
    );
    expect(unknown).toContain('disabled=""');
    expect(unknown).toContain('title="Open is unavailable because this quality is not in the chord dictionary"');
    expect(unknown).toContain('>Open Em#5<');

    const flat = renderToStaticMarkup(
      <IdentifyResults noteCount={2} symbols={['A#m/C']} flats onOpen={() => {}} />,
    );
    expect(flat).toContain('>Open Bbm<');
  });
});

describe('ChordView fingers', () => {
  it('disables Fingers and shows Degrees when every tone is on the board', () => {
    const html = renderToStaticMarkup(
      <ChordView chordSymbol="C" tuning={['E2']} leftHanded={false} numFrets={15} />,
    );
    expect(html).toContain('title="Select a single voicing to see fingerings"');
    expect(html).toMatch(/disabled=""[^>]*>Fingers</);
    expect(html).toContain('aria-pressed="true">Degrees');
    expect(html).not.toContain('aria-pressed="true">Fingers');
  });

  it('leaves Fingers available when a voicing is selected', () => {
    const html = renderToStaticMarkup(
      <ChordView chordSymbol="C" tuning={STANDARD} leftHanded={false} numFrets={15} />,
    );
    expect(html).not.toContain('Select a single voicing to see fingerings');
    expect(html).toContain('>Fingers<');
    expect(html).not.toMatch(/disabled=""[^>]*>Fingers</);
  });
});

describe('progression numeral hint', () => {
  it('documents the half-diminished °7 convention without remapping it', () => {
    const html = renderToStaticMarkup(
      <Progressions
        tuning={STANDARD}
        leftHanded={false}
        numFrets={15}
        keyTonic="A#"
        keyMode="major"
        progression={['I', 'V']}
        selectedChord="Bb"
        onSelectChord={() => {}}
        onKeyChange={() => {}}
        onProgressionChange={() => {}}
      />,
    );
    expect(html).toContain('vii° is a diminished triad');
    expect(html).toContain('iiø7 and ii°7 are');
    expect(html).toContain('half-diminished (m7b5)');
    expect(html).toContain('viidim7 is fully diminished (dim7)');
    expect(html).toContain('<option value="A#" selected="">Bb / A#</option>');
  });
});
