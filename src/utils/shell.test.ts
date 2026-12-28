import { describe, expect, it } from 'vitest';
import { GITHUB_REPO_URL, reduceManualLink, UPDATE_READY_TEXT } from './shell';

describe('reduceManualLink', () => {
  it('shows a fallback URL, then clears it on close or when app state changes', () => {
    const href = 'https://example.test/#v=explore';
    expect(reduceManualLink(null, { type: 'show', href })).toBe(href);
    expect(reduceManualLink(href, { type: 'close' })).toBeNull();
    expect(reduceManualLink(href, { type: 'state-changed' })).toBeNull();
    expect(reduceManualLink(null, { type: 'state-changed' })).toBeNull();
  });
});

describe('GitHub repository URL', () => {
  it('points at the public guitar-tool repository', () => {
    expect(GITHUB_REPO_URL).toBe('https://github.com/dgluchowski/guitar-tool');
  });
});

describe('update banner copy', () => {
  it('does not repeat the Reload button label', () => {
    expect(UPDATE_READY_TEXT).toBe('A new version of Guitar Tool is ready.');
    expect(UPDATE_READY_TEXT.toLowerCase()).not.toContain('reload');
  });
});
