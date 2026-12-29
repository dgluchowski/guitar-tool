import { useState } from 'react';
import { Chord } from 'tonal';
import Fretboard, { type CellMarker } from './Fretboard';
import { CHORD_QUALITIES, identifyStatusCopy, openChordTarget } from '../utils/catalog';
import { degreeLabel } from '../utils/engine';
import { noteAtFret, spellChordSymbol, spellPitchClass, tuningUsesFlats, type Instrument } from '../utils/notes';
import { playChord, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';

interface Props {
  tuning: string[];
  instrument?: Instrument;
  leftHanded: boolean;
  numFrets: number;
  onOpenChord: (root: string, quality: string) => void;
}

const KNOWN_SUFFIXES = new Set(CHORD_QUALITIES.map((q) => q.suffix));
const OPEN_UNAVAILABLE = 'Open is unavailable because this quality is not in the chord dictionary';

export function IdentifyResults({
  noteCount,
  symbols,
  flats,
  onOpen,
}: {
  noteCount: number;
  symbols: string[];
  flats: boolean;
  onOpen: (root: string, quality: string) => void;
}) {
  if (symbols.length === 0) {
    return <p className="hint hint-flush">{identifyStatusCopy(noteCount)}</p>;
  }
  return (
    <div className="stack-sm">
      {symbols.map((symbol) => {
        const chord = Chord.get(symbol);
        const catalog = openChordTarget(symbol);
        const formula = (chord.intervals ?? []).map((interval) => degreeLabel(interval)).join(' · ');
        const canOpen = KNOWN_SUFFIXES.has(catalog.quality);
        const name = spellChordSymbol(catalog.display, flats);
        return (
          <div key={symbol} className="toolbar">
            <span className="strong">{name}</span>
            <span className="mono faint">{formula || chord.intervals?.join(' ')}</span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canOpen}
              title={canOpen ? undefined : OPEN_UNAVAILABLE}
              onClick={() => onOpen(catalog.root, catalog.quality)}
            >
              Open {name}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function IdentifyView({ tuning, instrument = 'guitar', leftHanded, numFrets, onOpenChord }: Props) {
  const tuningKey = tuning.join(',');
  const [trackedKey, setTrackedKey] = useState(tuningKey);
  const [frets, setFrets] = useState<(number | null)[]>(() => tuning.map(() => null));
  if (trackedKey !== tuningKey) {
    setTrackedKey(tuningKey);
    setFrets(tuning.map(() => null));
  }

  const flats = tuningUsesFlats(tuning);
  const sounding = frets.flatMap((fret, stringIndex) =>
    fret == null ? [] : [{ stringIndex, fret, note: noteAtFret(tuning[stringIndex], fret) }],
  );
  const detected = sounding.length >= 2 ? Chord.detect(sounding.map((n) => n.note)).slice(0, 4) : [];

  const positions: CellMarker[] = sounding.map((n) => {
    const pc = spellPitchClass(n.note, flats);
    return { string: n.stringIndex, fret: n.fret, color: '#D55E00', label: pc };
  });
  const mutedStrings = frets.flatMap((fret, index) => (fret == null ? [index] : []));

  const toggle = (stringIndex: number, fret: number) => {
    const selecting = frets[stringIndex] !== fret;
    setFrets((current) => {
      const next = current.length === tuning.length ? [...current] : tuning.map(() => null);
      next[stringIndex] = next[stringIndex] === fret ? null : fret;
      return next;
    });
    if (selecting) {
      stopAll();
      void playChord([noteAtFret(tuning[stringIndex], fret)], '8n');
    }
  };

  return (
    <div className="stack">
      <div className="toolbar">
        <span className="title">Identify</span>
        <span className="muted">Click a fret on each string. Click it again to mute that string.</span>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!sounding.length}
          onClick={() => {
            stopAll();
            void playChord(sounding.map((n) => n.note));
          }}
        >
          ▶ Play chord
        </button>
        <ToneSelect hidden={instrument === 'bass'} />
        <button type="button" className="btn" onClick={() => setFrets(tuning.map(() => null))} disabled={!sounding.length}>
          Clear
        </button>
      </div>

      <div className="panel">
        <Fretboard
          tuning={tuning}
          instrument={instrument}
          numFrets={numFrets}
          fretRange={[0, numFrets]}
          leftHanded={leftHanded}
          showAllNotes
          spellFlats={flats}
          positions={positions}
          mutedStrings={mutedStrings}
          onCellClick={(stringIndex, fret) => toggle(stringIndex, fret)}
        />
      </div>

      <div className="panel stack-sm">
        <div className="panel-title">Detected chords</div>
        <IdentifyResults
          noteCount={sounding.length}
          symbols={detected}
          flats={flats}
          onOpen={onOpenChord}
        />
      </div>
    </div>
  );
}

export default IdentifyView;
