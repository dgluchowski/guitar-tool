import type { ChordShape } from '../utils/engine';

interface Props {
  shape: ChordShape | null;
  /** Visible frets in the diagram window (default 4). */
  windowFrets?: number;
  className?: string;
  label?: string;
}

/**
 * Compact chord box for suggestion rows and progression cards.
 * Shows muted strings as ×, open as o, fretted dots for the grip.
 */
export function MiniChordDiagram({ shape, windowFrets = 4, className = '', label }: Props) {
  if (!shape) {
    return (
      <div className={`mini-chord is-empty ${className}`.trim()} aria-hidden="true">
        <span className="mini-chord-empty">—</span>
      </div>
    );
  }

  const stringCount = shape.frets.length;
  const fretted = shape.frets.filter((f): f is number => f != null && f > 0);
  const lowest = fretted.length ? Math.min(...fretted) : 0;
  const base = lowest <= 1 ? 0 : Math.max(1, lowest);
  const width = 52;
  const height = 64;
  const padX = 8;
  const padY = 14;
  const gridW = width - padX * 2;
  const gridH = height - padY - 8;
  const stringGap = stringCount > 1 ? gridW / (stringCount - 1) : 0;
  const fretGap = gridH / windowFrets;

  const dotY = (fret: number): number | null => {
    if (fret <= 0) return null;
    const relative = base === 0 ? fret : fret - base + 1;
    if (relative < 1 || relative > windowFrets) return null;
    return padY + (relative - 0.5) * fretGap;
  };

  return (
    <svg
      className={`mini-chord ${className}`.trim()}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? `Voicing at fret ${shape.baseFret}`}
    >
      {base > 0 && (
        <text x={2} y={padY - 2} className="mini-chord-base">
          {base}
        </text>
      )}
      {Array.from({ length: windowFrets + 1 }, (_, i) => {
        const y = padY + i * fretGap;
        return (
          <line
            key={`fret-${i}`}
            x1={padX}
            x2={width - padX}
            y1={y}
            y2={y}
            className={base === 0 && i === 0 ? 'mini-chord-nut' : 'mini-chord-fret'}
          />
        );
      })}
      {Array.from({ length: stringCount }, (_, s) => {
        const x = padX + s * stringGap;
        const fret = shape.frets[s];
        const y = fret != null && fret > 0 ? dotY(fret) : null;
        return (
          <g key={`str-${s}`}>
            <line x1={x} x2={x} y1={padY} y2={padY + gridH} className="mini-chord-string" />
            {fret == null ? (
              <text x={x} y={padY - 4} textAnchor="middle" className="mini-chord-mute">
                ×
              </text>
            ) : fret === 0 ? (
              <circle cx={x} cy={padY - 5} r={2.4} className="mini-chord-open" />
            ) : y != null ? (
              <circle cx={x} cy={y} r={3.4} className="mini-chord-dot" />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export default MiniChordDiagram;
