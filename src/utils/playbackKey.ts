/** Identity of a Progressions playback. Tempo is intentionally absent so a drag does not restart it. */
export function progressionPlaybackKey(input: {
  keyTonic: string;
  keyMode: string;
  neck: string;
  tuning: readonly string[];
  progression: readonly string[];
  feel?: string;
}): string {
  return `${input.keyTonic}|${input.keyMode}|${input.neck}|${input.tuning.join(',')}|${input.progression.join('\u0001')}|${input.feel ?? ''}`;
}

/** Identity of a lesson player. Tempo and loop are read live and are not part of the key. */
export function playerPlaybackKey(input: {
  keyTonic: string;
  keyMode: string;
  numerals: readonly string[];
  tuning: readonly string[] | undefined;
  numFrets: number;
}): string {
  return `${input.keyTonic}|${input.keyMode}|${input.numerals.join('\u0001')}|${input.tuning?.join(',') ?? ''}|${input.numFrets}`;
}
