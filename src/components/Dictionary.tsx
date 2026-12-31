import { useMemo, useState } from 'react';
import ChordView from './ChordView';
import { ROOTS, CHORD_QUALITIES, rootOptionLabel, splitChordSymbol } from '../utils/catalog';
import { diatonicChords, type KeyMode } from '../utils/keys';
import { notesForDictionaryPlayback, showDictionaryStop } from '../utils/dictionaryPlayback';
import { playChord, playSequence, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';
import { Note } from 'tonal';
import { prefersFlatKey, spellKeyRoot, spellPitchClass, type Instrument } from '../utils/notes';

/** Same spelling as the tonic chord in the list. C# stays sharp; A# reads Bb. */
function headingRoot(keyTonic: string, tonicSymbol: string | undefined): string {
  const written = tonicSymbol?.match(/^[A-G](?:#|b)?/)?.[0];
  if (written) return written;
  const flat = prefersFlatKey(keyTonic) && Note.chroma(keyTonic) !== 1;
  return spellPitchClass(keyTonic, flat);
}

interface Props {
  root: string;
  quality: string;
  tuning: string[];
  instrument?: Instrument;
  leftHanded: boolean;
  numFrets: number;
  keyTonic: string;
  keyMode: KeyMode;
  onSelectChord: (symbol: string) => void;
  onKeyChange: (patch: { keyTonic?: string; keyMode?: KeyMode }) => void;
}

export function Dictionary({
  root,
  quality,
  tuning,
  instrument = 'guitar',
  leftHanded,
  numFrets,
  keyTonic,
  keyMode,
  onSelectChord,
  onKeyChange,
}: Props) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [filterByKey, setFilterByKey] = useState(false);
  const [oneAtATime, setOneAtATime] = useState(true);

  const qualities = useMemo(
    () => CHORD_QUALITIES.filter((q) => showAdvanced || q.beginner),
    [showAdvanced],
  );

  const diatonic = useMemo(() => diatonicChords(keyTonic, keyMode), [keyTonic, keyMode]);
  const currentSymbol = `${root}${quality}`;

  const select = (symbol: string) => {
    onSelectChord(symbol);
    const notes = notesForDictionaryPlayback(symbol, tuning, instrument);
    if (!notes.length) return;
    // "One at a time" cuts the previous chord; otherwise chords layer so you can
    // hear how they sound together.
    if (oneAtATime) stopAll();
    if (instrument === 'bass') void playSequence(notes, 0.28);
    else void playChord(notes);
  };

  return (
    <div className="stack">
      <details className="panel options-panel">
        <summary className="options-summary">Options</summary>
        <div className="toolbar options-body">
          <label className="check">
            <input type="checkbox" checked={filterByKey} onChange={(e) => setFilterByKey(e.target.checked)} />
            Filter by key
          </label>
          {filterByKey && (
            <div className="toolbar">
              <select
                value={keyTonic}
                onChange={(e) => onKeyChange({ keyTonic: e.target.value })}
                className="control"
                aria-label="Key tonic"
              >
                {ROOTS.map((r) => (
                  <option key={r} value={r}>
                    {rootOptionLabel(r)}
                  </option>
                ))}
              </select>
              <select
                value={keyMode}
                onChange={(e) => onKeyChange({ keyMode: e.target.value as KeyMode })}
                className="control"
                aria-label="Key mode"
              >
                <option value="major">major</option>
                <option value="minor">minor</option>
              </select>
            </div>
          )}
          {!filterByKey && (
            <label className="check">
              <input type="checkbox" checked={showAdvanced} onChange={(e) => setShowAdvanced(e.target.checked)} />
              Show advanced qualities
            </label>
          )}
          <label className="check" title="When on, each chord stops the previous one. Turn off to layer chords and hear them together.">
            <input type="checkbox" checked={oneAtATime} onChange={(e) => setOneAtATime(e.target.checked)} />
            One chord at a time
          </label>
          {showDictionaryStop(oneAtATime) && (
            <button type="button" className="btn btn-danger" onClick={() => stopAll()}>
              ■ Stop
            </button>
          )}
          <ToneSelect hidden={instrument === 'bass'} />
        </div>
      </details>

      {filterByKey ? (
        <div className="panel">
          <div className="panel-title">
            Diatonic chords of {headingRoot(keyTonic, diatonic[0]?.symbol)} {keyMode}
          </div>
          <div className="chip-row">
            {diatonic.map((d) => {
              const split = splitChordSymbol(d.symbol);
              return (
              <button
                key={d.roman}
                type="button"
                onClick={() => select(d.symbol)}
                aria-pressed={split.root === root && split.quality === quality}
                className="chip"
              >
                <span className="faint small">{d.roman}</span>
                <span>{d.symbol}</span>
              </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="panel table-scroll">
          <table className="dict-table">
            <thead>
              <tr>
                <th className="corner"></th>
                {qualities.map((q) => (
                  <th key={q.label}>{q.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROOTS.map((r) => {
                const label = spellKeyRoot(r);
                return (
                  <tr key={r}>
                    <th className="root">{label}</th>
                    {qualities.map((q) => {
                      const symbol = `${r}${q.suffix}`;
                      return (
                        <td key={q.label}>
                          <button
                            type="button"
                            onClick={() => select(symbol)}
                            aria-pressed={symbol === currentSymbol}
                            className="dict-cell"
                          >
                            {label}
                            {q.suffix}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ChordView chordSymbol={currentSymbol} tuning={tuning} instrument={instrument} leftHanded={leftHanded} numFrets={numFrets} />
    </div>
  );
}

export default Dictionary;
