export function playButtonLabel(hasPlayed: boolean): string {
  return hasPlayed ? '↻ Replay' : '▶ Play';
}

export type EarQuizAction = 'play' | 'next';

/** R or Space replays the question. Enter advances only after an answer. */
export function earQuizShortcut(key: string, answered: boolean): EarQuizAction | null {
  if (key === 'r' || key === 'R' || key === ' ' || key === 'Spacebar') return 'play';
  if (key === 'Enter' && answered) return 'next';
  return null;
}
