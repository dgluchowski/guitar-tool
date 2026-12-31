import { useEffect, useMemo, useRef, useState } from 'react';
import ChordView from './ChordView';
import MiniChordDiagram from './MiniChordDiagram';
import TempoControl from './TempoControl';
import { ROOTS, rootOptionLabel } from '../utils/catalog';
import { isChordSymbolToken, suggestChordCompletions } from '../utils/chordSymbol';
import {
  analyzeProgression,
  inferKeys,
  resolveMixedProgression,
  type NextChordSuggestion,
} from '../utils/harmonicAnalysis';
import type { KeyMode } from '../utils/keys';
import type { Instrument } from '../utils/notes';
import { notesForChord, voicePitchClasses, type NeckZoneChoice } from '../utils/engine';
import { playChord, playProgression, playSequence, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';
import { BASS_FEELS, bassArpeggioNotes, bassFeelBeats, defaultFeelFor, type BassFeel } from '../utils/bassPlayback';
import { progressionPlaybackKey } from '../utils/playbackKey';
import {
  SUGGESTION_PREVIEW_COUNT,
  clampVoicingIndex,
  frettedNotesForShape,
  listNeckVoicings,
  parseProgressionEntries,
  skippedChordNote,
  splitProgressionEntry,
  plainLanguageRole,
  rankedSuggestionList,
  resolveProgressionShapes,
  suggestionNoteNames,
} from '../utils/progressionUi';

interface Props {
  tuning: string[];
  instrument?: Instrument;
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

function notesForSymbol(symbol: string, shape: ReturnType<typeof listNeckVoicings>[number] | null, tuning: string[]): string[] {
  if (shape) return frettedNotesForShape(shape, tuning);
  const set = notesForChord(symbol);
  return set.pitches.length ? voicePitchClasses(set.pitches.map((p) => p.pc)) : [];
}

export function Progressions({
  tuning,
  instrument = 'guitar',
  leftHanded,
  numFrets,
  keyTonic,
  keyMode,
  progression,
  onSelectChord,
  onKeyChange,
  onProgressionChange,
}: Props) {
  const [bpm, setBpm] = useState(90);
  const [loop, setLoop] = useState(false);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const [neck, setNeck] = useState<NeckZoneChoice>('open');
  const [chordInput, setChordInput] = useState('');
  const [chordError, setChordError] = useState('');
  const [showCompletions, setShowCompletions] = useState(false);
  const [keyLocked, setKeyLocked] = useState(false);
  const [showMoreSuggestions, setShowMoreSuggestions] = useState(false);
  const [voicingIndexes, setVoicingIndexes] = useState<(number | null)[]>([]);
  const [suggestionVoicing, setSuggestionVoicing] = useState<Record<string, number>>({});
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [feel, setFeel] = useState<BassFeel>(() => defaultFeelFor(instrument));
  const [trackedInstrument, setTrackedInstrument] = useState(instrument);
  if (trackedInstrument !== instrument) {
    setTrackedInstrument(instrument);
    setFeel(defaultFeelFor(instrument));
  }

  const chords = useMemo(
    () => resolveMixedProgression(progression, keyTonic, keyMode),
    [progression, keyTonic, keyMode],
  );

  const analyses = useMemo(
    () => analyzeProgression(progression, keyTonic, keyMode),
    [progression, keyTonic, keyMode],
  );

  const inferredKeys = useMemo(() => inferKeys(chords.filter(Boolean)), [chords]);

  // Follow the best inferred key until the user locks a key for suggestions.
  // Roman numerals are key-relative, so auto-switching would rewrite I into another tonic.
  const inferredSignature = inferredKeys.map((k) => `${k.tonic}:${k.mode}`).join('|');
  const hasNumerals = progression.some((token) => token && !isChordSymbolToken(token));
  useEffect(() => {
    if (keyLocked || hasNumerals || !inferredKeys[0]) return;
    const best = inferredKeys[0];
    if (best.tonic === keyTonic && best.mode === keyMode) return;
    onKeyChange({ keyTonic: best.tonic, keyMode: best.mode });
  }, [inferredSignature, keyLocked, hasNumerals]); // eslint-disable-line react-hooks/exhaustive-deps -- follow inference, not every parent callback

  const filledChords = useMemo(() => chords.filter(Boolean), [chords]);
  const suggestions = useMemo(
    () =>
      filledChords.length
        ? rankedSuggestionList(filledChords, keyTonic, keyMode, { limit: 14, keyLock: keyLocked })
        : [],
    [filledChords, keyTonic, keyMode, keyLocked],
  );

  const visibleSuggestions = showMoreSuggestions
    ? suggestions
    : suggestions.slice(0, SUGGESTION_PREVIEW_COUNT);

  const completions = useMemo(() => {
    if (splitProgressionEntry(chordInput).length !== 1) return [];
    return suggestChordCompletions(chordInput, 8);
  }, [chordInput]);

  const currentPreset = useMemo(
    () =>
      PRESETS.find(
        (p) => p.numerals.length === progression.length && p.numerals.every((n, i) => n === progression[i]),
      )?.label ?? '',
    [progression],
  );

  // Keep voicing index list aligned with progression length.
  if (voicingIndexes.length !== progression.length) {
    setVoicingIndexes((prev) => {
      const next = progression.map((_, i) => prev[i] ?? null);
      return next;
    });
  }

  const progressionShapes = useMemo(
    () => resolveProgressionShapes(chords, tuning, numFrets, neck, voicingIndexes, instrument),
    [chords, tuning, numFrets, neck, voicingIndexes, instrument],
  );

  useEffect(() => () => stopAll(), []);

  const playbackSettings = progressionPlaybackKey({ keyTonic, keyMode, neck, tuning, progression, feel });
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
      setPreviewing(null);
    }
  }
  useEffect(() => {
    return () => {
      if (isPlayingRef.current) stopAll();
    };
  }, [playbackSettings]);

  const progressionNoteLists = useMemo(
    () =>
      chords.map((symbol, i) => {
        if (!symbol) return [] as string[];
        return notesForSymbol(symbol, progressionShapes[i], tuning);
      }),
    [chords, progressionShapes, tuning],
  );

  const playNotes = (notes: string[]) => {
    if (instrument === 'bass' && feel !== 'strum') void playSequence(bassArpeggioNotes(notes), 0.24);
    else void playChord(notes);
  };

  const stepsFromNotes = (noteLists: string[][], symbols: string[], beatsPerChord: number) =>
    noteLists.map((notes, i) => {
      const beats = instrument === 'bass' ? bassFeelBeats(notes, symbols[i] ?? '', feel, beatsPerChord) : [];
      return beats.length ? { notes, beats } : { notes };
    });

  const play = async () => {
    const filled = chords.filter(Boolean);
    const steps = stepsFromNotes(
      progressionNoteLists.filter((notes) => notes.length > 0),
      filled,
      4,
    );
    if (!steps.length) return;
    setPreviewing(null);
    setIsPlaying(true);
    await playProgression(steps, {
      getBpm: () => bpmRef.current,
      beatsPerChord: 4,
      getLoop: () => loopRef.current,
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
    setPreviewing(null);
  };

  const showStep = (index: number) => {
    const symbol = chords[index];
    if (!symbol) return;
    setPinnedIndex(index);
    onSelectChord(symbol);
  };

  const setTempo = (next: number) => {
    bpmRef.current = next;
    setBpm(next);
  };

  const setLooping = (next: boolean) => {
    loopRef.current = next;
    setLoop(next);
  };

  const editNumeral = (i: number, value: string) => {
    const next = [...progression];
    next[i] = value;
    onProgressionChange(next);
  };

  const addEntry = (raw: string) => {
    const parsed = parseProgressionEntries(raw, keyTonic, keyMode);
    if (!parsed.ok) {
      setChordError(parsed.error);
      return;
    }
    setChordError(parsed.skipped.length ? skippedChordNote(parsed.skipped) : '');
    setChordInput('');
    setShowCompletions(false);
    setShowMoreSuggestions(false);
    const tokens = parsed.entries.map((entry) => entry.token);
    onProgressionChange([...progression, ...tokens]);
    onSelectChord(parsed.entries[parsed.entries.length - 1]!.symbol);
    setPinnedIndex(progression.length + tokens.length - 1);
    setVoicingIndexes((prev) => [...prev.slice(0, progression.length), ...tokens.map(() => null)]);
  };

  const appendSuggestion = (symbol: string, voicingIndex?: number) => {
    onProgressionChange([...progression, symbol]);
    onSelectChord(symbol);
    setPinnedIndex(progression.length);
    setShowMoreSuggestions(false);
    setVoicingIndexes((prev) => [
      ...prev.slice(0, progression.length),
      voicingIndex != null ? voicingIndex : null,
    ]);
  };

  const removeAt = (index: number) => {
    onProgressionChange(progression.filter((_, i) => i !== index));
    setVoicingIndexes((prev) => prev.filter((_, i) => i !== index));
    if (pinnedIndex === index) setPinnedIndex(null);
    else if (pinnedIndex != null && pinnedIndex > index) setPinnedIndex(pinnedIndex - 1);
  };

  const stepProgressionVoicing = (index: number, delta: number) => {
    const symbol = chords[index];
    if (!symbol) return;
    const pool = listNeckVoicings(symbol, tuning, numFrets, instrument);
    if (!pool.length) return;
    const current =
      voicingIndexes[index] != null
        ? clampVoicingIndex(voicingIndexes[index]!, pool.length)
        : Math.max(
            0,
            pool.findIndex((s) => s === progressionShapes[index] || (progressionShapes[index] && s.baseFret === progressionShapes[index]!.baseFret && s.score === progressionShapes[index]!.score)),
          );
    const start = current >= 0 ? current : 0;
    const next = clampVoicingIndex(start + delta, pool.length);
    setVoicingIndexes((prev) => {
      const copy = progression.map((_, i) => prev[i] ?? null);
      copy[index] = next;
      return copy;
    });
    setPinnedIndex(index);
    onSelectChord(symbol);
    const nextShape = pool[next];
    if (nextShape) {
      stopAll();
      playNotes(notesForSymbol(symbol, nextShape, tuning));
    }
  };

  const suggestionShape = (s: NextChordSuggestion) => {
    const pool = listNeckVoicings(s.symbol, tuning, numFrets, instrument);
    const idx = clampVoicingIndex(suggestionVoicing[s.symbol] ?? 0, pool.length || 1);
    return { pool, idx, shape: pool[idx] ?? null };
  };

  const stepSuggestionVoicing = (symbol: string, delta: number) => {
    const pool = listNeckVoicings(symbol, tuning, numFrets, instrument);
    if (!pool.length) return;
    const current = clampVoicingIndex(suggestionVoicing[symbol] ?? 0, pool.length);
    const next = clampVoicingIndex(current + delta, pool.length);
    setSuggestionVoicing((prev) => ({
      ...prev,
      [symbol]: next,
    }));
    const nextShape = pool[next];
    if (nextShape) {
      stopAll();
      playNotes(notesForSymbol(symbol, nextShape, tuning));
    }
  };

  const previewSuggestion = async (s: NextChordSuggestion) => {
    const { shape } = suggestionShape(s);
    const previewNotes = notesForSymbol(s.symbol, shape, tuning);
    const filled = chords.filter(Boolean);
    const steps = stepsFromNotes(
      [...progressionNoteLists.filter((notes) => notes.length > 0), previewNotes].filter((notes) => notes.length > 0),
      [...filled, s.symbol],
      2,
    );
    if (!steps.length) return;
    setPreviewing(s.symbol);
    setIsPlaying(true);
    await playProgression(steps, {
      getBpm: () => bpmRef.current,
      beatsPerChord: 2,
      getLoop: () => false,
      onStep: (i) => {
        setPlayingIndex(i);
        if (i === -1) {
          setIsPlaying(false);
          setPreviewing(null);
        }
      },
    });
  };

  const lastChordIndex = chords.reduce((found, symbol, i) => (symbol ? i : found), -1);
  const shownIndex =
    isPlaying && playingIndex >= 0 && !previewing
      ? playingIndex
      : pinnedIndex ?? (lastChordIndex >= 0 ? lastChordIndex : null);
  const overrideShape = shownIndex != null ? progressionShapes[shownIndex] ?? null : null;
  const boardChord = shownIndex != null && chords[shownIndex] ? chords[shownIndex] : '';

  return (
    <div className="stack">
      <div className="panel stack-sm progression-start">
        <div className="row-between">
          <div className="panel-title" style={{ margin: 0 }}>
            Progression
          </div>
          <div className="toolbar">
            {instrument === 'bass' && (
              <label className="field-inline">
                Feel
                <select
                  value={feel}
                  onChange={(e) => setFeel(e.target.value as BassFeel)}
                  className="control"
                  aria-label="Bass playback feel"
                >
                  {BASS_FEELS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isPlaying ? (
              <button type="button" onClick={stop} className="btn btn-danger btn-sm">
                ■ Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void play()}
                className="btn btn-primary btn-sm"
                disabled={!progressionNoteLists.some((n) => n.length)}
              >
                ▶ Play
              </button>
            )}
            <ToneSelect hidden={instrument === 'bass'} />
          </div>
        </div>

        {progression.length > 0 && (
          <div className="chip-row progression-chips">
            {progression.map((token, i) => {
              const isAbsolute = isChordSymbolToken(token);
              const symbol = chords[i] || '';
              const numeral = analyses[i]?.analysis.numeral || '?';
              const shape = progressionShapes[i];
              return (
                <div key={i} className={shownIndex === i ? 'numeral is-active' : 'numeral'}>
                  <MiniChordDiagram shape={shape} label={`${symbol || token} voicing`} />
                  {isAbsolute ? (
                    <span className="mono numeral-input numeral-static" aria-label={`Chord ${i + 1}`}>
                      {symbol || token}
                    </span>
                  ) : (
                    <input
                      value={token}
                      onChange={(e) => editNumeral(i, e.target.value)}
                      className="control numeral-input"
                      aria-label={`Chord ${i + 1} numeral`}
                    />
                  )}
                  <span className="mono faint small" title={analyses[i]?.analysis.label}>
                    {isAbsolute ? numeral : symbol || '?'}
                  </span>
                  <div className="voicing-stepper" role="group" aria-label={`Voicing for chord ${i + 1}`}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Lower voicing for chord ${i + 1}`}
                      disabled={!symbol}
                      onClick={() => stepProgressionVoicing(i, -1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Raise voicing for chord ${i + 1}`}
                      disabled={!symbol}
                      onClick={() => stepProgressionVoicing(i, 1)}
                    >
                      ↑
                    </button>
                  </div>
                  <button type="button" onClick={() => showStep(i)} className="link" disabled={!symbol}>
                    {isAbsolute ? 'Show' : symbol || '?'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Remove chord ${i + 1}`}
                    onClick={() => removeAt(i)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {chords.some((chord) => chord === '') && (
          <p className="hint" role="status">
            A ? means that numeral is not recognized. Try I, ii, V7, vii°, bVII, ii°7, V7/ii, or viidim7.
          </p>
        )}

        <div className="chord-name-entry chord-name-entry-flush">
          <label className="field-inline chord-name-field">
            {progression.length === 0 ? 'Start with any chord' : 'Add chord'}
            <span className="chord-name-controls">
              <input
                value={chordInput}
                onChange={(e) => {
                  setChordInput(e.target.value);
                  setChordError('');
                  setShowCompletions(true);
                }}
                onFocus={() => setShowCompletions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowCompletions(false), 120);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (splitProgressionEntry(pasted).length < 2) return;
                  e.preventDefault();
                  addEntry(pasted);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addEntry(chordInput);
                  } else if (e.key === 'Escape') {
                    setShowCompletions(false);
                  }
                }}
                className="control"
                placeholder="Dm, Em7, A7, Edim, Am/F#, ii, V7…"
                aria-label="Chord name or Roman numeral"
                aria-autocomplete="list"
                aria-expanded={showCompletions}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
              <button type="button" className="btn btn-primary" onClick={() => addEntry(chordInput)}>
                Add
              </button>
            </span>
          </label>
          {showCompletions && chordInput.trim() && completions.length > 0 && (
            <div className="chip-row chord-completions" role="listbox" aria-label="Chord completions">
              {completions.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="chip"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addEntry(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {chordError && (
            <p className="hint chord-error" role="status">
              {chordError}
            </p>
          )}
        </div>
      </div>

      {suggestions.length > 0 && (
        <div className="panel stack-sm">
          <div className="panel-title">Suggested next</div>
          <ul className="suggestion-list">
            {visibleSuggestions.map((s) => {
              const { pool, idx, shape } = suggestionShape(s);
              const notes = suggestionNoteNames(s.symbol, keyTonic, tuning);
              const role = plainLanguageRole(s.reason, s.category);
              return (
                <li key={`${s.category}-${s.symbol}-${s.reason}`} className="suggestion-row">
                  <MiniChordDiagram shape={shape} label={`${s.symbol} diagram`} />
                  <div className="suggestion-copy">
                    <div className="suggestion-head">
                      <span className="suggestion-symbol">{s.symbol}</span>
                      <span className="mono faint small">{s.reason}</span>
                    </div>
                    <div className="suggestion-role">{role}</div>
                    <div className="mono faint small">{notes.join(' · ')}</div>
                  </div>
                  <div className="voicing-stepper" role="group" aria-label={`${s.symbol} voicing`}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Lower ${s.symbol} voicing`}
                      disabled={pool.length < 2}
                      onClick={() => stepSuggestionVoicing(s.symbol, -1)}
                    >
                      ↓
                    </button>
                    <span className="faint small mono">{pool.length ? `${idx + 1}/${pool.length}` : '—'}</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Raise ${s.symbol} voicing`}
                      disabled={pool.length < 2}
                      onClick={() => stepSuggestionVoicing(s.symbol, 1)}
                    >
                      ↑
                    </button>
                  </div>
                  <div className="suggestion-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Preview ${s.symbol}`}
                      title="Hear in context after the progression"
                      onClick={() => void previewSuggestion(s)}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => appendSuggestion(s.symbol, suggestionVoicing[s.symbol] ?? idx)}
                    >
                      Add
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {suggestions.length > SUGGESTION_PREVIEW_COUNT && (
            <button
              type="button"
              className="link"
              onClick={() => setShowMoreSuggestions((v) => !v)}
            >
              {showMoreSuggestions ? 'Show fewer' : `More (${suggestions.length - SUGGESTION_PREVIEW_COUNT})`}
            </button>
          )}
        </div>
      )}

      <details className="panel options-panel">
        <summary className="options-summary">Options</summary>
        <div className="stack-sm options-body">
          <div className="toolbar">
            <label className="field-inline">
              Key
              <select
                value={keyTonic}
                onChange={(e) => {
                  setKeyLocked(true);
                  onKeyChange({ keyTonic: e.target.value });
                }}
                className="control"
              >
                {ROOTS.map((r) => (
                  <option key={r} value={r}>
                    {rootOptionLabel(r)}
                  </option>
                ))}
              </select>
              <select
                value={keyMode}
                onChange={(e) => {
                  setKeyLocked(true);
                  onKeyChange({ keyMode: e.target.value as KeyMode });
                }}
                className="control"
                aria-label="Key mode"
              >
                <option value="major">major</option>
                <option value="minor">minor</option>
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={keyLocked}
                onChange={(e) => setKeyLocked(e.target.checked)}
              />
              Only suggest chords from this key
            </label>
          </div>

          {inferredKeys.length > 0 && (
            <div>
              <div className="suggestion-group-label">Inferred keys</div>
              <div className="chip-row" role="list">
                {inferredKeys.map((k) => {
                  const active = k.tonic === keyTonic && k.mode === keyMode;
                  return (
                    <button
                      key={k.label}
                      type="button"
                      role="listitem"
                      className="chip"
                      aria-pressed={active}
                      onClick={() => {
                        setKeyLocked(true);
                        onKeyChange({ keyTonic: k.tonic, keyMode: k.mode });
                      }}
                    >
                      <span>{k.label}</span>
                      <span className="mono faint small">{active ? 'active' : 'switch'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="toolbar">
            <label className="field-inline">
              Preset
              <select
                value={currentPreset}
                onChange={(e) => {
                  const p = PRESETS.find((x) => x.label === e.target.value);
                  if (p) {
                    onProgressionChange(p.numerals);
                    setVoicingIndexes(p.numerals.map(() => null));
                    setShowMoreSuggestions(false);
                  }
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
                onChange={(e) => {
                  setNeck(e.target.value as NeckZoneChoice);
                  setVoicingIndexes(progression.map(() => null));
                }}
                className="control"
                aria-label="Neck zone"
              >
                <option value="open">Open / Low</option>
                <option value="mid">Mid Neck (4–8)</option>
                <option value="high">High Neck (8–12)</option>
                <option value="smooth">Smooth Voice Leading</option>
              </select>
            </label>

            <TempoControl value={bpm} min={40} max={200} onChange={setTempo} />

            <label className="check">
              <input type="checkbox" checked={loop} onChange={(e) => setLooping(e.target.checked)} />
              Loop
            </label>
          </div>
        </div>
      </details>

      {progression.length > 0 && boardChord && (
        <ChordView
          chordSymbol={boardChord}
          tuning={tuning}
          instrument={instrument}
          leftHanded={leftHanded}
          numFrets={numFrets}
          overrideShape={overrideShape}
          onOverrideClear={() => setPinnedIndex(null)}
        />
      )}
    </div>
  );
}

export default Progressions;
