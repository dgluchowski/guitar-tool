import { useEffect, useMemo, useRef, useState } from 'react';
import ChordView from './ChordView';
import { ROOTS, rootOptionLabel } from '../utils/catalog';
import { resolveProgression, type KeyMode } from '../utils/keys';
import { notesForChord, selectProgressionVoicings, voicePitchClasses, type NeckZoneChoice } from '../utils/engine';
import { noteAtFret } from '../utils/notes';
import { playProgression, stopAll } from '../utils/audio';

interface Props {
  tuning: string[];
  leftHanded: boolean;
  numFrets: number;
  keyTonic: string;
  keyMode: KeyMode;
  progression: string[];
  selectedChord: string;
  onSelectChord: (symbol: string) => void;
  onKeyChange: (patch: { keyTonic?: string; keyMode?: KeyMode }) => void;
  onProgressionChange: (numerals: string[]) => void;
}

const PRESETS: { label: string; numerals: string[] }[] = [
  { label: 'I–V–vi–IV (pop)', numerals: ['I', 'V', 'vi', 'IV'] },
  { label: 'I–IV–V (rock/blues)', numerals: ['I', 'IV', 'V'] },
  { label: 'ii–V–I (jazz)', numerals: ['ii', 'V7', 'I'] },
  { label: 'I–vi–IV–V (50s)', numerals: ['I', 'vi', 'IV', 'V'] },
  { label: 'i–bVII–bVI–V (minor)', numerals: ['i', 'bVII', 'bVI', 'V'] },
  { label: '12-bar blues', numerals: ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'] },
];

export function Progressions({
  tuning,
  leftHanded,
  numFrets,
  keyTonic,
  keyMode,
  progression,
  selectedChord,
  onSelectChord,
  onKeyChange,
  onProgressionChange,
}: Props) {
  const [bpm, setBpm] = useState(90);
  const [loop, setLoop] = useState(false);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const [neck, setNeck] = useState<NeckZoneChoice>('open');

  const chords = useMemo(
    () => resolveProgression(progression, keyTonic, keyMode),
    [progression, keyTonic, keyMode],
  );

  // Which preset (if any) the current numerals match, so the dropdown shows it.
  const currentPreset = useMemo(
    () =>
      PRESETS.find(
        (p) => p.numerals.length === progression.length && p.numerals.every((n, i) => n === progression[i]),
      )?.label ?? '',
    [progression],
  );

  const progressionShapes = useMemo(
    () => selectProgressionVoicings(chords, tuning, numFrets, neck),
    [chords, tuning, numFrets, neck],
  );

  useEffect(() => () => stopAll(), []);

  // Stop a running progression when the notes it was scheduled with change.
  // The flag is cleared during render (same pattern as a changed chord resetting
  // its voicing) and the effect performs the actual stop, only while playing.
  const playbackSettings = `${keyTonic}|${keyMode}|${neck}|${bpm}|${tuning.join(',')}|${progression.join('\u0001')}`;
  const [trackedPlayback, setTrackedPlayback] = useState(playbackSettings);
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  if (trackedPlayback !== playbackSettings) {
    setTrackedPlayback(playbackSettings);
    if (isPlaying) {
      setIsPlaying(false);
      setPlayingIndex(-1);
    }
  }
  useEffect(() => {
    return () => {
      if (isPlayingRef.current) stopAll();
    };
  }, [playbackSettings]);

  const play = async () => {
    const steps = chords.map((c, i) => {
      const shape = progressionShapes[i];
      if (shape) {
        const notes = shape.positions
          .slice()
          .sort((a, b) => a.string - b.string)
          .map((p) => noteAtFret(tuning[p.string], p.fret));
        return { notes };
      }
      const set = notesForChord(c);
      return { notes: set.pitches.length ? voicePitchClasses(set.pitches.map((p) => p.pc)) : [] };
    });
    if (!steps.length) return;
    setIsPlaying(true);
    await playProgression(steps, {
      bpm,
      beatsPerChord: 4,
      loop,
      onStep: (i) => {
        setPlayingIndex(i);
        if (i === -1) setIsPlaying(false);
        else if (chords[i]) {
          setPinnedIndex(i);
          onSelectChord(chords[i]);
        }
      },
    });
  };

  const stop = () => {
    stopAll();
    setIsPlaying(false);
    setPlayingIndex(-1);
  };

  const showStep = (index: number) => {
    const symbol = chords[index];
    if (!symbol) return;
    setPinnedIndex(index);
    onSelectChord(symbol);
  };

  const editNumeral = (i: number, value: string) => {
    const next = [...progression];
    next[i] = value;
    onProgressionChange(next);
  };

  const shownIndex = isPlaying && playingIndex >= 0 ? playingIndex : pinnedIndex;
  const overrideShape = shownIndex != null ? progressionShapes[shownIndex] ?? null : null;

  return (
    <div className="stack">
      <div className="panel toolbar">
        <label className="field-inline">
          Key
          <select value={keyTonic} onChange={(e) => onKeyChange({ keyTonic: e.target.value })} className="control">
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
        </label>

        <label className="field-inline">
          Preset
          <select
            value={currentPreset}
            onChange={(e) => {
              const p = PRESETS.find((x) => x.label === e.target.value);
              if (p) onProgressionChange(p.numerals);
            }}
            className="control"
          >
            <option value="">Choose…</option>
            {PRESETS.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field-inline">
          Neck
          <select
            value={neck}
            onChange={(e) => setNeck(e.target.value as NeckZoneChoice)}
            className="control"
            aria-label="Neck zone"
          >
            <option value="open">Open / Low</option>
            <option value="mid">Mid Neck (4–8)</option>
            <option value="high">High Neck (8–12)</option>
            <option value="smooth">Smooth Voice Leading</option>
          </select>
        </label>

        <label className="field-inline">
          Tempo
          <input type="range" min={40} max={200} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
          <span className="mono bpm">{bpm} bpm</span>
        </label>

        <label className="check">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
          Loop
        </label>

        {isPlaying ? (
          <button type="button" onClick={stop} className="btn btn-danger">
            ■ Stop
          </button>
        ) : (
          <button type="button" onClick={play} className="btn btn-primary">
            ▶ Play progression
          </button>
        )}
      </div>

      <div className="panel">
        <div className="panel-title">Progression (Roman numerals)</div>
        <div className="chip-row">
          {progression.map((rn, i) => (
            <div key={i} className={shownIndex === i ? 'numeral is-active' : 'numeral'}>
              <input
                value={rn}
                onChange={(e) => editNumeral(i, e.target.value)}
                className="control numeral-input"
                aria-label={`Chord ${i + 1} numeral`}
              />
              <button type="button" onClick={() => showStep(i)} className="link" disabled={!chords[i]}>
                {chords[i] || '?'}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => onProgressionChange([...progression, 'I'])} className="btn">
            + Add
          </button>
          {progression.length > 1 && (
            <button type="button" onClick={() => onProgressionChange(progression.slice(0, -1))} className="btn">
              − Remove
            </button>
          )}
        </div>
        <p className="hint">
          Edit numerals (e.g. I, ii, V7, vii°, bVII). vii° is a diminished triad, iiø7 and ii°7 are
          half-diminished (m7b5), and viidim7 is fully diminished (dim7). Click a chord name to show it on the
          fretboard.
        </p>
      </div>

      <ChordView
        chordSymbol={selectedChord}
        tuning={tuning}
        leftHanded={leftHanded}
        numFrets={numFrets}
        overrideShape={overrideShape}
        onOverrideClear={() => setPinnedIndex(null)}
      />
    </div>
  );
}

export default Progressions;
