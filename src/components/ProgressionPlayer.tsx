import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveProgression, type KeyMode } from '../utils/keys';
import { notesForChord, selectProgressionVoicings, voicePitchClasses, type ChordShape } from '../utils/engine';
import { noteAtFret, type Instrument } from '../utils/notes';
import { playProgression, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';
import { bassFeelBeats, defaultFeelFor } from '../utils/bassPlayback';
import { playerPlaybackKey } from '../utils/playbackKey';
import TempoControl from './TempoControl';

interface Props {
  numerals: string[];
  keyTonic: string;
  keyMode: KeyMode;
  /** Called when the user clicks a chord chip (or playback advances), with the shape being played. */
  onSelectChord?: (symbol: string, shape: ChordShape | null) => void;
  beatsPerChord?: number;
  /** When set, playback uses a fretted shape in the open zone instead of a pitch-class stack. */
  tuning?: string[];
  instrument?: Instrument;
  numFrets?: number;
}

/**
 * Compact, self-contained progression player: resolves Roman numerals to chords
 * in a key, shows clickable chord chips, and plays them with a tempo control.
 * Reused by the Progressions tab presets and by genre lessons.
 */
export function ProgressionPlayer({
  numerals,
  keyTonic,
  keyMode,
  onSelectChord,
  beatsPerChord = 4,
  tuning,
  instrument,
  numFrets = 15,
}: Props) {
  const [bpm, setBpm] = useState(90);
  const [loop, setLoop] = useState(false);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);

  const chords = useMemo(
    () => resolveProgression(numerals, keyTonic, keyMode),
    [numerals, keyTonic, keyMode],
  );

  const shapes = useMemo(
    () => (tuning && tuning.length >= 2 ? selectProgressionVoicings(chords, tuning, numFrets, 'open', instrument) : null),
    [chords, instrument, numFrets, tuning],
  );

  const progressionKey = playerPlaybackKey({ keyTonic, keyMode, numerals, tuning, numFrets });
  const [trackedKey, setTrackedKey] = useState(progressionKey);
  if (trackedKey !== progressionKey) {
    setTrackedKey(progressionKey);
    setIsPlaying(false);
    setPlayingIndex(-1);
  }

  // Stop audio when the progression changes or the player unmounts.
  useEffect(() => () => stopAll(), [progressionKey]);

  const choose = (index: number) => {
    const symbol = chords[index];
    if (!symbol) return;
    onSelectChord?.(symbol, shapes?.[index] ?? null);
  };

  const play = async () => {
    const feel = defaultFeelFor(instrument ?? 'guitar');
    const steps = chords.map((c, i) => {
      const shape = shapes?.[i];
      let notes: string[];
      if (shape && tuning) {
        notes = shape.positions
          .slice()
          .sort((a, b) => a.string - b.string)
          .map((p) => noteAtFret(tuning[p.string], p.fret));
      } else {
        const set = notesForChord(c);
        notes = set.pitches.length ? voicePitchClasses(set.pitches.map((p) => p.pc), instrument === 'bass' ? 1 : 3) : [];
      }
      const beats = instrument === 'bass' ? bassFeelBeats(notes, c, feel, beatsPerChord) : [];
      return beats.length ? { notes, beats } : { notes };
    });
    setIsPlaying(true);
    await playProgression(steps, {
      getBpm: () => bpmRef.current,
      beatsPerChord,
      getLoop: () => loopRef.current,
      onStep: (i) => {
        setPlayingIndex(i);
        if (i === -1) setIsPlaying(false);
        else choose(i);
      },
    });
  };

  const stop = () => {
    stopAll();
    setIsPlaying(false);
    setPlayingIndex(-1);
  };

  const setTempo = (next: number) => {
    bpmRef.current = next;
    setBpm(next);
  };

  return (
    <div className="stack-sm">
      <div className="toolbar">
        {isPlaying ? (
          <button type="button" onClick={stop} className="btn btn-danger">
            ■ Stop
          </button>
        ) : (
          <button type="button" onClick={play} className="btn btn-primary">
            ▶ Play
          </button>
        )}
        <TempoControl value={bpm} min={40} max={200} onChange={setTempo} />
        <ToneSelect hidden={instrument === 'bass'} />
        <label className="check">
          <input
            type="checkbox"
            checked={loop}
            onChange={(event) => {
              loopRef.current = event.target.checked;
              setLoop(event.target.checked);
            }}
          />
          Loop
        </label>
      </div>

      <div className="chip-row">
        {numerals.map((rn, i) => (
          <button
            key={i}
            type="button"
            onClick={() => choose(i)}
            className="chip"
            aria-pressed={playingIndex === i}
          >
            <span className="mono faint small">{rn}</span>
            <span>{chords[i] || '?'}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default ProgressionPlayer;
