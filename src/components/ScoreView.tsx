import {
  aboveStaffStack,
  beamBeatTicks,
  beamGroupIndex,
  beamGroups,
  bendIntervalLabel,
  chordStems,
  eventColumnLabels,
  eventMarkAnchor,
  eventRhythm,
  layoutScore,
  measureNumberY,
  notationHammerSlur,
  chordRhythmDotX,
  chordRhythmDotYs,
  noteY,
  staffY,
  DEAD_HALF,
  HARMONIC_HALF_H,
  HARMONIC_HALF_W,
  NOTEHEAD_ROTATION,
  NOTEHEAD_RX,
  NOTEHEAD_RY,
  RHYTHM_DOT_R,
  RHYTHM_DOT_STEP,
  STAFF_SPACE,
  STEM_LEN,
  systemHasLetRing,
  systemHasPalmMute,
  tabBeamGroups,
  tabHammerSlur,
  tabRhythmTop,
  tabStringY,
  tabFretLabel,
  tabFretWidth,
  tabY,
  TAB_SPACE,
  TAB_STEM_LEN,
  tappedHarmonicLabelY,
} from '../translator/layout';
import { BEAM_STACK, beamStrokes, durationBeamLevel, uniqueBeamStems } from '../translator/beams';
import type { LaidEvent, LaidMeasure, LaidNote, LaidSystem, ScoreViewMode } from '../translator/layout';
import type { ScoreClef } from '../translator/pitch';
import type { Score } from '../translator/types';
import { AccidentalGlyph, BASS_CLEF_WIDTH, BassClefGlyph, CLEF_WIDTH, RestGlyph, TrebleClefGlyph } from './ScoreGlyphs';

interface Props {
  score: Score;
  tuning: string[];
  width: number;
  mode?: ScoreViewMode;
  clef?: ScoreClef;
}

const KEY_SHARP_POS = [8, 5, 9, 6, 3, 7, 4];
const KEY_FLAT_POS = [4, 7, 3, 6, 2, 5, 1];
const BASS_KEY_SHARP_POS = [6, 3, 7, 4, 1, 5, 2];
const BASS_KEY_FLAT_POS = [2, 5, 1, 4, 0, 3, -1];

function DeadNotehead({ x, y }: { x: number; y: number }) {
  return (
    <g className="score-dead-mark" data-testid="dead-notehead">
      <line x1={x - DEAD_HALF} y1={y - DEAD_HALF} x2={x + DEAD_HALF} y2={y + DEAD_HALF} />
      <line x1={x - DEAD_HALF} y1={y + DEAD_HALF} x2={x + DEAD_HALF} y2={y - DEAD_HALF} />
    </g>
  );
}

function HarmonicNotehead({ x, y, open }: { x: number; y: number; open: boolean }) {
  return (
    <polygon
      className={open ? 'score-notehead is-harmonic is-open' : 'score-notehead is-harmonic'}
      data-testid="harmonic-notehead"
      points={`${x},${y - HARMONIC_HALF_H} ${x + HARMONIC_HALF_W},${y} ${x},${y + HARMONIC_HALF_H} ${x - HARMONIC_HALF_W},${y}`}
    />
  );
}

function TechniqueMarks({
  events,
  staffTop,
  tabTop,
  stringCount,
  showNotation,
  showTab,
}: {
  events: LaidEvent[];
  staffTop: number;
  tabTop: number;
  stringCount: number;
  showNotation: boolean;
  showTab: boolean;
}) {
  const marks: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    midX: number;
    midY: number;
    labelY: number;
    label: string;
    tab: boolean;
  }[] = [];
  for (let i = 0; i < events.length; i++) {
    for (const laid of events[i].notes) {
      const tech = laid.note.techniques.includes('h') ? 'H' : laid.note.techniques.includes('p') ? 'P' : null;
      if (!tech) continue;
      const next = events.slice(i + 1).find((event) =>
        event.notes.some((other) => other.note.string === laid.note.string && other.note.pitch),
      );
      const target = next?.notes.find((other) => other.note.string === laid.note.string);
      if (!target) continue;
      if (showNotation) {
        const slur = notationHammerSlur(laid, target, staffTop, events[i].notes, next?.notes ?? [target]);
        marks.push({ ...slur, label: tech, tab: false });
      }
      if (showTab && laid.note.string != null && target.note.string != null) {
        const slur = tabHammerSlur(
          laid.x,
          tabStringY(tabTop, laid.note.string, stringCount) - 10,
          target.x,
          tabStringY(tabTop, target.note.string, stringCount) - 10,
        );
        marks.push({ ...slur, label: tech, tab: true });
      }
    }
  }
  return (
    <>
      {marks.map((mark, index) => {
        return (
          <g key={index} className="score-technique" data-testid={`technique-${mark.label.toLowerCase()}`}>
            <path
              className="score-slur"
              d={`M${mark.x1} ${mark.y1} Q${mark.midX} ${mark.midY} ${mark.x2} ${mark.y2}`}
            />
            <text className="score-tech-label" x={mark.midX} y={mark.labelY} textAnchor="middle">
              {mark.label}
            </text>
          </g>
        );
      })}
    </>
  );
}

function nextStringNote(events: LaidEvent[], index: number, string: number | null): LaidNote | null {
  if (string == null) return null;
  for (let i = index + 1; i < events.length; i++) {
    const found = events[i].notes.find((other) => other.note.string === string && (other.note.pitch || other.note.dead));
    if (found) return found;
  }
  return null;
}

function SlideMarks({
  events,
  staffTop,
  tabTop,
  stringCount,
  showNotation,
  showTab,
}: {
  events: LaidEvent[];
  staffTop: number;
  tabTop: number;
  stringCount: number;
  showNotation: boolean;
  showTab: boolean;
}) {
  const slides: { x1: number; y1: number; x2: number; y2: number; tab: boolean }[] = [];
  for (let i = 0; i < events.length; i++) {
    for (const laid of events[i].notes) {
      const up = laid.note.techniques.includes('/');
      const down = laid.note.techniques.includes('\\');
      if (!up && !down) continue;
      const target = nextStringNote(events, i, laid.note.string);
      if (!target) continue;
      const rise = up ? 5.5 : -5.5;
      if (showNotation) {
        const y1 = noteY(staffTop, laid.staffPos) - 8;
        const y2 = noteY(staffTop, target.staffPos) - 8;
        slides.push({
          x1: laid.noteheadX + 6.5,
          y1: Math.abs(y2 - y1) < 1.5 ? y1 + rise : y1,
          x2: target.noteheadX - 6.5,
          y2: Math.abs(y2 - y1) < 1.5 ? y2 - rise : y2,
          tab: false,
        });
      }
      if (showTab && laid.note.string != null && target.note.string != null) {
        const y1 = tabStringY(tabTop, laid.note.string, stringCount);
        const y2 = tabStringY(tabTop, target.note.string, stringCount);
        slides.push({
          x1: laid.x + 8,
          y1: y1 + rise,
          x2: target.x - 8,
          y2: y2 - rise,
          tab: true,
        });
      }
    }
  }
  return (
    <>
      {slides.map((slide, index) => (
        <line
          key={index}
          className="score-slide"
          data-testid={slide.tab ? 'tab-slide' : 'notation-slide'}
          x1={slide.x1}
          y1={slide.y1}
          x2={slide.x2}
          y2={slide.y2}
        />
      ))}
    </>
  );
}

function vibratoPath(x1: number, x2: number, y: number): string {
  const width = Math.max(16, x2 - x1);
  const steps = Math.max(4, Math.round(width / 5));
  let d = `M${x1} ${y}`;
  for (let i = 1; i <= steps; i++) {
    const x = x1 + (width * i) / steps;
    const yy = y + (i % 2 === 0 ? 2.4 : -2.4);
    d += ` L${x} ${yy}`;
  }
  return d;
}

function measureBeamGroup(score: Score, measure: LaidMeasure): (onset: number) => number {
  return (onset) => beamGroupIndex(onset, score.divisions, measure.measure.beats, measure.measure.beatType);
}

function measureBeatTicks(score: Score, measure: LaidMeasure): number {
  return beamBeatTicks(score.divisions, measure.measure.beats, measure.measure.beatType);
}

function TechniqueSuite({
  system,
  score,
  scoreWidth,
  staffTop,
  tabTop,
  stringCount,
  showNotation,
  showTab,
}: {
  system: LaidSystem;
  score: Score;
  scoreWidth: number;
  staffTop: number;
  tabTop: number;
  stringCount: number;
  showNotation: boolean;
  showTab: boolean;
}) {
  const palmMute = systemHasPalmMute(system.measures);
  const letRing = systemHasLetRing(system.measures);
  const stacks: { event: LaidEvent; stack: ReturnType<typeof aboveStaffStack>; beamY: number | null }[] = [];
  for (const measure of system.measures) {
    const beatTicks = measureBeatTicks(score, measure);
    const groupOf = measureBeamGroup(score, measure);
    for (const event of measure.events) {
      let beamY: number | null = null;
      if (showNotation) {
        for (const group of beamGroups(measure.events, beatTicks, groupOf)) {
          if (!group.some((note) => event.notes.includes(note))) continue;
          beamY = Math.min(...group.map((note) => noteY(staffTop, note.staffPos) - STEM_LEN));
        }
      }
      const anchor = eventMarkAnchor(event, staffTop, tabTop, stringCount, showNotation, beamY);
      stacks.push({ event, stack: aboveStaffStack(anchor, event, palmMute, letRing), beamY });
    }
  }
  const palmY = palmMute ? Math.min(...stacks.map((item) => item.stack.palmMuteY)) : 0;
  const ringY = letRing ? Math.min(...stacks.map((item) => item.stack.letRingY)) : 0;

  const spanMarks = (flag: 'palmMute' | 'letRing', y: number, label: string, testId: string) => {
    const groups: { start: number; end: number }[] = [];
    let start: number | null = null;
    let end = 0;
    for (const item of stacks) {
      const on = item.event.notes.some((laid) => laid.note[flag]);
      if (on) {
        if (start == null) start = item.event.x;
        end = item.event.x;
      } else if (start != null) {
        groups.push({ start, end });
        start = null;
      }
    }
    if (start != null) groups.push({ start, end });
    if (!groups.length) return null;
    return groups.map((group, index) => (
      <g key={`${testId}-${index}`} data-testid={testId}>
        <text className="score-span-label" x={group.start} y={y} textAnchor="start">
          {label}
        </text>
        <line
          className="score-span-dash"
          x1={group.start + label.length * 5.4 + 4}
          x2={Math.min(scoreWidth - 2, Math.max(group.end + 18, group.start + label.length * 5.4 + 28))}
          y1={y - 3}
          y2={y - 3}
        />
      </g>
    ));
  };

  return (
    <g className="score-technique-suite">
      {system.measures.map((measure) => (
        <SlideMarks
          key={`slide-${measure.measure.number}`}
          events={measure.events}
          staffTop={staffTop}
          tabTop={tabTop}
          stringCount={stringCount}
          showNotation={showNotation}
          showTab={showTab}
        />
      ))}
      {stacks.map(({ event, stack }, index) => {
        const labels = eventColumnLabels(event).filter((label) => (showNotation ? label !== 'T.H.' : true));
        const bendNote = event.notes.find((laid) => laid.note.techniques.includes('b') || laid.note.bendSemitones != null);
        const vibrato = event.notes.some((laid) => laid.note.techniques.includes('~'));
        const bendBase = stack.bendTop;
        return (
          <g key={index}>
            {labels.map((label, labelIndex) => (
              <text
                key={label}
                className="score-mark-label"
                data-testid={`mark-${label.replace(/[^A-Za-z0-9]/g, '').toLowerCase()}`}
                x={event.x}
                y={stack.labelY - labelIndex * 10}
                textAnchor="middle"
              >
                {label}
              </text>
            ))}
            {bendNote && (
              <g data-testid="bend-mark">
                <path
                  className="score-bend"
                  d={`M${event.x + 2} ${bendBase - 1} C${event.x + 10} ${bendBase - 10} ${event.x + 10} ${bendBase - 20} ${event.x + 5} ${bendBase - 26}`}
                />
                <path
                  className="score-bend"
                  d={`M${event.x + 1.5} ${bendBase - 21} L${event.x + 5} ${bendBase - 28} L${event.x + 9} ${bendBase - 21.5}`}
                />
                <text
                  className="score-bend-label"
                  x={event.x + (bendNote.note.bendRelease ? 28 : 12)}
                  y={bendBase - 18}
                  textAnchor="start"
                >
                  {bendIntervalLabel(bendNote.note.bendSemitones ?? 2)}
                </text>
                {bendNote.note.bendRelease && (
                  <g data-testid="bend-release">
                    <path
                      className="score-bend"
                      d={`M${event.x + 14} ${bendBase - 26} C${event.x + 20} ${bendBase - 18} ${event.x + 20} ${bendBase - 8} ${event.x + 15} ${bendBase - 1}`}
                    />
                    <path
                      className="score-bend"
                      d={`M${event.x + 11.5} ${bendBase - 6} L${event.x + 15} ${bendBase - 0.5} L${event.x + 19} ${bendBase - 6}`}
                    />
                  </g>
                )}
              </g>
            )}
            {vibrato && (
              <path
                className="score-vibrato"
                data-testid="vibrato-mark"
                d={vibratoPath(event.x - 4, event.x + 18, stack.vibratoY)}
              />
            )}
          </g>
        );
      })}
      {palmMute && spanMarks('palmMute', palmY, 'P.M.', 'palm-mute-mark')}
      {letRing && spanMarks('letRing', ringY, 'let ring', 'let-ring-mark')}
    </g>
  );
}

function GhostParens({ x, y }: { x: number; y: number }) {
  return (
    <g className="score-ghost" data-testid="ghost-notehead">
      <path className="score-ghost-paren" d={`M${x - 9.5} ${y - 7} Q${x - 14} ${y} ${x - 9.5} ${y + 7}`} />
      <path className="score-ghost-paren" d={`M${x + 9.5} ${y - 7} Q${x + 14} ${y} ${x + 9.5} ${y + 7}`} />
    </g>
  );
}

function AccidentalMark({ kind, x, y }: { kind: string; x: number; y: number }) {
  return <AccidentalGlyph kind={kind} x={x} y={y} />;
}

function LedgerLines({
  x,
  noteheadX,
  staffTop,
  staffPos,
}: {
  x: number;
  noteheadX: number;
  staffTop: number;
  staffPos: number;
}) {
  const lines: number[] = [];
  if (staffPos <= -2) {
    for (let pos = -2; pos >= staffPos; pos -= 2) lines.push(pos);
  }
  if (staffPos >= 10) {
    for (let pos = 10; pos <= staffPos; pos += 2) lines.push(pos);
  }
  const left = Math.min(x, noteheadX) - 8;
  const right = Math.max(x, noteheadX) + 8;
  return (
    <>
      {lines.map((pos) => (
        <line
          key={pos}
          className="score-ledger"
          x1={left}
          x2={right}
          y1={noteY(staffTop, pos)}
          y2={noteY(staffTop, pos)}
        />
      ))}
    </>
  );
}

function RestMark({ x, staffTop, type }: { x: number; staffTop: number; type: string }) {
  return <RestGlyph x={x} staffTop={staffTop} type={type} />;
}

function Clef({ x, staffTop, clef }: { x: number; staffTop: number; clef: ScoreClef }) {
  const width = clef === 'bass' ? BASS_CLEF_WIDTH : CLEF_WIDTH;
  return (
    <g>
      {clef === 'bass' ? <BassClefGlyph x={x} staffTop={staffTop} /> : <TrebleClefGlyph x={x} staffTop={staffTop} />}
      <text className="score-8vb" x={x + width / 2} y={staffTop + STAFF_SPACE * 4 + 26} textAnchor="middle">
        8
      </text>
    </g>
  );
}

function beamCount(type: string): number {
  return durationBeamLevel(type);
}

function stemTip(laid: LaidNote, staffTop: number): { x: number; y: number; noteY: number } {
  const y = noteY(staffTop, laid.staffPos);
  const x = laid.stemUp ? laid.x + NOTEHEAD_RX : laid.x - NOTEHEAD_RX;
  const tip = laid.stemUp ? y - STEM_LEN : y + STEM_LEN;
  return { x, y: tip, noteY: y };
}

function chordStemGeometry(notes: LaidNote[], staffTop: number, stemUp: boolean): { x: number; y1: number; y2: number } {
  const ys = notes.map((note) => noteY(staffTop, note.staffPos));
  const x = notes[0].x + (stemUp ? NOTEHEAD_RX : -NOTEHEAD_RX);
  if (stemUp) return { x, y1: Math.max(...ys), y2: Math.min(...ys) - STEM_LEN };
  return { x, y1: Math.min(...ys), y2: Math.max(...ys) + STEM_LEN };
}

function notationBeamStems(group: LaidNote[], staffTop: number) {
  return uniqueBeamStems(
    group.map((note) => ({
      x: stemTip(note, staffTop).x,
      level: beamCount(note.note.type),
    })),
  );
}

function Beams({
  events,
  staffTop,
  beatTicks,
  groupOf,
}: {
  events: LaidEvent[];
  staffTop: number;
  beatTicks: number;
  groupOf: (onset: number) => number;
}) {
  const groups = beamGroups(events, beatTicks, groupOf);
  return (
    <>
      {groups.map((group, index) => {
        const stems = notationBeamStems(group, staffTop);
        const beamY = Math.min(...group.map((note) => stemTip(note, staffTop).y));
        return (
          <g key={index}>
            {beamStrokes(stems).map((stroke, beam) => (
              <line
                key={beam}
                className="score-beam"
                data-testid="notation-beam"
                data-beam-level={stroke.level}
                data-stub={stroke.stub ? 'true' : undefined}
                x1={stroke.x1}
                x2={stroke.x2}
                y1={beamY + stroke.level * BEAM_STACK}
                y2={beamY + stroke.level * BEAM_STACK}
              />
            ))}
          </g>
        );
      })}
    </>
  );
}

function beamedNotes(events: LaidEvent[], beatTicks: number, groupOf: (onset: number) => number): Set<LaidNote> {
  return new Set(beamGroups(events, beatTicks, groupOf).flat());
}

function tabFlagCount(type: string): number {
  return durationBeamLevel(type);
}

/** Guitar Pro / tabkit rhythm under a tab-only staff: stems, beams, flags, dots, rests. */
function TabRhythm({
  measure,
  tabTop,
  stringCount,
  beatTicks,
  groupOf,
}: {
  measure: LaidMeasure;
  tabTop: number;
  stringCount: number;
  beatTicks: number;
  groupOf: (onset: number) => number;
}) {
  const stemTop = tabRhythmTop(tabTop, stringCount);
  const stemBot = stemTop + TAB_STEM_LEN;
  const groups = tabBeamGroups(measure.events, beatTicks, groupOf);
  const beamed = new Set(groups.flat());
  return (
    <g className="score-tab-rhythm" data-testid="tab-rhythm">
      {groups.map((group, index) => {
        const stems = uniqueBeamStems(
          group.map((event) => ({ x: event.x, level: tabFlagCount(eventRhythm(event).type) })),
        );
        return (
          <g key={`beam-${index}`}>
            {beamStrokes(stems).map((stroke, beam) => (
              <line
                key={beam}
                className="score-beam"
                data-testid="tab-rhythm-beam"
                data-beam-level={stroke.level}
                data-stub={stroke.stub ? 'true' : undefined}
                x1={stroke.x1}
                x2={stroke.x2}
                y1={stemBot - stroke.level * BEAM_STACK}
                y2={stemBot - stroke.level * BEAM_STACK}
              />
            ))}
          </g>
        );
      })}
      {measure.events.map((event, eventIndex) => {
        const rhythm = eventRhythm(event);
        if (rhythm.rest) {
          return (
            <g key={eventIndex} data-testid="tab-rhythm-rest">
              <RestMark x={event.x} staffTop={stemTop - STAFF_SPACE} type={rhythm.type} />
            </g>
          );
        }
        if (rhythm.type === 'whole') {
          return rhythm.dots > 0 ? (
            <circle
              key={eventIndex}
              className="score-dot"
              data-testid="tab-rhythm-dot"
              cx={event.x + 8}
              cy={stemTop + 8}
              r={1.35}
            />
          ) : null;
        }
        const flags = beamed.has(event) ? 0 : tabFlagCount(rhythm.type);
        return (
          <g key={eventIndex}>
            <line
              className="score-stem"
              data-testid="tab-rhythm-stem"
              x1={event.x}
              x2={event.x}
              y1={stemTop}
              y2={stemBot}
            />
            {rhythm.type === 'half' && (
              <circle
                className="score-tab-half"
                data-testid="tab-rhythm-half"
                cx={event.x}
                cy={stemBot}
                r={3.1}
              />
            )}
            {Array.from({ length: flags }, (_, flag) => (
              <path
                key={flag}
                className="score-flag"
                data-testid="tab-rhythm-flag"
                d={`M${event.x} ${stemBot - flag * 4} C${event.x + 8} ${stemBot - 4 - flag * 4} ${event.x + 8} ${stemBot - 10 - flag * 4} ${event.x + 2} ${stemBot - 14 - flag * 4}`}
              />
            ))}
            {rhythm.dots > 0 && (
              <circle
                className="score-dot"
                data-testid="tab-rhythm-dot"
                cx={event.x + 7.2}
                cy={stemTop + 9}
                r={1.35}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

function MeasureNotes({
  measure,
  staffTop,
  tabTop,
  stringCount,
  beatTicks,
  groupOf,
  showNotation,
  showTab,
}: {
  measure: LaidMeasure;
  staffTop: number;
  tabTop: number;
  stringCount: number;
  beatTicks: number;
  groupOf: (onset: number) => number;
  showNotation: boolean;
  showTab: boolean;
}) {
  const beamed = beamedNotes(measure.events, beatTicks, groupOf);
  const groups = beamGroups(measure.events, beatTicks, groupOf);
  const beamYByNote = new Map<LaidNote, number>();
  for (const group of groups) {
    const beamY = Math.min(...group.map((note) => stemTip(note, staffTop).y));
    for (const note of group) beamYByNote.set(note, beamY);
  }
  return (
    <>
      {showNotation && <Beams events={measure.events} staffTop={staffTop} beatTicks={beatTicks} groupOf={groupOf} />}
      <TechniqueMarks
        events={measure.events}
        staffTop={staffTop}
        tabTop={tabTop}
        stringCount={stringCount}
        showNotation={showNotation}
        showTab={showTab}
      />
      {measure.events.map((event, eventIndex) => {
        const eventBeams = event.notes
          .map((note) => beamYByNote.get(note))
          .filter((value): value is number => value != null);
        const eventBeamY = eventBeams.length ? Math.min(...eventBeams) : null;
        return (
          <g key={eventIndex}>
          {showNotation && event.rest && event.notes.length === 0 && (
            <RestMark x={event.x} staffTop={staffTop} type={event.rest.type} />
          )}
          {showNotation &&
            chordStems(event.notes).map((stem, stemIndex) => {
              if (stem.notes[0].note.type === 'whole') return null;
              const geometry = chordStemGeometry(stem.notes, staffTop, stem.stemUp);
              const beamY = beamYByNote.get(stem.notes[0]);
              const stemEnd = beamY ?? geometry.y2;
              const isBeamed = stem.notes.some((note) => beamed.has(note));
              return (
                <g key={`stem-${stemIndex}`}>
                  <line
                    className="score-stem"
                    data-testid="chord-stem"
                    data-stem={stem.stemUp ? 'up' : 'down'}
                    x1={geometry.x}
                    x2={geometry.x}
                    y1={geometry.y1}
                    y2={stemEnd}
                  />
                  {!isBeamed && beamCount(stem.notes[0].note.type) > 0 && (
                    <path
                      className="score-flag"
                      d={
                        stem.stemUp
                          ? `M${geometry.x} ${stemEnd} C${geometry.x + 8} ${stemEnd + 4} ${geometry.x + 8} ${stemEnd + 10} ${geometry.x + 2} ${stemEnd + 14}`
                          : `M${geometry.x} ${stemEnd} C${geometry.x + 8} ${stemEnd - 4} ${geometry.x + 8} ${stemEnd - 10} ${geometry.x + 2} ${stemEnd - 14}`
                      }
                    />
                  )}
                </g>
              );
            })}
          {event.notes.map((laid, noteIndex) => {
            const y = noteY(staffTop, laid.staffPos);
            const filled = laid.note.type !== 'whole' && laid.note.type !== 'half';
            const tabLabel = tabFretLabel(laid.note).replace(/x/g, '×');
            const tabWidth = Math.max(13, tabFretWidth(laid.note));
            return (
              <g key={noteIndex}>
                {showNotation && (
                  <LedgerLines x={laid.x} noteheadX={laid.noteheadX} staffTop={staffTop} staffPos={laid.staffPos} />
                )}
                {showNotation && laid.accidental && (
                  <AccidentalMark kind={laid.accidental} x={laid.accidentalX} y={y} />
                )}
                {showNotation && laid.note.dead && <DeadNotehead x={laid.noteheadX} y={y} />}
                {showNotation && !laid.note.dead && laid.note.harmonic != null && (
                  <HarmonicNotehead x={laid.noteheadX} y={y} open={!filled} />
                )}
                {showNotation && laid.note.harmonicKind === 'tapped' && (
                  <text
                    className="score-th-label"
                    data-testid="tapped-harmonic-label"
                    x={laid.noteheadX}
                    y={tappedHarmonicLabelY(event, staffTop, eventBeamY)}
                    textAnchor="middle"
                  >
                    T.H.
                  </text>
                )}
                {showNotation && !laid.note.dead && laid.note.harmonic == null && (
                  <ellipse
                    className={filled ? 'score-notehead' : 'score-notehead is-open'}
                    data-testid="notation-notehead"
                    data-notehead-x={laid.noteheadX}
                    cx={laid.noteheadX}
                    cy={y}
                    rx={NOTEHEAD_RX}
                    ry={NOTEHEAD_RY}
                    transform={`rotate(${NOTEHEAD_ROTATION} ${laid.noteheadX} ${y})`}
                  />
                )}
                {showNotation && laid.note.ghost && <GhostParens x={laid.noteheadX} y={y} />}
                {showNotation && laid.note.dots > 0 &&
                  Array.from({ length: laid.note.dots }, (_, dot) => (
                    <circle
                      key={dot}
                      className="score-dot"
                      data-testid="notation-dot"
                      cx={chordRhythmDotX(event.notes) + dot * RHYTHM_DOT_STEP}
                      cy={chordRhythmDotYs(staffTop, event.notes)[noteIndex]}
                      r={RHYTHM_DOT_R}
                    />
                  ))}
                {showTab && laid.note.string != null && (
                  <g>
                    <rect
                      className="score-fret-bg"
                      x={laid.x - tabWidth / 2}
                      y={tabStringY(tabTop, laid.note.string, stringCount) - 6.5}
                      width={tabWidth}
                      height={13}
                    />
                    <text
                      className={laid.note.unplayable ? 'score-fret is-bad' : 'score-fret'}
                      data-testid={
                        laid.note.dead
                          ? 'tab-dead'
                          : laid.note.harmonicKind === 'tapped'
                            ? 'tab-tapped-harmonic'
                            : laid.note.harmonicKind === 'pinch'
                              ? 'tab-pinch-harmonic'
                              : laid.note.harmonic != null
                                ? 'tab-harmonic'
                                : laid.note.ghost
                                  ? 'tab-ghost'
                                  : 'tab-fret'
                      }
                      x={laid.x}
                      y={tabStringY(tabTop, laid.note.string, stringCount) + 3.6}
                      textAnchor="middle"
                    >
                      {tabLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          </g>
        );
      })}
    </>
  );
}

/** Synced notation staff and tab. Guitar uses treble 8vb; bass uses bass clef 8vb. */
export function ScoreView({ score, tuning, width, mode = 'both', clef = 'treble' }: Props) {
  const layout = layoutScore(score, width, tuning.length, mode, clef);
  const sharpPos = clef === 'bass' ? BASS_KEY_SHARP_POS : KEY_SHARP_POS;
  const flatPos = clef === 'bass' ? BASS_KEY_FLAT_POS : KEY_FLAT_POS;
  const showNotation = mode !== 'tab';
  const showTab = mode !== 'notation';
  const showTabRhythm = mode === 'tab';
  return (
    <svg
      className="score-svg"
      data-testid="score-svg"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width="100%"
      role="img"
      aria-label={`${score.title} in standard notation and ${clef === 'bass' ? 'bass' : 'guitar'} tab`}
    >
      {layout.systems.map((system, systemIndex) => {
        const top = staffY(system.y, system.staffOffset);
        const tabTop = tabY(system.y, mode, system.staffOffset, system.tabOffset);
        return (
          <g key={systemIndex}>
            {system.measures.map((measure) => {
              const right = measure.x + measure.width;
              const timeX =
                measure.x + (measure.showClef ? 44 : 12) + (measure.showKey ? Math.abs(score.keyFifths) * 11 : 0);
              return (
                <g key={measure.measure.number}>
                  <text
                    className="score-measure-number"
                    data-testid={`measure-number-${measure.measure.number}`}
                    x={measure.x + 2}
                    y={measureNumberY(
                      measure,
                      top,
                      tabTop,
                      mode,
                      tuning.length,
                      measureBeatTicks(score, measure),
                      measureBeamGroup(score, measure),
                    )}
                  >
                    {measure.measure.number}
                  </text>
                  {showNotation &&
                    [0, 1, 2, 3, 4].map((line) => (
                      <line
                        key={`s${line}`}
                        className="score-staff-line"
                        x1={measure.x}
                        x2={right}
                        y1={top + line * STAFF_SPACE}
                        y2={top + line * STAFF_SPACE}
                      />
                    ))}
                  {showTab &&
                    Array.from({ length: tuning.length }, (_, line) => (
                      <line
                        key={`t${line}`}
                        className="score-tab-line"
                        x1={measure.x}
                        x2={right}
                        y1={tabTop + line * TAB_SPACE}
                        y2={tabTop + line * TAB_SPACE}
                      />
                    ))}
                  {showNotation && <line className="score-bar" x1={measure.x} x2={measure.x} y1={top} y2={top + STAFF_SPACE * 4} />}
                  {showTab && (
                    <line
                      className="score-bar"
                      x1={measure.x}
                      x2={measure.x}
                      y1={tabTop}
                      y2={tabTop + TAB_SPACE * (tuning.length - 1)}
                    />
                  )}
                  {showNotation && <line className="score-bar" x1={right} x2={right} y1={top} y2={top + STAFF_SPACE * 4} />}
                  {showTab && (
                    <line
                      className="score-bar"
                      x1={right}
                      x2={right}
                      y1={tabTop}
                      y2={tabTop + TAB_SPACE * (tuning.length - 1)}
                    />
                  )}

                  {showNotation && measure.showClef && <Clef x={measure.x + 6} staffTop={top} clef={clef} />}
                  {showNotation && measure.showKey &&
                    Array.from({ length: Math.abs(score.keyFifths) }, (_, i) => {
                      const pos = score.keyFifths > 0 ? sharpPos[i] : flatPos[i];
                      const x = measure.x + (measure.showClef ? 40 : 8) + i * 11;
                      return (
                        <AccidentalMark
                          key={`k${i}`}
                          kind={score.keyFifths > 0 ? 'sharp' : 'flat'}
                          x={x}
                          y={noteY(top, pos)}
                        />
                      );
                    })}
                  {showNotation && measure.showTime && (
                    <g className="score-time">
                      <text x={timeX} y={top + STAFF_SPACE * 1.55} textAnchor="middle">
                        {measure.measure.beats}
                      </text>
                      <text x={timeX} y={top + STAFF_SPACE * 3.35} textAnchor="middle">
                        {measure.measure.beatType}
                      </text>
                    </g>
                  )}
                  <MeasureNotes
                    measure={measure}
                    staffTop={top}
                    tabTop={tabTop}
                    stringCount={tuning.length}
                    beatTicks={measureBeatTicks(score, measure)}
                    groupOf={measureBeamGroup(score, measure)}
                    showNotation={showNotation}
                    showTab={showTab}
                  />
                </g>
              );
            })}
            <TechniqueSuite
              system={system}
              score={score}
              scoreWidth={layout.width}
              staffTop={top}
              tabTop={tabTop}
              stringCount={tuning.length}
              showNotation={showNotation}
              showTab={showTab}
            />
            {system.measures.map((measure) => {
              return (
                <g key={`rhythm-${measure.measure.number}`}>
                  {showTabRhythm && (
                    <TabRhythm
                      measure={measure}
                      tabTop={tabTop}
                      stringCount={tuning.length}
                      beatTicks={measureBeatTicks(score, measure)}
                      groupOf={measureBeamGroup(score, measure)}
                    />
                  )}
                </g>
              );
            })}
            {showTab &&
              tuning.map((note, stringIndex) => (
              <text
                key={note + stringIndex}
                className="score-tab-label"
                x={6}
                y={tabStringY(tabTop, stringIndex, tuning.length) + 3}
              >
                {note.replace(/-?\d+$/, '')}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export default ScoreView;
