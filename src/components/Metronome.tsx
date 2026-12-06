import { useCallback, useEffect, useRef, useState } from 'react';
import { audioStartMessage, ensureAudio, playMetronomeClick } from '../utils/audio';
import { isTypingTarget } from '../utils/keyboard';
import { clampTempo, metronomeStartLabel, nextTapTempo } from '../utils/tempo';
import TempoControl from './TempoControl';

const SIGNATURES = [
  { id: '4/4', beats: 4, accents: [0] },
  { id: '3/4', beats: 3, accents: [0] },
  { id: '6/8', beats: 6, accents: [0, 3] },
  { id: '5/4', beats: 5, accents: [0] },
  { id: '7/8', beats: 7, accents: [0] },
] as const;

type SignatureId = (typeof SIGNATURES)[number]['id'];

function signatureById(id: SignatureId) {
  return SIGNATURES.find((s) => s.id === id) ?? SIGNATURES[0];
}

export function Metronome() {
  const [bpm, setBpm] = useState(90);
  const [signature, setSignature] = useState<SignatureId>('4/4');
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [beat, setBeat] = useState(-1);
  const [tapHint, setTapHint] = useState<string | null>(null);
  const taps = useRef<number[]>([]);
  const tapHintTimer = useRef(0);
  // Updated from the controls, read on the next beat, so the scheduler is not rebuilt.
  const bpmRef = useRef(bpm);
  const signatureRef = useRef(signature);
  const startingRef = useRef(false);

  const setTempo = (next: number) => {
    const clamped = clampTempo(next, 40, 240);
    bpmRef.current = clamped;
    setBpm(clamped);
  };

  const setMeter = (next: SignatureId) => {
    signatureRef.current = next;
    setSignature(next);
  };

  const startOrStop = useCallback(async () => {
    if (startingRef.current) return;
    if (running) {
      setRunning(false);
      return;
    }
    // Resume the audio context inside the gesture, before the scheduler's timeout.
    setAudioError(null);
    setTapHint(null);
    window.clearTimeout(tapHintTimer.current);
    startingRef.current = true;
    setStarting(true);
    try {
      await ensureAudio();
      setRunning(true);
    } catch {
      setAudioError(audioStartMessage());
      setRunning(false);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [running]);

  const spec = signatureById(signature);

  useEffect(() => {
    if (!running) return;
    let beatIndex = 0;
    let timer = 0;
    let cancelled = false;
    let nextBeatAt = performance.now();

    const tick = () => {
      if (cancelled) return;
      const pulse = signatureById(signatureRef.current);
      const index = beatIndex % pulse.beats;
      const accent = (pulse.accents as readonly number[]).includes(index);
      void playMetronomeClick(accent).catch(() => {
        if (cancelled) return;
        setAudioError(audioStartMessage());
        setRunning(false);
      });
      setBeat(index);
      beatIndex += 1;
      const interval = 60000 / bpmRef.current;
      nextBeatAt += interval;
      const now = performance.now();
      // A hidden tab can wake far behind the grid. Jump ahead instead of
      // dumping one click per missed beat.
      if (now - nextBeatAt > interval) nextBeatAt = now + interval;
      timer = window.setTimeout(tick, Math.max(0, nextBeatAt - now));
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setBeat(-1);
    };
  }, [running]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      void startOrStop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [startOrStop]);

  useEffect(() => () => window.clearTimeout(tapHintTimer.current), []);

  const tapTempo = () => {
    const result = nextTapTempo(taps.current, performance.now());
    taps.current = result.taps;
    setTapHint(result.hint);
    window.clearTimeout(tapHintTimer.current);
    if (result.hint) tapHintTimer.current = window.setTimeout(() => setTapHint(null), 2500);
    if (result.bpm != null) setTempo(result.bpm);
  };

  return (
    <div className="stack">
      <div className="toolbar">
        <button
          type="button"
          className={running ? 'btn btn-danger' : 'btn btn-primary'}
          disabled={starting}
          onClick={() => void startOrStop()}
        >
          {metronomeStartLabel(starting, running)}
        </button>
        <button type="button" className="btn" onClick={tapTempo}>
          Tap tempo
        </button>
        {tapHint && (
          <span className="hint" aria-live="polite">
            {tapHint}
          </span>
        )}
        <TempoControl value={bpm} min={40} max={240} onChange={setTempo} />
        <label className="field-inline">
          Meter
          <select
            value={signature}
            onChange={(e) => setMeter(e.target.value as SignatureId)}
            className="control"
            aria-label="Time signature"
          >
            {SIGNATURES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}
              </option>
            ))}
          </select>
        </label>
      </div>

      {audioError && (
        <div role="alert" className="alert">
          {audioError}
        </div>
      )}

      <div className="panel">
        <div className="chip-row" aria-label="Current beat">
          {Array.from({ length: spec.beats }, (_, i) => (
            <span key={i} className={beat === i ? 'chip is-correct' : 'chip'} aria-current={beat === i ? 'true' : undefined}>
              {i + 1}
            </span>
          ))}
        </div>
        <p className="hint">
          The click is a quarter note in 4/4, 3/4, and 5/4, and an eighth note in 6/8 and 7/8. Beat 1 is accented,
          and so is beat 4 in 6/8. Space starts and stops when you are not typing in a field.
        </p>
      </div>
    </div>
  );
}

export default Metronome;
