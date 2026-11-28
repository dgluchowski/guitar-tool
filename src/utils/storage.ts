/** Read a localStorage value, or null when storage is blocked (private mode). */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Best-streak style counter. A missing key, a blocked store, or a junk value
 * all read as 0 so a quiz can still start.
 */
export function readStoredNumber(key: string): number {
  const n = Number(readStorage(key) || 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Persist a value. Storage failures are ignored so private browsing never throws. */
export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing can throw; the in-memory value still applies this session.
  }
}
