import type { Score, ScoreNote } from './types';

function techniqueSuffix(note: ScoreNote): string {
  if (note.dead) return '';
  let suffix = '';
  for (const tech of note.techniques) {
    if (tech === 'x') continue;
    if (tech === 'b') {
      suffix += 'b';
      if (note.fret != null && note.bendSemitones != null) suffix += String(note.fret + note.bendSemitones);
      if (note.bendRelease) {
        suffix += 'r';
        if (note.fret != null) suffix += String(note.fret);
      }
      continue;
    }
    suffix += tech;
  }
  return suffix;
}

function cellText(note: ScoreNote): string {
  if (note.dead) return 'x';
  if (note.harmonic != null && note.harmonicKind === 'tapped') {
    return note.tapFret != null ? `${note.tapFret}<${note.harmonic}>` : `<${note.harmonic}>`;
  }
  if (note.harmonicKind === 'pinch') return `${note.fret ?? note.harmonic ?? 'x'}${techniqueSuffix(note)}`;
  if (note.harmonic != null) return `<${note.harmonic}>`;
  if (note.unplayable && note.fret == null) return 'x';
  const fret = note.ghost ? `(${note.fret ?? 'x'})` : `${note.fret ?? 'x'}`;
  return `${fret}${techniqueSuffix(note)}`;
}

function blankRow(width: number): string[] {
  return Array.from({ length: width }, () => ' ');
}

function writeMark(row: string[], col: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    const at = col + i;
    if (at >= 0 && at < row.length) row[at] = text[i];
  }
}

/** Render a fingered score as wrapped ASCII guitar tab. */
export function exportAsciiTab(score: Score, tuning: string[]): string {
  const labels = [...tuning].reverse().map((note) => note.replace(/-?\d+$/, '').padEnd(2, ' '));
  const lines: string[] = [];
  if (score.title) lines.push(`Title: ${score.title}`);
  if (score.composer) lines.push(`Artist: ${score.composer}`);
  lines.push(`Tuning: ${tuning.map((note) => note.replace(/-?\d+$/, '')).join(' ')}`);
  lines.push(`Tempo: ${Math.round(score.tempo)}`);
  lines.push('');

  const measuresPerLine = 2;
  for (let start = 0; start < score.measures.length; start += measuresPerLine) {
    const slice = score.measures.slice(start, start + measuresPerLine);
    const rows = labels.map((label) => `${label}|`);
    const marks: { col: number; palm: boolean; ring: boolean; pinch: boolean; tapped: boolean; hit: string | null }[] = [];
    for (const measure of slice) {
      const events: { onset: number; cells: string[]; notes: ScoreNote[] }[] = [];
      for (const note of measure.notes) {
        if (note.rest) continue;
        let event = events.find((item) => item.onset === note.onset);
        if (!event) {
          event = { onset: note.onset, cells: Array.from({ length: tuning.length }, () => ''), notes: [] };
          events.push(event);
        }
        if (note.string == null) continue;
        event.cells[note.string] = cellText(note);
        event.notes.push(note);
      }
      if (!events.length) {
        for (let s = 0; s < tuning.length; s++) rows[tuning.length - 1 - s] += '----';
      }
      for (const event of events) {
        const col = rows[0].length;
        const width = Math.max(2, ...event.cells.map((cell) => cell.length || 1));
        for (let s = 0; s < tuning.length; s++) {
          const cell = event.cells[s] || '-';
          rows[tuning.length - 1 - s] += cell.padEnd(width, '-') + '-';
        }
        marks.push({
          col,
          palm: event.notes.some((note) => note.palmMute),
          ring: event.notes.some((note) => note.letRing),
          pinch: event.notes.some((note) => note.harmonicKind === 'pinch'),
          tapped: event.notes.some((note) => note.harmonicKind === 'tapped'),
          hit: event.notes.find((note) => note.percussive)?.percussive ?? null,
        });
      }
      for (let r = 0; r < rows.length; r++) rows[r] += '|';
    }

    const width = Math.max(24, ...rows.map((row) => row.length), 0);
    const tapped = marks.some((mark) => mark.tapped);
    const pinch = marks.some((mark) => mark.pinch);
    const palm = marks.some((mark) => mark.palm);
    const ring = marks.some((mark) => mark.ring);
    const hits = marks.some((mark) => mark.hit);
    if (tapped || pinch || palm || ring || hits) {
      if (tapped) {
        const row = blankRow(width);
        for (const mark of marks) if (mark.tapped) writeMark(row, mark.col, 'T.H.');
        lines.push(row.join('').trimEnd());
      }
      if (pinch) {
        const row = blankRow(width);
        for (const mark of marks) if (mark.pinch) writeMark(row, mark.col, 'P.H.');
        lines.push(row.join('').trimEnd());
      }
      if (palm) {
        const row = blankRow(width);
        const cols = marks.filter((mark) => mark.palm).map((mark) => mark.col);
        writeMark(row, cols[0], 'P.M.');
        for (let col = cols[0] + 4; col <= cols[cols.length - 1] + 1 && col < width; col++) row[col] = '-';
        lines.push(row.join('').trimEnd());
      }
      if (ring) {
        const row = blankRow(width);
        const cols = marks.filter((mark) => mark.ring).map((mark) => mark.col);
        writeMark(row, cols[0], 'let ring');
        for (let col = cols[0] + 8; col <= cols[cols.length - 1] + 1 && col < width; col++) row[col] = '-';
        lines.push(row.join('').trimEnd());
      }
      if (hits) {
        const row = blankRow(width);
        for (const mark of marks) if (mark.hit) writeMark(row, mark.col, mark.hit);
        lines.push(row.join('').trimEnd());
      }
    }
    lines.push(...rows, '');
  }
  return lines.join('\n').trimEnd() + '\n';
}
