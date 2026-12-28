import type { Score, ScoreNote } from './types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function directionXml(words: string): string {
  return [
    '      <direction placement="above">',
    '        <direction-type>',
    `          <words>${escapeXml(words)}</words>`,
    '        </direction-type>',
    '      </direction>',
  ].join('\n');
}

function noteXml(note: ScoreNote, stringCount: number): string {
  const parts = ['      <note>'];
  if (note.chord) parts.push('        <chord/>');
  if (note.rest || !note.pitch) {
    parts.push('        <rest/>');
  } else {
    parts.push('        <pitch>');
    parts.push(`          <step>${note.pitch.step}</step>`);
    if (note.pitch.alter) parts.push(`          <alter>${note.pitch.alter}</alter>`);
    parts.push(`          <octave>${note.pitch.octave}</octave>`);
    parts.push('        </pitch>');
  }
  parts.push(`        <duration>${note.duration}</duration>`);
  parts.push(`        <voice>${note.voice}</voice>`);
  parts.push(`        <type>${note.type}</type>`);
  for (let i = 0; i < note.dots; i++) parts.push('        <dot/>');
  if (note.dead) parts.push('        <notehead>x</notehead>');
  else if (note.harmonic != null || note.harmonicKind === 'pinch') parts.push('        <notehead>diamond</notehead>');
  else if (note.ghost) parts.push('        <notehead parentheses="yes">normal</notehead>');
  if (note.palmMute) {
    parts.push('        <play>');
    parts.push('          <mute>palm</mute>');
    parts.push('        </play>');
  }
  const notations: string[] = [];
  if (!note.rest && note.string != null && (note.fret != null || note.dead)) {
    const xmlString = stringCount - note.string;
    notations.push('          <technical>');
    notations.push(`            <string>${xmlString}</string>`);
    if (note.fret != null) notations.push(`            <fret>${note.fret}</fret>`);
    if (note.harmonic != null || note.harmonicKind === 'pinch') {
      notations.push(
        note.harmonicKind === 'tapped'
          ? '            <harmonic><artificial/><tapped/><touching-pitch/><sounding-pitch/></harmonic>'
          : note.harmonicKind === 'pinch'
            ? '            <harmonic><artificial/></harmonic>'
            : '            <harmonic><natural/></harmonic>',
      );
    }
    if (note.techniques.includes('t')) notations.push('            <tap/>');
    if (note.techniques.includes('h')) notations.push('            <hammer-on type="start">H</hammer-on>');
    if (note.techniques.includes('p')) notations.push('            <pull-off type="start">P</pull-off>');
    if (note.techniques.includes('b') || note.bendSemitones != null) {
      notations.push('            <bend>');
      notations.push(`              <bend-alter>${note.bendSemitones ?? 2}</bend-alter>`);
      if (note.bendRelease) notations.push('              <release/>');
      notations.push('            </bend>');
    }
    if (note.harmonicKind === 'pinch') notations.push('            <other-technical>P.H.</other-technical>');
    if (note.palmMute) notations.push('            <other-technical>P.M.</other-technical>');
    if (note.letRing) notations.push('            <other-technical>let ring</other-technical>');
    if (note.percussive) notations.push(`            <other-technical>${note.percussive}</other-technical>`);
    notations.push('          </technical>');
  }
  if (note.techniques.includes('/') || note.techniques.includes('\\')) {
    notations.push('          <slide type="start" number="1"/>');
  }
  if (note.techniques.includes('~')) {
    notations.push('          <ornaments>');
    notations.push('            <wavy-line type="start"/>');
    notations.push('          </ornaments>');
  }
  if (notations.length) {
    parts.push('        <notations>');
    parts.push(...notations);
    parts.push('        </notations>');
  }
  parts.push('      </note>');
  return parts.join('\n');
}

/** Export a fingered score as MusicXML with pitch plus string/fret. */
export function exportMusicXml(score: Score, tuning: string[], clef: 'treble' | 'bass' = 'treble'): string {
  const fifths = score.keyFifths;
  const clefXml =
    clef === 'bass'
      ? '<clef><sign>F</sign><line>4</line><clef-octave-change>-1</clef-octave-change></clef>'
      : '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>';
  const partName = clef === 'bass' ? 'Bass' : 'Guitar';
  const measures = score.measures
    .map((measure, index) => {
      const prev = score.measures[index - 1];
      const timeChanged = !prev || prev.beats !== measure.beats || prev.beatType !== measure.beatType;
      const attrs =
        index === 0
          ? `      <attributes>
        <divisions>${score.divisions}</divisions>
        <key><fifths>${fifths}</fifths></key>
        <time><beats>${measure.beats}</beats><beat-type>${measure.beatType}</beat-type></time>
        ${clefXml}
        <staff-details>
          <staff-lines>${tuning.length}</staff-lines>
${tuning
  .map(
    (note, line) => `          <staff-tuning line="${line + 1}">
            <tuning-step>${note.replace(/-?\d+$/, '').replace(/[#b]+$/, '')}</tuning-step>
            <tuning-octave>${note.match(/-?\d+$/)?.[0] ?? '3'}</tuning-octave>
          </staff-tuning>`,
  )
  .join('\n')}
        </staff-details>
      </attributes>
      <sound tempo="${Math.round(score.tempo)}"/>`
          : timeChanged
            ? `      <attributes>
        <time><beats>${measure.beats}</beats><beat-type>${measure.beatType}</beat-type></time>
      </attributes>`
            : '';
      const body: string[] = [];
      let cursor = 0;
      const voices = new Map<number, ScoreNote[]>();
      for (const note of measure.notes) {
        const list = voices.get(note.voice) ?? [];
        list.push(note);
        voices.set(note.voice, list);
      }
      const voiceIds = [...voices.keys()].sort((a, b) => a - b);
      voiceIds.forEach((voice, voiceIndex) => {
        const notes = voices.get(voice) ?? [];
        if (voiceIndex > 0 && cursor > 0) {
          body.push('      <backup>');
          body.push(`        <duration>${cursor}</duration>`);
          body.push('      </backup>');
          cursor = 0;
        }
        for (const note of notes) {
          if (!note.chord && note.palmMute) body.push(directionXml('P.M.'));
          if (!note.chord && note.letRing) body.push(directionXml('let ring'));
          body.push(noteXml(note, tuning.length));
          if (!note.chord) cursor = Math.max(cursor, note.onset + note.duration);
        }
      });
      return `    <measure number="${measure.number}">
${attrs ? `${attrs}\n` : ''}${body.join('\n')}
    </measure>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${escapeXml(score.title || 'Untitled')}</work-title></work>
  <identification>
    <creator type="composer">${escapeXml(score.composer)}</creator>
  </identification>
  <part-list>
    <score-part id="P1"><part-name>${partName}</part-name></score-part>
  </part-list>
  <part id="P1">
${measures}
  </part>
</score-partwise>
`;
}
