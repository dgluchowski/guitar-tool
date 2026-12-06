import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ManualLinkField, UpdateBanner } from './ShellChrome';

describe('UpdateBanner', () => {
  it('states that an update is ready without repeating Reload in the sentence', () => {
    const html = renderToStaticMarkup(<UpdateBanner onReload={() => {}} onDismiss={() => {}} />);
    expect(html).toContain('A new version of Guitar Tool is ready.');
    expect(html).not.toContain('Update available');
    expect(html.match(/Reload/g)).toEqual(['Reload']);
    expect(html).toContain('Dismiss');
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
