import { parseAsciiTab, looksLikeAsciiTab } from './asciiTab';
import { errorMessage, fail, TranslateError } from './errors';
import { fingerScore, type FingerOptions } from './fingering';
import { parseMidi } from './midi';
import { parseMusicXml } from './musicxml';
import type { Score, TranslateResult } from './types';
import { unpackMxl } from './zip';

export interface ImportOptions extends FingerOptions {
  tuning: string[];
  midiTrack?: number;
  fileName?: string;
  /** When true (default), ASCII/MusicXML source tuning wins over the UI tuning. */
  preferSourceTuning?: boolean;
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function isMidi(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64;
}

function looksLikeXml(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith('<') || trimmed.startsWith('<?xml');
}

function looksLikeBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 800));
  let weird = 0;
  for (const b of sample) {
    if (b === 0) return true;
    if (b < 9 || (b > 13 && b < 32)) weird += 1;
  }
  return weird > sample.length * 0.1;
}

async function parseBytes(bytes: Uint8Array, options: ImportOptions): Promise<Score> {
  const name = (options.fileName ?? '').toLowerCase();
  if (isMidi(bytes) || name.endsWith('.mid') || name.endsWith('.midi')) {
    if (!isMidi(bytes)) fail('This file is not a Standard MIDI file.');
    return parseMidi(bytes, { trackIndex: options.midiTrack });
  }
  if (isZip(bytes) || name.endsWith('.mxl')) {
    if (!isZip(bytes)) fail('Compressed MusicXML archive is unreadable.');
    const xml = await unpackMxl(bytes);
    return parseMusicXml(xml, options.tuning.length);
  }
  if (looksLikeBinary(bytes) && !name.endsWith('.txt') && !name.endsWith('.xml') && !name.endsWith('.musicxml')) {
    fail('This file is not MusicXML, MIDI, or ASCII tab.');
  }
  const text = decodeText(bytes);
  if (looksLikeXml(text) || name.endsWith('.xml') || name.endsWith('.musicxml')) {
    return parseMusicXml(text, options.tuning.length);
  }
  if (looksLikeAsciiTab(text) || name.endsWith('.txt') || name.endsWith('.tab')) {
    return parseAsciiTab(text, options.tuning);
  }
  fail('Drop a MusicXML, MIDI, or ASCII tab file, or paste ASCII tab.');
}

/** Import a file or pasted text and finger it for the current tuning. */
export async function importScore(input: Uint8Array | string, options: ImportOptions): Promise<Score> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (!bytes.length) fail('That file is empty.');
  const parsed = await parseBytes(bytes, options);
  const preferSource = options.preferSourceTuning !== false;
  const tuning = preferSource && parsed.sourceTuning?.length ? parsed.sourceTuning : options.tuning;
  const keepExisting = parsed.measures.some((measure) =>
    measure.notes.some((note) => note.string != null && (note.fret != null || note.dead)),
  );
  return fingerScore(parsed, tuning, { ...options, keepExisting });
}

export async function tryImportScore(input: Uint8Array | string, options: ImportOptions): Promise<TranslateResult> {
  try {
    const score = await importScore(input, options);
    return { ok: true, score };
  } catch (error) {
    const message =
      error instanceof TranslateError
        ? error.message
        : errorMessage(error, 'That file could not be read.');
    return { ok: false, error: message };
  }
}

export function refingerScore(score: Score, options: ImportOptions): Score {
  return fingerScore(
    {
      ...score,
      measures: score.measures.map((measure) => ({
        ...measure,
        notes: measure.notes.map((note) => ({ ...note })),
      })),
    },
    options.tuning,
    { ...options, keepExisting: false },
  );
}
