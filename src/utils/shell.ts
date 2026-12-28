/** Banner sentence. The Reload control is a separate button, so the sentence does not repeat it. */
export const UPDATE_READY_TEXT = 'A new version of Guitar Tool is ready.';

/** Public source repository for Guitar Tool. */
export const GITHUB_REPO_URL = 'https://github.com/dgluchowski/guitar-tool';

export type ManualLink = string | null;

export type ManualLinkEvent =
  | { type: 'show'; href: string }
  | { type: 'close' }
  | { type: 'state-changed' };

/** The fallback URL field tracks one href. Closing it, or any later app state, restores Copy link. */
export function reduceManualLink(current: ManualLink, event: ManualLinkEvent): ManualLink {
  switch (event.type) {
    case 'show':
      return event.href;
    case 'close':
    case 'state-changed':
      return null;
    default:
      return current;
  }
}
