import { useEffect, useMemo, useRef, useState } from 'react';
import ScoreView from './ScoreView';
import TempoControl from './TempoControl';
import { BASS_TRANSLATOR_EXAMPLES, TRANSLATOR_EXAMPLES } from '../translator/examples';
import type { Instrument } from '../utils/notes';
import { exportAsciiTab } from '../translator/exportAscii';
import { exportMusicXml } from '../translator/exportMusicxml';
import { downloadScorePdf } from '../translator/exportPdf';
import { parseMidi } from '../translator/midi';
import { fingerScore } from '../translator/fingering';
import { tryImportScore } from '../translator/importScore';
import { scoreToTimedChords } from '../translator/playback';
import type { ScoreViewMode } from '../translator/layout';
import type { MidiTrackInfo, PositionPref, Score } from '../translator/types';
import { MAX_FRETS } from '../translator/types';
import { playTimedChords, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';

interface Props {
  tuning: string[];
  numFrets: number;
  instrument?: Instrument;
}

const ACCEPT = '.musicxml,.xml,.mxl,.mid,.midi,.txt,.tab,text/plain,application/xml,audio/midi';

function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function Translator({ tuning, numFrets, instrument = 'guitar' }: Props) {
  const clef = instrument === 'bass' ? 'bass' : 'treble';
  const examples = instrument === 'bass' ? BASS_TRANSLATOR_EXAMPLES : TRANSLATOR_EXAMPLES;
  const [score, setScore] = useState<Score | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [viewMode, setViewMode] = useState<ScoreViewMode>('both');
  const [position, setPosition] = useState<PositionPref>('auto');
  const [bpm, setBpm] = useState(90);
  const [playing, setPlaying] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [midiTracks, setMidiTracks] = useState<MidiTrackInfo[]>([]);
  const [midiTrack, setMidiTrack] = useState<number | undefined>(undefined);
  const [pendingMidi, setPendingMidi] = useState<Uint8Array | null>(null);
  const [width, setWidth] = useState(920);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement | null>(null);
  const sourceRef = useRef<{ bytes?: Uint8Array; text?: string; fileName?: string } | null>(null);
  const tuningKey = tuning.join(',');
  const scoreTuning = score?.sourceTuning?.length ? score.sourceTuning : tuning;

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const update = () => setWidth(Math.max(280, Math.floor(node.clientWidth)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [score]);

  useEffect(() => () => stopAll(), []);

  useEffect(() => {
    if (!score) return;
    document.querySelector('.translator-score-head')?.scrollIntoView({ block: 'start' });
  }, [score]);

  const applyScore = (next: Score) => {
    setScore(next);
    setError(null);
    setBpm(Math.min(240, Math.max(40, Math.round(next.tempo || 90))));
    setMidiTracks(next.midiTracks?.filter((track) => track.noteCount > 0) ?? []);
    setMidiTrack(next.selectedMidiTrack);
  };

  const loadInput = async (
    input: Uint8Array | string,
    fileName?: string,
    track?: number,
    preferSourceTuning = true,
  ) => {
    stopAll();
    setPlaying(false);
    const result = await tryImportScore(input, {
      tuning,
      maxFret: Math.max(numFrets, MAX_FRETS),
      position,
      midiTrack: track,
      fileName,
      preferSourceTuning,
    });
    if (!result.ok) {
      setError(result.error);
      setScore(null);
      return;
    }
    sourceRef.current =
      typeof input === 'string' ? { text: input, fileName } : { bytes: input, fileName };
    if (typeof input !== 'string') setPendingMidi(fileName?.match(/\.midi?$/i) ? input : null);
    else setPendingMidi(null);
    if (typeof input === 'string' && (fileName?.endsWith('.txt') || fileName === 'paste.txt')) {
      setPaste(input);
      window.requestAnimationFrame(() => {
        if (pasteRef.current) pasteRef.current.scrollTop = 0;
      });
    }
    applyScore(result.score);
  };

  useEffect(() => {
    if (!sourceRef.current) return;
    const source = sourceRef.current;
    void loadInput(source.bytes ?? source.text ?? '', source.fileName, midiTrack, false);
    // Reload so a tuning, fret-count, or position change re-fingers the same source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tuningKey, numFrets, position]);

  const ascii = useMemo(() => (score ? exportAsciiTab(score, scoreTuning) : ''), [score, scoreTuning]);

  const onFiles = async (files: FileList | File[] | null) => {
    const file = files?.[0];
    if (!file) return;
    const buffer = new Uint8Array(await file.arrayBuffer());
    await loadInput(buffer, file.name);
  };

  const onPasteTranslate = async () => {
    await loadInput(paste, 'paste.txt');
  };

  const onTrackChange = async (index: number) => {
    setMidiTrack(index);
    if (!pendingMidi) return;
    const parsed = parseMidi(pendingMidi, { trackIndex: index });
    const fingered = fingerScore(parsed, tuning, { maxFret: Math.max(numFrets, MAX_FRETS), position, keepExisting: false });
    applyScore(fingered);
  };

  const play = async () => {
    if (!score) return;
    setPlaying(true);
    await playTimedChords(scoreToTimedChords(score), {
      getBpm: () => bpm,
      onEvent: (index) => {
        if (index < 0) setPlaying(false);
      },
    });
  };

  const stop = () => {
    stopAll();
    setPlaying(false);
  };

  const copyAscii = async () => {
    if (!ascii) return;
    try {
      await navigator.clipboard.writeText(ascii);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setPaste(ascii);
    }
  };

  return (
    <div className="stack translator">
      <section className="panel stack-sm">
        <div className="translator-head">
          <div>
            <h2 className="title">Tab ↔ Notation</h2>
            <p className="translator-lead">
              Drop sheet music or ASCII tab and read both views together. Fingerings follow the instrument and tuning selected above.
            </p>
          </div>
          <p className="translator-privacy">100% in your browser — files never leave your device.</p>
        </div>

        <div
          className={dragOver ? 'translator-drop is-over' : 'translator-drop'}
          data-testid="translator-dropzone"
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            void onFiles(event.dataTransfer.files);
          }}
        >
          <p>Drop a .musicxml, .xml, .mxl, .mid, .midi, or .txt file here.</p>
          <div className="toolbar">
            <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
              Choose file
            </button>
            <input
              ref={fileRef}
              data-testid="translator-file"
              className="sr-only"
              type="file"
              accept={ACCEPT}
              onChange={(event) => {
                void onFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="translator-examples" role="group" aria-label="Example scores">
          {examples.map((example) => (
            <button
              key={example.id}
              type="button"
              className="btn"
              data-testid={`example-${example.id}`}
              onClick={() => void loadInput(example.data, example.fileName)}
            >
              {example.label}
            </button>
          ))}
        </div>
        <p className="translator-example-note">
          {instrument === 'bass'
            ? 'Example: an original 8-bar funk-rock bass groove with slides, hammer-ons, and dead notes.'
            : 'Examples: Fernando Sor, Lesson No. 1, Op. 60; Matteo Carcassi, Prelude 2 in A Minor, Op. 59; and an original riff.'}
        </p>

        <label className="field">
          Paste ASCII tab
          <textarea
            ref={pasteRef}
            className="control translator-paste"
            data-testid="translator-paste"
            rows={8}
            value={paste}
            spellCheck={false}
            placeholder={'e|--0--1--|\nB|--1--0--|\nG|--0-----|\nD|--------|\nA|--------|\nE|--------|'}
            onChange={(event) => setPaste(event.target.value)}
          />
        </label>
        <div className="toolbar">
          <button type="button" className="btn" data-testid="translate-paste" onClick={() => void onPasteTranslate()}>
            Translate paste
          </button>
          <label className="field-inline">
            Position
            <select
              className="control"
              value={position}
              aria-label="Fingering position"
              onChange={(event) => setPosition(event.target.value as PositionPref)}
            >
              <option value="auto">Auto</option>
              <option value="open">Open</option>
              <option value="mid">Mid-neck</option>
            </select>
          </label>
          {midiTracks.length > 1 && (
            <label className="field-inline">
              MIDI track
              <select
                className="control"
                value={midiTrack ?? midiTracks[0]?.index}
                aria-label="MIDI track"
                onChange={(event) => void onTrackChange(Number(event.target.value))}
              >
                {midiTracks.map((track) => (
                  <option key={track.index} value={track.index}>
                    {track.name} ({track.noteCount})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error && (
          <div className="alert" role="alert" data-testid="translator-error">
            {error}
          </div>
        )}
        {score?.warnings.map((warning) => (
          <div key={warning} className="translator-warn">
            {warning}
          </div>
        ))}
      </section>

      {score && (
        <section className="panel stack-sm">
          <div className="translator-score-head">
            <div>
              <h3 className="panel-title">{score.title}</h3>
              {score.composer && <p className="translator-composer">{score.composer}</p>}
            </div>
            <div className="toolbar">
              <div className="seg" role="group" aria-label="Score view" data-testid="score-view-toggle">
                {(
                  [
                    ['both', 'Both'],
                    ['notation', 'Notation'],
                    ['tab', 'Tab'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={viewMode === id}
                    data-testid={`score-view-${id}`}
                    onClick={() => setViewMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-primary" onClick={() => void (playing ? stop() : play())}>
                {playing ? 'Stop' : 'Play'}
              </button>
              <ToneSelect hidden={instrument === 'bass'} />
              <button type="button" className="btn" onClick={() => void copyAscii()}>
                {copied ? 'Copied' : 'Copy ASCII tab'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => downloadText(`${score.title || 'tab'}.txt`, ascii, 'text/plain')}
              >
                Download ASCII tab
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadText(`${score.title || 'score'}.musicxml`, exportMusicXml(score, scoreTuning, clef), 'application/xml')
                }
              >
                Download MusicXML
              </button>
              <button
                type="button"
                className="btn"
                data-testid="download-pdf"
                disabled={pdfBusy}
                onClick={() => {
                  setPdfBusy(true);
                  void downloadScorePdf(score, scoreTuning, viewMode, clef).finally(() => setPdfBusy(false));
                }}
              >
                {pdfBusy ? 'Preparing PDF…' : 'Download PDF'}
              </button>
            </div>
          </div>
          <TempoControl value={bpm} onChange={setBpm} />
          <div className="translator-stage" ref={stageRef} data-testid="translator-stage">
            <ScoreView score={score} tuning={scoreTuning} width={width} mode={viewMode} clef={clef} />
          </div>
        </section>
      )}
    </div>
  );
}

export default Translator;
