import { useEffect, useRef, useState } from 'react';
import { playMetronomeClick } from '../utils/audio';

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
  const [beat, setBeat] = useState(-1);
  const taps = useRef<number[]>([]);
  // Updated from the controls, read on the next beat, so the scheduler is not rebuilt.
  const bpmRef = useRef(bpm);
  const signatureRef = useRef(signature);

  const setTempo = (next: number) => {
    const clamped = Math.min(240, Math.max(40, next));
    bpmRef.current = clamped;
    setBpm(clamped);
  };

  const setMeter = (next: SignatureId) => {
    signatureRef.current = next;
    setSignature(next);
  };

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
      void playMetronomeClick(accent);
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

  const tapTempo = () => {
    const now = performance.now();
    const recent = taps.current.filter((t) => now - t < 2500);
    recent.push(now);
    taps.current = recent.slice(-5);
    if (recent.length < 2) return;
    let total = 0;
    for (let i = 1; i < recent.length; i++) total += recent[i] - recent[i - 1];
    const next = Math.round(60000 / (total / (recent.length - 1)));
    setTempo(next);
  };

  return (
    <div className="stack">
      <div className="toolbar">
        <button type="button" className={running ? 'btn btn-danger' : 'btn btn-primary'} onClick={() => setRunning((v) => !v)}>
          {running ? '■ Stop' : '▶ Start'}
        </button>
        <button type="button" className="btn" onClick={tapTempo}>
          Tap tempo
        </button>
        <label className="field-inline">
          Tempo
          <input
            type="range"
            min={40}
            max={240}
            value={bpm}
            onChange={(e) => setTempo(Number(e.target.value))}
            aria-label="Tempo in beats per minute"
          />
          <span className="mono bpm">{bpm} bpm</span>
        </label>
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
          and so is beat 4 in 6/8.
        </p>
      </div>
    </div>
  );
}

export default Metronome;
