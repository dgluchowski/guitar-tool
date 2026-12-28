import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GITHUB_REPO_URL } from '../utils/shell';
import { GitHubLink, ManualLinkField, UpdateBanner } from './ShellChrome';

describe('UpdateBanner', () => {
  it('states that an update is ready without repeating Reload in the sentence', () => {
    const html = renderToStaticMarkup(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(html).toContain('A new version of Guitar Tool is ready.');
    expect(html).not.toContain('Update available');
    expect(html.match(/Reload/g)).toEqual(['Reload']);
    expect(html).toContain('Dismiss');
  });
});

describe('GitHubLink', () => {
  it('opens the public repository in a new tab from the header', () => {
    const html = renderToStaticMarkup(<GitHubLink />);
    expect(html).toContain(`href="${GITHUB_REPO_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="Guitar Tool on GitHub"');
    expect(html).toContain('GitHub');
    expect(html).toContain('github-link');
  });

  it('links the open-source footer copy to the same repository', () => {
    const html = renderToStaticMarkup(<GitHubLink variant="footer" />);
    expect(html).toContain(`href="${GITHUB_REPO_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Open-source');
    expect(html).toContain('aria-label="Open-source Guitar Tool on GitHub"');
    expect(html).toContain('footer-link');
  });
});

describe('ManualLinkField', () => {
  it('shows the page link and a Close control', () => {
    const html = renderToStaticMarkup(
      <ManualLinkField value="https://example.test/#v=practice&amp;pt=ear" onClose={() => {}} />,
    );
    expect(html).toContain('https://example.test/#v=practice');
    expect(html).toContain('Page link');
    expect(html).toContain('Close');
    expect(html).toContain('link-fallback');
  });
});
