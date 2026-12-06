import { clampTempo } from '../utils/tempo';

interface Props {
  value: number;
  min?: number;
  max?: number;
  onChange: (bpm: number) => void;
}

/** Slider, exact number, and − / + steppers for a tempo. */
export function TempoControl({ value, min = 40, max = 240, onChange }: Props) {
  const commit = (next: number) => onChange(clampTempo(next, min, max));
  return (
    <div className="field-inline tempo" role="group" aria-label="Tempo">
      <span>Tempo</span>
      <div className="tempo-steps">
        <button type="button" className="btn btn-sm" aria-label="Decrease tempo" onClick={() => commit(value - 1)}>
          −
        </button>
        <input
          type="number"
          className="control bpm-input"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label="Tempo in beats per minute"
          onChange={(event) => {
            if (event.target.value === '') return;
            commit(Number(event.target.value));
          }}
        />
        <button type="button" className="btn btn-sm" aria-label="Increase tempo" onClick={() => commit(value + 1)}>
          +
        </button>
        <span className="mono bpm">bpm</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label="Tempo slider"
        onChange={(event) => commit(Number(event.target.value))}
      />
    </div>
  );
}

export default TempoControl;
