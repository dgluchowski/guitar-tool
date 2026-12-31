import { useMemo, useState } from 'react';
import Fretboard, { type HighlightMap } from './Fretboard';
import { notesForScale, voicePitchClasses } from '../utils/engine';
import { colorForDegree } from '../utils/colors';
import { playChord, playSequence, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';
import { scaleUsesFlats, spellChordSymbol, spellPitchClass, type Instrument } from '../utils/notes';
import { chordsInScale, positionOptionLabel, scalePositions, scaleToneMatchesChord } from '../utils/scalePositions';

interface Props {
  root: string;
  scaleType: string;
  tuning: string[];
  instrument?: Instrument;
  leftHanded: boolean;
  numFrets: number;
}

/** Scale tones that are not part of the highlighted chord. */
const MUTED_TONE = '#c4bfb4';

/** Title uses the same flat/sharp choice as the notes, markers, and legend. */
function spellScaleRoot(root: string, tuning: string[]): string {
  return spellPitchClass(root, scaleUsesFlats(root, tuning));
}

export function ScaleLegend({
  pitches,
  flats,
  chordChromas,
}: {
  pitches: { pc: string; chroma: number; degree: string }[];
  flats: boolean;
  chordChromas: readonly number[] | null;
}) {
  return (
    <div className="legend">
      {pitches.map((p) => {
        const inChord = scaleToneMatchesChord(p.chroma, chordChromas);
        return (
          <span key={p.pc} className={inChord ? 'legend-item' : 'legend-item is-muted'}>
            <span className="swatch" style={{ background: inChord ? colorForDegree(p.degree) : MUTED_TONE }} />
            {spellPitchClass(p.pc, flats)} <span className="faint">({p.degree})</span>
          </span>
        );
      })}
    </div>
  );
}

export function ScaleView({ root, scaleType, tuning, instrument = 'guitar', leftHanded, numFrets }: Props) {
  const [posIdx, setPosIdx] = useState(0);
  const [chordIdx, setChordIdx] = useState(0);
  const [marker, setMarker] = useState<'degree' | 'note'>('degree');
  const scaleKey = `${root}|${scaleType}`;
  const [trackedScale, setTrackedScale] = useState(scaleKey);
  if (trackedScale !== scaleKey) {
    setTrackedScale(scaleKey);
    setChordIdx(0);
  }

  const noteSet = useMemo(() => notesForScale(root, scaleType), [root, scaleType]);
  const positions = useMemo(
    () => scalePositions(root, scaleType, tuning, numFrets),
    [root, scaleType, tuning, numFrets],
  );
  const chords = useMemo(() => chordsInScale(root, scaleType), [root, scaleType]);
  const useFlats = scaleUsesFlats(root, tuning);
  const safePos = positions.length ? Math.min(posIdx, positions.length - 1) : 0;
  const safeChord = chordIdx === 0 || chordIdx > chords.length ? 0 : chordIdx;
  const chordChromas = useMemo(
    () => (safeChord > 0 ? (chords[safeChord - 1]?.chromas ?? []) : null),
    [chords, safeChord],
  );

  const highlightedNotes: HighlightMap = useMemo(() => {
    const map: HighlightMap = {};
    for (const p of noteSet.pitches) {
      const inChord = scaleToneMatchesChord(p.chroma, chordChromas);
      map[p.pc] = {
        color: inChord ? colorForDegree(p.degree) : MUTED_TONE,
        label: marker === 'note' ? spellPitchClass(p.pc, useFlats) : p.degree,
      };
    }
    return map;
  }, [chordChromas, marker, noteSet, useFlats]);

  const range = positions[safePos]?.range ?? [0, numFrets];
  const fretRange: [number, number] = [range[0], Math.min(range[1], numFrets)];

  const playScale = () => {
    const asc = voicePitchClasses(noteSet.pitches.map((p) => p.pc), 3);
    // add the octave root on top for a complete run
    const octaveRoot = noteSet.pitches[0] ? voicePitchClasses([noteSet.pitches[0].pc], 4)[0] : null;
    playSequence(octaveRoot ? [...asc, octaveRoot] : asc);
  };

  if (!noteSet.pitches.length) {
    return (
      <div className="alert">
        Unknown scale: {root} {scaleType}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <span className="title capitalize">
          {spellScaleRoot(root, tuning)} {scaleType}
        </span>
        <span className="muted">{noteSet.pitches.map((p) => spellPitchClass(p.pc, useFlats)).join(' · ')}</span>
        <button type="button" onClick={playScale} className="btn btn-primary">
          ▶ Play scale
        </button>
        <ToneSelect hidden={instrument === 'bass'} />
        <div className="seg" role="group" aria-label="Fretboard marker text">
          {(
            [
              ['degree', 'Degrees'],
              ['note', 'Notes'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setMarker(id)} aria-pressed={marker === id}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <details className="panel options-panel">
        <summary className="options-summary">Options</summary>
        <div className="toolbar options-body">
          <label className="field-inline">
            Position
            <select value={safePos} onChange={(e) => setPosIdx(Number(e.target.value))} className="control">
              {positions.map((p, i) => (
                <option key={p.id} value={i}>
                  {positionOptionLabel(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="field-inline">
            Chord
            <select value={safeChord} onChange={(e) => setChordIdx(Number(e.target.value))} className="control">
              <option value={0}>All scale tones</option>
              {chords.map((chord, i) => (
                <option key={`${chord.degree}-${chord.symbol}`} value={i + 1}>
                  {chord.degree} · {spellChordSymbol(chord.symbol, useFlats)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>

      <div className="panel">
        <Fretboard
          tuning={tuning}
          instrument={instrument}
          numFrets={numFrets}
          fretRange={fretRange}
          leftHanded={leftHanded}
          highlightedNotes={highlightedNotes}
          showAllNotes
          spellFlats={useFlats}
          onCellClick={(_stringIndex, _fret, note) => {
            stopAll();
            void playChord([note], '8n');
          }}
        />
        <ScaleLegend pitches={noteSet.pitches} flats={useFlats} chordChromas={chordChromas} />
      </div>
    </div>
  );
}

export default ScaleView;
