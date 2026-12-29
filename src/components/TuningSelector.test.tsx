import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TuningSelector from './TuningSelector';

const STANDARD = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const FLAT = ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'];

function selectByLabel(html: string, label: string): string {
  const match = html.match(new RegExp(`<select[^>]*aria-label="${label}"[^>]*>[\\s\\S]*?</select>`));
  return match?.[0] ?? '';
}

describe('custom string numbers', () => {
  it('numbers low E as 6 and high E as 1', () => {
    const html = renderToStaticMarkup(
      <TuningSelector
        instrument="guitar"
        onInstrumentChange={() => {}}
        tuning={STANDARD}
        custom
        onChange={() => {}}
        onCustomChange={() => {}}
      />,
    );
    const numbers = [...html.matchAll(/class="string-index">(\d+)</g)].map((match) => match[1]);
    expect(numbers).toEqual(['6', '5', '4', '3', '2', '1']);
    expect([...html.matchAll(/aria-label="String (\d+) pitch"/g)].map((match) => match[1])).toEqual([
      '6',
      '5',
      '4',
      '3',
      '2',
      '1',
    ]);
    expect(html).toContain('aria-label="String 6 octave"');
    expect(html).toContain('aria-label="Remove string 6"');
    expect(html).toContain('aria-label="Remove string 1"');
    expect(html).toContain('+ Low string');
    expect(html).toContain('+ High string');
    expect(html).not.toContain('− Low string');
    expect(html).not.toContain('− High string');
    expect(html).not.toContain('Import / Export');
    expect(html).not.toContain('Hide import/export');
  });
});

describe('instrument controls', () => {
  it('shows instrument, string count, and tuning without an import/export button', () => {
    const html = renderToStaticMarkup(
      <TuningSelector
        instrument="bass"
        onInstrumentChange={() => {}}
        tuning={['B0', 'E1', 'A1', 'D2', 'G2']}
        custom={false}
        onChange={() => {}}
        onCustomChange={() => {}}
      />,
    );
    expect(html).toContain('aria-label="Instrument"');
    expect(html).toContain('aria-label="String count"');
    expect(html).toContain('>Bass<');
    expect(html).toContain('>5<');
    expect(html).toContain('Standard');
    expect(html).not.toContain('Import / Export');
    expect(html).not.toContain('Hide import/export');
    expect(html).not.toContain('Tuning text to import');
    expect(html).not.toContain('Current tuning as text');
  });
});

describe('flat pitch dropdown', () => {
  it('keeps Eb in the pitch control instead of swapping it for D#', () => {
    const html = renderToStaticMarkup(
      <TuningSelector
        instrument="guitar"
        onInstrumentChange={() => {}}
        tuning={FLAT}
        custom
        onChange={() => {}}
        onCustomChange={() => {}}
      />,
    );
    const low = selectByLabel(html, 'String 6 pitch');
    expect(low).toContain('<option value="Eb" selected="">Eb</option>');
    expect(low).not.toContain('value="D#"');
    const fourth = selectByLabel(html, 'String 3 pitch');
    expect(fourth).toContain('<option value="Gb" selected="">Gb</option>');
    expect(fourth).not.toContain('value="F#"');
  });
});
