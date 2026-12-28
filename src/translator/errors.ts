/** User-facing import error. The message is safe to show in the translator UI. */
export class TranslateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TranslateError';
  }
}

export function fail(message: string): never {
  throw new TranslateError(message);
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof TranslateError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
