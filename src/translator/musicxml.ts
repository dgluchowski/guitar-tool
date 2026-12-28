import { fail } from './errors';
import { durationDivisions, harmonicMidi, midiFromNoteName, pitchFromMidi, pitchFromParts, tappedHarmonicMidi, typeFromQuarters } from './pitch';
import type { HarmonicKind, NoteType, PercussiveHit, Score, ScoreMeasure, ScoreNote, Technique } from './types';
import { DEFAULT_DIVISIONS, emptyNoteTechniques } from './types';
import { child, children, parseXml, textOf, type XmlNode } from './xml';

const TYPE_NAMES = new Set<NoteType>(['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th']);

interface StaffNote extends ScoreNote {
  staff: number;
}

function asType(value: string): NoteType | null {
  return TYPE_NAMES.has(value as NoteType) ? (value as NoteType) : null;
}

function tuningFromAttributes(attributes: XmlNode | undefined): string[] | null {
  const details = child(attributes, 'staff-details');
  if (!details) return null;
  const tunings = children(details, 'staff-tuning')
    .map((node) => {
      const line = Number(node.attrs.line ?? '0');
      const step = textOf(node, 'tuning-step');
      const octave = textOf(node, 'tuning-octave');
      const alter = Number(textOf(node, 'tuning-alter') || '0');
      if (!step || !octave) return null;
      const acc = alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : '';
      return { line, name: `${step}${acc}${octave}` };
    })
    .filter((item): item is { line: number; name: string } => item != null)
    .sort((a, b) => a.line - b.line);
  if (tunings.length < 2) return null;
  return tunings.map((item) => item.name);
}

function noteMarkupText(note: XmlNode): string {
  const notations = child(note, 'notations');
  const technical = notations ? child(notations, 'technical') : undefined;
  const bits = [
    technical ? textOf(technical, 'other-technical') : '',
    ...(technical ? children(technical, 'other-technical').map((node) => node.text) : []),
    note.text,
  ];
  return bits.join(' ');
}

function isPinchMarker(note: XmlNode): boolean {
  const text = noteMarkupText(note);
  if (/p\.?\s*h\.?|pinch/i.test(text)) return true;
  const harmonic = child(child(child(note, 'notations'), 'technical'), 'harmonic');
  if (!harmonic) return false;
  return /pinch|p\.?\s*h/i.test(`${harmonic.text} ${harmonic.attrs.type ?? ''} ${harmonic.attrs.print ?? ''}`);
}

function harmonicInfoOf(note: XmlNode): { harmonic: number | null; harmonicKind: HarmonicKind | null; tapFret: number | null } {
  const technical = child(child(note, 'notations'), 'technical');
  const harmonicNode = technical ? child(technical, 'harmonic') : undefined;
  const fretText = technical ? textOf(technical, 'fret') : '';
  const fret = fretText !== '' ? Number(fretText) : NaN;
  const diamond = textOf(note, 'notehead') === 'diamond';
  const pinch = isPinchMarker(note);
  if (!harmonicNode && !diamond && !pinch) return { harmonic: null, harmonicKind: null, tapFret: null };
  const tapped = Boolean(
    harmonicNode &&
      (child(harmonicNode, 'tapped') ||
        child(harmonicNode, 'touching-pitch') ||
        /tapped|touch/i.test(harmonicNode.text)),
  );
  const artificial = Boolean(
    harmonicNode &&
      (child(harmonicNode, 'artificial') ||
        tapped ||
        /artificial|tapped|touch/i.test(harmonicNode.text)),
  );
  if (pinch && !tapped) {
    const nodeFret = Number.isFinite(fret) ? fret : null;
    return { harmonic: nodeFret, harmonicKind: 'pinch', tapFret: null };
  }
  if (artificial) {
    const tapFret = Number.isFinite(fret) ? fret : null;
    const node = tapFret != null ? tapFret + 12 : Number.isFinite(fret) ? fret : null;
    return { harmonic: node, harmonicKind: 'tapped', tapFret };
  }
  const node = Number.isFinite(fret) ? fret : null;
  return { harmonic: node, harmonicKind: node != null || harmonicNode || diamond ? 'natural' : null, tapFret: null };
}

function isDeadNote(note: XmlNode): boolean {
  const head = textOf(note, 'notehead') || child(note, 'notehead')?.text || '';
  if (head === 'x') return true;
  const play = child(note, 'play');
  if (play && (child(play, 'mute') || textOf(play, 'mute'))) return true;
  return false;
}

function isTechniqueStart(node: XmlNode): boolean {
  return (node.attrs.type ?? 'start').toLowerCase() !== 'stop';
}

function hasTechniqueStart(parent: XmlNode | undefined, tag: string): boolean {
  return Boolean(parent && children(parent, tag).some(isTechniqueStart));
}

function techniquesOf(note: XmlNode): Technique[] {
  const notations = child(note, 'notations');
  const technical = notations ? child(notations, 'technical') : undefined;
  const ornaments = notations ? child(notations, 'ornaments') : undefined;
  const found: Technique[] = [];
  if (isDeadNote(note)) found.push('x');
  if (technical) {
    if (hasTechniqueStart(technical, 'hammer-on')) found.push('h');
    if (hasTechniqueStart(technical, 'pull-off')) found.push('p');
    if (child(technical, 'tap')) found.push('t');
    if (child(technical, 'bend')) found.push('b');
  }
  if (hasTechniqueStart(notations, 'slide') || hasTechniqueStart(notations, 'glissando')) {
    found.push('/');
  }
  if (ornaments && (child(ornaments, 'wavy-line') || child(ornaments, 'vibrato') || child(ornaments, 'other-ornament'))) {
    found.push('~');
  }
  if (/\bvibrato\b/i.test(noteMarkupText(note)) && !found.includes('~')) found.push('~');
  return found;
}

function bendInfoOf(note: XmlNode): { bendSemitones: number | null; bendRelease: boolean } {
  const technical = child(child(note, 'notations'), 'technical');
  const bends = technical ? children(technical, 'bend') : [];
  if (!bends.length) return { bendSemitones: null, bendRelease: false };
  let alter = 2;
  let release = false;
  for (const bend of bends) {
    const text = textOf(bend, 'bend-alter');
    if (text !== '') alter = Math.max(0, Number(text) || 0);
    if (child(bend, 'release') || bend.attrs.type === 'release') release = true;
  }
  return { bendSemitones: alter || 2, bendRelease: release };
}

function ghostOf(note: XmlNode): boolean {
  const head = child(note, 'notehead');
  return Boolean(head && (head.attrs.parentheses === 'yes' || head.attrs.parentheses === 'true'));
}

function percussiveOf(note: XmlNode): PercussiveHit | null {
  const text = noteMarkupText(note);
  if (/\bPop\b/i.test(text)) return 'Pop';
  if (/\bTh(?:ump)?\b/i.test(text)) return 'Th';
  if (/\bslap\b/i.test(text) || /(?:^|\s)S(?:\s|$)/.test(text)) return 'S';
  const technical = child(child(note, 'notations'), 'technical');
  if (technical && child(technical, 'tap') && /\bslap\b/i.test(text)) return 'S';
  return null;
}

function palmMuteOf(note: XmlNode): boolean {
  if (/p\.?\s*m\.?|palm\s*mute/i.test(noteMarkupText(note))) return true;
  const mute = textOf(child(note, 'play'), 'mute') || child(child(note, 'play'), 'mute')?.attrs.type || '';
  return /palm/i.test(mute);
}

function letRingOf(note: XmlNode): boolean {
  return /let\s*ring/i.test(noteMarkupText(note));
}

function directionText(direction: XmlNode): string {
  const bits: string[] = [];
  for (const type of children(direction, 'direction-type')) {
    bits.push(type.text);
    for (const item of type.children) bits.push(item.text, item.attrs.type ?? '');
  }
  return bits.join(' ');
}

function parseNote(node: XmlNode, divisions: number, onset: number, chord: boolean): StaffNote {
  const rest = Boolean(child(node, 'rest'));
  const pitchNode = child(node, 'pitch');
  let pitch = null;
  if (!rest && pitchNode) {
    const step = textOf(pitchNode, 'step') || 'C';
    const alter = Number(textOf(pitchNode, 'alter') || '0');
    const octave = Number(textOf(pitchNode, 'octave') || '4');
    pitch = pitchFromParts(step, alter, octave);
  }
  const duration = Math.max(0, Number(textOf(node, 'duration') || '0'));
  const typeText = textOf(node, 'type');
  const dots = children(node, 'dot').length;
  const inferred = typeFromQuarters(duration / Math.max(1, divisions));
  const type = asType(typeText) ?? inferred.type;
  const voice = Number(textOf(node, 'voice') || '1') || 1;
  const technical = child(child(node, 'notations'), 'technical');
  const stringText = technical ? textOf(technical, 'string') : '';
  const fretText = technical ? textOf(technical, 'fret') : '';
  const xmlString = stringText ? Number(stringText) : NaN;
  const fret = fretText !== '' ? Number(fretText) : NaN;
  const ties = children(node, 'tie').map((tie) => tie.attrs.type);
  const notations = child(node, 'notations');
  const tied = notations ? children(notations, 'tied').map((tie) => tie.attrs.type) : [];
  const staff = Number(textOf(node, 'staff') || '1') || 1;
  const dead = !rest && isDeadNote(node);
  const harmonicInfo = !rest ? harmonicInfoOf(node) : { harmonic: null, harmonicKind: null, tapFret: null };
  const bend = !rest ? bendInfoOf(node) : { bendSemitones: null, bendRelease: false };
  return {
    rest: rest || (!pitch && !dead),
    pitch,
    duration: duration || durationDivisions(type, dots || inferred.dots, divisions),
    type,
    dots: dots || inferred.dots,
    voice,
    chord,
    onset,
    string: Number.isFinite(xmlString) ? xmlString : null,
    fret: Number.isFinite(fret) ? fret : null,
    techniques: techniquesOf(node),
    unplayable: false,
    tieStart: ties.includes('start') || tied.includes('start'),
    tieStop: ties.includes('stop') || tied.includes('stop'),
    dead,
    harmonic: harmonicInfo.harmonic,
    harmonicKind: harmonicInfo.harmonicKind,
    tapFret: harmonicInfo.tapFret,
    ...emptyNoteTechniques(),
    ghost: !rest && ghostOf(node),
    bendSemitones: bend.bendSemitones,
    bendRelease: bend.bendRelease,
    palmMute: !rest && palmMuteOf(node),
    letRing: !rest && letRingOf(node),
    percussive: !rest ? percussiveOf(node) : null,
    staff,
  };
}

function convertXmlStrings(measures: ScoreMeasure[], stringCount: number): void {
  for (const measure of measures) {
    for (const note of measure.notes) {
      if (note.string == null) continue;
      note.string = stringCount - note.string;
      if (note.string < 0 || note.string >= stringCount) note.string = null;
    }
  }
}

function timewiseToPartwise(root: XmlNode): XmlNode {
  if (root.tag !== 'score-timewise') return root;
  const partwise: XmlNode = { tag: 'score-partwise', attrs: root.attrs, children: [], text: '' };
  const parts = new Map<string, XmlNode>();
  for (const item of root.children) {
    if (item.tag !== 'measure') partwise.children.push(item);
  }
  for (const measure of children(root, 'measure')) {
    for (const part of children(measure, 'part')) {
      const id = part.attrs.id || 'P1';
      let holder = parts.get(id);
      if (!holder) {
        holder = { tag: 'part', attrs: { id }, children: [], text: '' };
        parts.set(id, holder);
      }
      holder.children.push({
        tag: 'measure',
        attrs: measure.attrs,
        children: part.children,
        text: '',
      });
    }
  }
  partwise.children.push(...parts.values());
  return partwise;
}

function staffClefSign(clef: XmlNode): string {
  return (textOf(clef, 'sign') || clef.attrs.sign || '').toUpperCase();
}

function detectPairedStaves(part: XmlNode): { tabStaff: number; notationStaff: number } | null {
  let staffCount = 1;
  const clefs = new Map<number, string>();
  for (const measure of children(part, 'measure')) {
    const attributes = child(measure, 'attributes');
    if (!attributes) continue;
    const stavesText = textOf(attributes, 'staves');
    if (stavesText) staffCount = Math.max(staffCount, Number(stavesText) || 1);
    for (const clef of children(attributes, 'clef')) {
      const number = Number(clef.attrs.number || '1') || 1;
      clefs.set(number, staffClefSign(clef));
      staffCount = Math.max(staffCount, number);
    }
  }
  const tabStaffs = [...clefs.entries()].filter(([, sign]) => sign === 'TAB').map(([number]) => number);
  if (!tabStaffs.length) {
    const anyTabClef = [...clefs.values()].includes('TAB');
    if (anyTabClef && staffCount >= 2) tabStaffs.push(staffCount);
  }
  if (!tabStaffs.length || staffCount < 2) return null;
  const tabStaff = tabStaffs[0];
  const notationStaff = [...clefs.keys()].find((number) => number !== tabStaff && clefs.get(number) !== 'TAB') ?? (tabStaff === 1 ? 2 : 1);
  return { tabStaff, notationStaff };
}

function stripStaff(note: StaffNote): ScoreNote {
  return {
    rest: note.rest,
    pitch: note.pitch,
    duration: note.duration,
    type: note.type,
    dots: note.dots,
    voice: note.voice,
    chord: note.chord,
    onset: note.onset,
    string: note.string,
    fret: note.fret,
    techniques: note.techniques,
    unplayable: note.unplayable,
    tieStart: note.tieStart,
    tieStop: note.tieStop,
    dead: note.dead,
    harmonic: note.harmonic,
    harmonicKind: note.harmonicKind,
    tapFret: note.tapFret,
    ghost: note.ghost,
    bendSemitones: note.bendSemitones,
    bendRelease: note.bendRelease,
    palmMute: note.palmMute,
    letRing: note.letRing,
    percussive: note.percussive,
  };
}

function mergeStaffNotes(notes: StaffNote[], tabStaff: number, notationStaff: number): ScoreNote[] {
  const notation = notes.filter((note) => note.staff === notationStaff);
  const tab = notes.filter((note) => note.staff === tabStaff);
  if (!notation.length) return tab.map(stripStaff);
  if (!tab.length) return notation.map(stripStaff);

  const unused = tab.map((note, index) => ({ note, index, used: false }));
  const merged: ScoreNote[] = [];
  for (const note of notation) {
    const candidates = unused.filter((item) => !item.used && item.note.onset === note.onset && item.note.rest === note.rest);
    const pitchMatch = candidates.find(
      (item) => item.note.pitch && note.pitch && item.note.pitch.midi === note.pitch.midi,
    );
    const chosen = pitchMatch ?? candidates[0];
    if (chosen) chosen.used = true;
    const tabNote = chosen?.note;
    merged.push({
      ...stripStaff(note),
      string: tabNote?.string ?? note.string,
      fret: tabNote?.fret ?? note.fret,
      dead: note.dead || Boolean(tabNote?.dead),
      harmonic: note.harmonic ?? tabNote?.harmonic ?? null,
      harmonicKind: note.harmonicKind ?? tabNote?.harmonicKind ?? null,
      tapFret: note.tapFret ?? tabNote?.tapFret ?? null,
      techniques: [...new Set([...(note.techniques ?? []), ...(tabNote?.techniques ?? [])])],
      tieStart: note.tieStart || Boolean(tabNote?.tieStart),
      tieStop: note.tieStop || Boolean(tabNote?.tieStop),
      pitch: note.pitch ?? tabNote?.pitch ?? null,
      ghost: note.ghost || Boolean(tabNote?.ghost),
      bendSemitones: note.bendSemitones ?? tabNote?.bendSemitones ?? null,
      bendRelease: note.bendRelease || Boolean(tabNote?.bendRelease),
      palmMute: note.palmMute || Boolean(tabNote?.palmMute),
      letRing: note.letRing || Boolean(tabNote?.letRing),
      percussive: note.percussive ?? tabNote?.percussive ?? null,
    });
  }
  return merged;
}

function resolveSlideDirections(notes: StaffNote[]): void {
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if (!note.techniques.includes('/') && !note.techniques.includes('\\')) continue;
    const next = notes.slice(i + 1).find((other) => !other.rest && other.string === note.string && other.staff === note.staff);
    if (!next) continue;
    const from = note.fret ?? note.pitch?.midi ?? 0;
    const to = next.fret ?? next.pitch?.midi ?? 0;
    note.techniques = note.techniques.filter((tech) => tech !== '/' && tech !== '\\');
    note.techniques.push(to < from ? '\\' : '/');
  }
}

function fillHarmonicPitch(note: ScoreNote, tuning: string[] | null, fifths: number): void {
  if (note.harmonic == null || note.pitch || note.string == null || !tuning) return;
  const open = midiFromNoteName(tuning[note.string] ?? '');
  if (open == null) return;
  const midi =
    note.harmonicKind === 'tapped'
      ? tappedHarmonicMidi(open, note.harmonic)
      : note.harmonicKind === 'pinch'
        ? open + (note.fret ?? note.harmonic) + 12
        : harmonicMidi(open, note.harmonic);
  note.pitch = pitchFromMidi(midi, fifths);
  note.rest = false;
}

/** Parse a MusicXML document into the translator score model. */
export function parseMusicXml(xml: string, fallbackStrings = 6): Score {
  let root: XmlNode;
  try {
    root = timewiseToPartwise(parseXml(xml));
  } catch (error) {
    fail(error instanceof Error ? `MusicXML could not be parsed: ${error.message}` : 'MusicXML could not be parsed.');
  }
  if (root.tag !== 'score-partwise') {
    fail('Expected a MusicXML score. Export MusicXML and try again.');
  }

  const title = textOf(child(root, 'work'), 'work-title') || textOf(root, 'movement-title') || 'Untitled';
  const composer =
    children(child(root, 'identification'), 'creator').find((node) => {
      const role = node.attrs.type;
      return !role || role === 'composer' || role === 'artist';
    })?.text ?? '';

  const parts = children(root, 'part');
  if (!parts.length) fail('This MusicXML file has no parts.');
  const part =
    parts.find((item) => {
      const id = item.attrs.id;
      const scorePart = children(child(root, 'part-list'), 'score-part').find((entry) => entry.attrs.id === id);
      const name = textOf(scorePart, 'part-name').toLowerCase();
      return name.includes('guitar') || name.includes('tab');
    }) ?? parts[0];

  const paired = detectPairedStaves(part);

  let divisions = DEFAULT_DIVISIONS;
  let beats = 4;
  let beatType = 4;
  let keyFifths = 0;
  let tempo = 120;
  let sourceTuning: string[] | null = null;
  const measures: ScoreMeasure[] = [];
  const warnings: string[] = [];

  for (const measureNode of children(part, 'measure')) {
    const attributes = child(measureNode, 'attributes');
    if (attributes) {
      const divText = textOf(attributes, 'divisions');
      if (divText) divisions = Math.max(1, Number(divText) || divisions);
      const time = child(attributes, 'time');
      if (time) {
        beats = Number(textOf(time, 'beats') || beats) || beats;
        beatType = Number(textOf(time, 'beat-type') || beatType) || beatType;
      }
      const fifths = textOf(child(attributes, 'key'), 'fifths');
      if (fifths) keyFifths = Number(fifths) || 0;
      const tuning = tuningFromAttributes(attributes);
      if (tuning) sourceTuning = tuning;
      for (const details of children(attributes, 'staff-details')) {
        const staffTuning = tuningFromAttributes({ ...attributes, children: [details] } as XmlNode);
        if (staffTuning) sourceTuning = staffTuning;
      }
    }
    for (const sound of children(measureNode, 'sound')) {
      if (sound.attrs.tempo) tempo = Number(sound.attrs.tempo) || tempo;
    }
    for (const direction of children(measureNode, 'direction')) {
      const sound = child(direction, 'sound');
      if (sound?.attrs.tempo) tempo = Number(sound.attrs.tempo) || tempo;
      const perMinute = textOf(child(child(direction, 'direction-type'), 'metronome'), 'per-minute');
      if (perMinute) tempo = Number(perMinute) || tempo;
    }

    const staffNotes: StaffNote[] = [];
    let cursor = 0;
    let lastOnset = 0;
    let palmMuteSpan = false;
    let letRingSpan = false;
    let vibratoSpan = false;
    for (const item of measureNode.children) {
      if (item.tag === 'direction') {
        const text = directionText(item);
        if (/p\.?\s*m\.?|palm\s*mute/i.test(text)) {
          palmMuteSpan = !/stop/i.test(text);
        }
        if (/let\s*ring/i.test(text)) {
          letRingSpan = !/stop/i.test(text);
        }
        if (/vibrato|wavy/i.test(text)) {
          vibratoSpan = !/stop/i.test(text);
        }
        continue;
      }
      if (item.tag === 'backup') {
        cursor = Math.max(0, cursor - (Number(textOf(item, 'duration') || '0') || 0));
        continue;
      }
      if (item.tag === 'forward') {
        cursor += Number(textOf(item, 'duration') || '0') || 0;
        continue;
      }
      if (item.tag !== 'note') continue;
      if (child(item, 'grace')) continue;
      const chord = Boolean(child(item, 'chord'));
      const onset = chord ? lastOnset : cursor;
      const note = parseNote(item, divisions, onset, chord);
      if (!note.rest) {
        if (palmMuteSpan) note.palmMute = true;
        if (letRingSpan) note.letRing = true;
        if (vibratoSpan && !note.techniques.includes('~')) note.techniques = [...note.techniques, '~'];
      }
      staffNotes.push(note);
      if (!chord) {
        lastOnset = onset;
        cursor += note.duration;
      }
    }
    resolveSlideDirections(staffNotes);
    const merged = paired ? mergeStaffNotes(staffNotes, paired.tabStaff, paired.notationStaff) : staffNotes.map(stripStaff);
    measures.push({
      number: Number(measureNode.attrs.number || measures.length + 1) || measures.length + 1,
      notes: merged,
      beats,
      beatType,
    });
  }

  if (!measures.length) fail('This MusicXML file has no measures.');
  const stringCount = sourceTuning?.length ?? fallbackStrings;
  convertXmlStrings(measures, stringCount);
  for (const measure of measures) {
    for (const note of measure.notes) fillHarmonicPitch(note, sourceTuning, keyFifths);
  }

  const pitched = measures.some((measure) => measure.notes.some((note) => note.pitch || note.dead));
  if (!pitched) fail('This MusicXML file has no pitched notes.');

  return {
    title,
    composer,
    divisions,
    keyFifths,
    beats,
    beatType,
    tempo,
    measures,
    sourceTuning,
    warnings,
  };
}
