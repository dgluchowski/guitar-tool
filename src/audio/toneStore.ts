import { GUITAR_TONE_IDS, GUITAR_TONE_LABELS, guitarToneLabel, normalizeGuitarTone } from './guitarEngine';
import type { GuitarToneId } from './types';

const STORAGE_KEY = 'guitar-tool.tone';

type Listener = (tone: GuitarToneId) => void;

let current: GuitarToneId = readStoredTone();
const listeners = new Set<Listener>();

function readStoredTone(): GuitarToneId {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored) return normalizeGuitarTone(stored);
  } catch {
    /* private mode */
  }
  return 'clean';
}

export function currentGuitarTone(): GuitarToneId {
  return current;
}

export function guitarToneOptions(): Array<{ id: GuitarToneId; label: string }> {
  return GUITAR_TONE_IDS.map((id) => ({ id, label: GUITAR_TONE_LABELS[id] }));
}

export function setGuitarTone(next: unknown): GuitarToneId {
  current = normalizeGuitarTone(next);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, current);
  } catch {
    /* private mode */
  }
  for (const listener of listeners) listener(current);
  return current;
}

export function onGuitarToneChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function guitarToneName(id: unknown = current): string {
  return guitarToneLabel(id);
}
