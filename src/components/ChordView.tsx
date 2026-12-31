import { useMemo, useState } from 'react';
import Fretboard, { type CellMarker, type HighlightMap } from './Fretboard';
import {
  notesForChord,
  findChordShapesByPosition,
  voicePitchClasses,
  type ChordShape,
  type InversionName,
  type StringGroup,
  type VoicingStyle,
} from '../utils/engine';
import { chordMarkerState, type ChordMarkerMode } from '../utils/catalog';
import { noteAtFret, prefersFlatKey, spellChordSymbol, spellPitchClass, tuningUsesFlats, type Instrument } from '../utils/notes';
import { colorForDegree } from '../utils/colors';
import { playChord, playSequence, stopAll } from '../utils/audio';
import ToneSelect from './ToneSelect';
import { bassArpeggioNotes } from '../utils/bassPlayback';

interface Props {
  chordSymbol: string;
  tuning: string[];
  instrument?: Instrument;
  leftHanded: boolean;
  numFrets: number;
  /**
   * Shape to draw and play instead of the selected voicing card.
   * Clicking a card clears it so the list stays interactive.
   */
  overrideShape?: ChordShape | null;
  /** Fired when a voicing card replaces the override. */
  onOverrideClear?: () => void;
}

type MarkerMode = ChordMarkerMode;

const FINGERS_NEED_VOICING = 'Select a single voicing to see fingerings';

const ZONE_CHIP: Record<string, string> = {
  open: 'Open 0–4',
  iii: 'Pos III 2–6',
  v: 'Pos V 4–8',
  vii: 'Pos VII 6–10',
  ix: 'Pos IX 8–12',
  xii: 'Pos XII 11–15',
  upper14: 'Upper 14–19',
  upper18: 'Upper 18–24',
};

const STYLES: { id: VoicingStyle; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'full', label: 'Full' },
  { id: 'triad', label: 'Triad (3-str)' },
  { id: 'drop2', label: '4-String' },
  { id: 'shell', label: 'Shell (1-3-7)' },
];

const GROUPS: { id: StringGroup; label: string }[] = [
  { id: 'all', label: 'All strings' },
  { id: 'low', label: 'Low strings' },
  { id: 'mid', label: 'Mid strings' },
  { id: 'high', label: 'High strings' },
];

function shapeMarkers(shape: ChordShape, marker: MarkerMode, spell: (pc: string) => string): CellMarker[] {
  return shape.positions.map((p) => {
    const finger = shape.fingerMap[p.string];
    const label =
      marker === 'note' ? spell(p.pc) : marker === 'finger' ? (finger == null ? '0' : String(finger)) : p.degree;
    return {
      string: p.string,
      fret: p.fret,
      color: colorForDegree(p.degree),
      label,
    };
  });
}

function mutedFromShape(shape: ChordShape): number[] {
  return shape.frets.flatMap((fret, index) => (fret === null ? [index] : []));
}

function frettedNotes(shape: ChordShape, tuning: string[]): string[] {
  return shape.positions
    .slice()
    .sort((a, b) => a.string - b.string)
    .map((p) => noteAtFret(tuning[p.string], p.fret));
}

function inversionBadge(name: InversionName): string {
  if (name === '1st Inv') return '1st inv';
  if (name === '2nd Inv') return '2nd inv';
  if (name === '3rd Inv') return '3rd inv';
  if (name === 'Ext Bass') return 'ext bass';
  return 'Root';
}

export function ChordView({
  chordSymbol,
  tuning,
  instrument = 'guitar',
  leftHanded,
  numFrets,
  overrideShape = null,
  onOverrideClear,
}: Props) {
  const [selected, setSelected] = useState<number | null>(0);
  const [zoneId, setZoneId] = useState('all');
  const [voicingStyle, setVoicingStyle] = useState<VoicingStyle>('all');
  const [stringGroup, setStringGroup] = useState<StringGroup>('all');
  const [marker, setMarker] = useState<MarkerMode>('degree');
  // Dismissed only for the shape currently passed in. A new shape (next progression
  // step, or the same step chosen again after the override was cleared) shows again.
  const [overrideEpoch, setOverrideEpoch] = useState<{ shape: ChordShape | null; dismissed: boolean }>({
    shape: null,
    dismissed: false,
  });
  if (overrideEpoch.shape !== overrideShape) {
    setOverrideEpoch({ shape: overrideShape, dismissed: false });
  }
  const activeOverride = overrideShape && !overrideEpoch.dismissed ? overrideShape : null;

  const noteSet = useMemo(() => notesForChord(chordSymbol), [chordSymbol]);
  const flats = prefersFlatKey(noteSet.root) || tuningUsesFlats(tuning);
  const spell = (pc: string) => spellPitchClass(pc, flats);
  const buckets = useMemo(
    () => findChordShapesByPosition(chordSymbol, tuning, { maxFrets: numFrets, voicingStyle, stringGroup, instrument }),
    [chordSymbol, tuning, numFrets, voicingStyle, stringGroup, instrument],
  );

  const zoneOk = zoneId === 'all' || buckets.some((b) => b.zone.id === zoneId);
  if (!zoneOk) setZoneId('all');

  const shapes = useMemo(() => {
    if (!zoneOk || zoneId === 'all') {
      const seen = new Set<string>();
      const mixed = [];
      for (const bucket of buckets) {
        let kept = 0;
        for (const shape of bucket.shapes) {
          const key = shape.frets.map((f) => (f == null ? 'x' : f)).join('-');
          if (seen.has(key)) continue;
          seen.add(key);
          mixed.push(shape);
          kept += 1;
          if (kept >= 3) break;
        }
      }
      return mixed;
    }
    return buckets.find((b) => b.zone.id === zoneId)?.shapes ?? [];
  }, [buckets, zoneId, zoneOk]);

  // Reset to the first voicing when the chord, tuning, or filters change, without an effect.
  const shapeKey = `${chordSymbol}|${tuning.join(',')}|${numFrets}|${voicingStyle}|${stringGroup}|${zoneId}|${shapes.length}`;
  const [trackedShapeKey, setTrackedShapeKey] = useState(shapeKey);
  if (trackedShapeKey !== shapeKey) {
    setTrackedShapeKey(shapeKey);
    setSelected(shapes.length ? 0 : null);
  }

  const showing = selected != null && shapes[selected] ? shapes[selected] : null;
  const boardShape = activeOverride ?? showing;
  const markerState = chordMarkerState(marker, boardShape != null);

  const highlightedNotes: HighlightMap = {};
  for (const p of noteSet.pitches) {
    highlightedNotes[p.pc] = {
      color: colorForDegree(p.degree),
      label: markerState.active === 'note' ? spell(p.pc) : p.degree,
    };
  }

  const positions: CellMarker[] | undefined = boardShape ? shapeMarkers(boardShape, markerState.active, spell) : undefined;
  const mutedStrings: number[] | undefined = boardShape ? mutedFromShape(boardShape) : undefined;

  const showAllTones = () => {
    setSelected(null);
    if (!overrideShape) return;
    setOverrideEpoch({ shape: overrideShape, dismissed: true });
    onOverrideClear?.();
  };

  const chooseVoicing = (index: number) => {
    if (overrideShape) {
      setSelected(index);
      setOverrideEpoch({ shape: overrideShape, dismissed: true });
      onOverrideClear?.();
      return;
    }
    setSelected(selected === index ? null : index);
  };

  const playSelectedShape = () => {
    // Cut any current playback so rapid presses don't stack.
    stopAll();
    if (!boardShape) {
      const stacked = voicePitchClasses(noteSet.pitches.map((p) => p.pc), instrument === 'bass' ? 1 : 3);
      if (instrument === 'bass') void playSequence(bassArpeggioNotes(stacked), 0.28);
      else playChord(stacked);
      return;
    }
    // Play the actual fretted notes (with their real octaves) of the shape on the board.
    const notes = frettedNotes(boardShape, tuning);
    if (instrument === 'bass') void playSequence(bassArpeggioNotes(notes), 0.28);
    else playChord(notes);
  };

  if (!noteSet.pitches.length) {
    return <div className="alert">Unknown chord: {chordSymbol}</div>;
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <span className="title">{spellChordSymbol(noteSet.name, flats)}</span>
        <span className="muted">{noteSet.pitches.map((p) => spell(p.pc)).join(' · ')}</span>
        <button type="button" onClick={playSelectedShape} className="btn btn-primary">
          ▶ Play
        </button>
        <ToneSelect hidden={instrument === 'bass'} />
        <button type="button" className="btn" aria-pressed={selected == null && !activeOverride} onClick={showAllTones}>
          All tones
        </button>
        <div className="seg ml-auto" role="group" aria-label="Fretboard marker text">
          {(
            [
              ['degree', 'Degrees'],
              ['note', 'Notes'],
              ['finger', 'Fingers'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMarker(id)}
              aria-pressed={markerState.active === id}
              disabled={id === 'finger' && markerState.fingersDisabled}
              title={id === 'finger' && markerState.fingersDisabled ? FINGERS_NEED_VOICING : undefined}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <Fretboard
          tuning={tuning}
          instrument={instrument}
          numFrets={numFrets}
          fretRange={[0, numFrets]}
          leftHanded={leftHanded}
          spellFlats={flats}
          onCellClick={(_stringIndex, _fret, note) => {
            stopAll();
            void playChord([note], '8n');
          }}
          highlightedNotes={boardShape ? undefined : highlightedNotes}
          positions={positions}
          mutedStrings={mutedStrings}
          showAllNotes={!boardShape}
        />
        <div className="legend">
          {noteSet.pitches.map((p) => (
            <span key={p.pc} className="legend-item">
              <span className="swatch" style={{ background: colorForDegree(p.degree) }} />
              {spell(p.pc)} <span className="faint">({p.degree})</span>
            </span>
          ))}
        </div>
      </div>

      <div className="panel stack-sm">
        <div className="panel-title">Playable voicings</div>
        {shapes.length > 0 ? (
          <div className="voicing-list">
            {shapes.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => chooseVoicing(i)}
                aria-pressed={!activeOverride && selected === i}
                className="voicing"
                title={`${s.positionLabel}, ${inversionBadge(s.inversion)}, ${s.fingers} finger(s), base fret ${s.baseFret}`}
              >
                <span className="voicing-frets">
                  {s.frets.map((f, si) => (
                    <span key={si} className={f === null ? 'voicing-cell is-mute' : 'voicing-cell'}>
                      {f === null ? 'x' : f}
                    </span>
                  ))}
                </span>
                <span className="voicing-meta">
                  {s.baseFret === 0 ? 'Open' : `fr. ${s.baseFret}`}
                  {' · '}
                  {inversionBadge(s.inversion)}
                  {' · '}
                  {s.fingers}f
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="hint hint-flush">No playable voicings in this zone with these filters.</p>
        )}
        <details className="options-panel" style={{ padding: 0, border: 'none', background: 'transparent' }}>
          <summary className="options-summary">Voicing filters</summary>
          <div className="stack-sm options-body">
            <div className="chip-row" role="group" aria-label="Neck position">
              <button type="button" className="chip" aria-pressed={zoneId === 'all'} onClick={() => setZoneId('all')}>
                All zones
              </button>
              {buckets.map((bucket) => (
                <button
                  key={bucket.zone.id}
                  type="button"
                  className="chip"
                  aria-pressed={zoneId === bucket.zone.id}
                  onClick={() => setZoneId(bucket.zone.id)}
                >
                  <span>{ZONE_CHIP[bucket.zone.id] ?? bucket.zone.label}</span>
                  <span className="faint small">{bucket.count}</span>
                </button>
              ))}
            </div>
            <div className="control-row">
              <label className="field">
                Voicing
                <select
                  value={voicingStyle}
                  onChange={(e) => setVoicingStyle(e.target.value as VoicingStyle)}
                  className="control"
                >
                  {STYLES.map((style) => (
                    <option key={style.id} value={style.id}>
                      {style.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Strings
                <select
                  value={stringGroup}
                  onChange={(e) => setStringGroup(e.target.value as StringGroup)}
                  className="control"
                >
                  {GROUPS.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}

export default ChordView;
