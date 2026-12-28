import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Note } from 'tonal';
import {
  findTuningPreset,
  standardTuningForCount,
  stringCountsFor,
  tuningsFor,
  type Instrument,
} from '../utils/notes';
import { guitarStringNumber } from '../utils/trainerCopy';
import {
  MAX_TUNING_STRINGS,
  noteWithOctave,
  parseTuningText,
  pitchChoices,
  tuningToText,
  writtenPitchClass,
} from '../utils/tuningIO';

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NARROW_QUERY = '(max-width: 720px)';

interface Props {
  instrument: Instrument;
  onInstrumentChange: (instrument: Instrument) => void;
  tuning: string[];
  onChange: (tuning: string[]) => void;
  custom: boolean;
  onCustomChange: (custom: boolean) => void;
}

/** Does the current tuning match a named preset? */
function matchingPresetId(tuning: string[], instrument: Instrument): string {
  return findTuningPreset(tuning, instrument)?.id ?? 'custom';
}

function subscribeNarrow(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const media = window.matchMedia(NARROW_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function narrowNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(NARROW_QUERY).matches;
}

function useNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, narrowNow, () => false);
}

export function TuningSelector({
  instrument,
  onInstrumentChange,
  tuning,
  onChange,
  custom,
  onCustomChange,
}: Props) {
  const selected = custom ? 'custom' : matchingPresetId(tuning, instrument);
  const narrow = useNarrow();
  const [expanded, setExpanded] = useState(false);

  const [showIO, setShowIO] = useState(false);
  const [importText, setImportText] = useState('');
  const [ioError, setIoError] = useState('');
  const [imported, setImported] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presets = tuningsFor(instrument);
  const counts = stringCountsFor(instrument);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const handlePreset = (id: string) => {
    if (id === 'custom') {
      onCustomChange(true);
      return;
    }
    const preset = presets.find((t) => t.id === id);
    if (preset) {
      onCustomChange(false);
      onChange([...preset.strings]);
    }
  };

  const handleStringCount = (count: number) => {
    if (count === tuning.length) return;
    const preset = standardTuningForCount(count, instrument);
    if (!preset) return;
    onCustomChange(false);
    onChange([...preset.strings]);
  };

  const setStringPitch = (i: number, pc: string) => {
    const oct = Note.octave(tuning[i]) ?? 3;
    const next = [...tuning];
    next[i] = `${pc}${oct}`;
    onChange(next);
  };

  const setStringOctave = (i: number, oct: number) => {
    const nextNote = noteWithOctave(tuning[i], oct);
    if (!nextNote) return;
    const next = [...tuning];
    next[i] = nextNote;
    onChange(next);
  };

  // A perfect fourth (5 semitones) keeps the new string in the same pitch neighborhood.
  const fourthFrom = (note: string, direction: -1 | 1): string => {
    const midi = Note.midi(note);
    if (midi == null) return note;
    return Note.fromMidi(Math.min(127, Math.max(0, midi + direction * 5)));
  };
  const addLowString = () => {
    if (tuning.length >= MAX_TUNING_STRINGS) return;
    onChange([fourthFrom(tuning[0], -1), ...tuning]);
  };
  const addHighString = () => {
    if (tuning.length >= MAX_TUNING_STRINGS) return;
    onChange([...tuning, fourthFrom(tuning[tuning.length - 1], 1)]);
  };
  const removeAt = (index: number) => {
    if (tuning.length <= 2) return;
    onChange(tuning.filter((_, i) => i !== index));
  };

  const tuningText = tuningToText(tuning);

  const copyTuning = async () => {
    try {
      await navigator.clipboard.writeText(tuningText);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable (e.g. insecure context); the text stays
      // selectable in the box so the user can copy it manually.
      setIoError('Copy failed — select the text and copy it manually.');
    }
  };

  const importTuning = () => {
    const parsed = parseTuningText(importText);
    if (!parsed) {
      setImported(null);
      setIoError('Enter 2–12 notes with octaves, e.g. "D2 G2 C3 F3 A3 D4".');
      return;
    }
    setIoError('');
    setImportText('');
    setImported(parsed.length);
    // Let preset auto-detection decide whether this is a named tuning or custom.
    onCustomChange(false);
    onChange(parsed);
  };

  const presetsForCount = presets.filter((t) => t.strings.length === tuning.length);
  const selectedPreset = selected === 'custom' ? undefined : presets.find((t) => t.id === selected);
  const stringCountOptions = (counts as readonly number[]).includes(tuning.length)
    ? counts
    : [...counts, tuning.length].sort((a, b) => a - b);
  const showEditor = !narrow || expanded;

  return (
    <div className="stack-sm">
      {narrow && (
        <button
          type="button"
          className="btn tuning-disclosure"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <span className="tuning-summary">
            <span className="strong">{selectedPreset?.name ?? 'Custom tuning'}</span>
            <span className="mono faint">{tuningText}</span>
          </span>
          <span className="tuning-disclosure-action">{expanded ? 'Hide' : 'Edit'}</span>
        </button>
      )}

      {showEditor && (
        <>
          <div className="control-row">
            <div className="field">
              Instrument
              <div className="seg" role="group" aria-label="Instrument">
                {(['guitar', 'bass'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={instrument === id}
                    onClick={() => onInstrumentChange(id)}
                  >
                    {id === 'bass' ? 'Bass' : 'Guitar'}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              Strings
              <div className="seg" role="group" aria-label="String count">
                {stringCountOptions.map((count) => (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={tuning.length === count}
                    onClick={() => handleStringCount(count)}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              Tuning
              <select value={selected} onChange={(e) => handlePreset(e.target.value)} className="control">
                {presetsForCount.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                <option value="custom">Custom…</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => {
                setShowIO((v) => !v);
                setIoError('');
              }}
              aria-expanded={showIO}
              className="btn"
            >
              {showIO ? 'Hide import/export' : 'Import / Export'}
            </button>
          </div>

          {selectedPreset?.sources && selectedPreset.sources.length > 0 && (
            <p className="hint">
              Source:{' '}
              {selectedPreset.sources.map((source, i) => (
                <span key={source.url}>
                  {i > 0 && '; '}
                  <a href={source.url} target="_blank" rel="noreferrer" className="link">
                    {source.title}
                  </a>
                </span>
              ))}
            </p>
          )}

          {showIO && (
            <div className="inset">
              <div className="hint hint-flush">
                Export this tuning (low → high), or paste one to import:
              </div>
              <div className="toolbar">
                <input
                  readOnly
                  value={tuningText}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Current tuning as text"
                  className="control mono grow"
                />
                <button type="button" onClick={copyTuning} className="btn btn-sm">
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <div className="toolbar">
                <input
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && importTuning()}
                  placeholder="Paste tuning, e.g. D2 G2 C3 F3 A3 D4"
                  aria-label="Tuning text to import"
                  className="control grow"
                />
                <button type="button" onClick={importTuning} disabled={!importText.trim()} className="btn btn-primary btn-sm">
                  Import
                </button>
              </div>
              {imported != null && (
                <p role="status" className="hint hint-flush">
                  Imported {imported}-string tuning.
                </p>
              )}
              {ioError && (
                <div role="alert" className="alert">
                  {ioError}
                </div>
              )}
            </div>
          )}

          {selected === 'custom' && (
            <div className="inset">
              <div className="hint hint-flush">
                Set each open string (low → high):
              </div>
              <div className="string-pills">
                {tuning.map((open, i) => {
                  const number = guitarStringNumber(i, tuning.length);
                  return (
                    <div key={i} className="string-pill">
                      <span className="string-index">{number}</span>
                      <select
                        value={writtenPitchClass(open)}
                        onChange={(e) => setStringPitch(i, e.target.value)}
                        className="control"
                        aria-label={`String ${number} pitch`}
                      >
                        {pitchChoices(open, PITCH_CLASSES).map((pc) => (
                          <option key={pc} value={pc}>
                            {pc}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={7}
                        value={Note.octave(open) ?? 3}
                        onChange={(e) => setStringOctave(i, Number(e.target.value))}
                        className="control octave"
                        aria-label={`String ${number} octave`}
                      />
                      {tuning.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeAt(i)}
                          className="btn btn-sm"
                          aria-label={`Remove string ${number}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="toolbar">
                <button
                  type="button"
                  onClick={addLowString}
                  disabled={tuning.length >= MAX_TUNING_STRINGS}
                  className="btn btn-sm"
                >
                  + Low string
                </button>
                <button
                  type="button"
                  onClick={addHighString}
                  disabled={tuning.length >= MAX_TUNING_STRINGS}
                  className="btn btn-sm"
                >
                  + High string
                </button>
              </div>
              <p className="hint hint-flush">
                Low adds a fourth under the lowest string. High adds a fourth over the highest.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default TuningSelector;
