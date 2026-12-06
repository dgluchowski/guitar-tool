import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ViewErrorBoundary, ViewErrorFallback } from './ViewErrorBoundary';

describe('ViewErrorFallback', () => {
  it('offers Reload page and Reset view in an alert', () => {
    const html = renderToStaticMarkup(<ViewErrorFallback onReload={() => {}} onReset={() => {}} />);
    expect(html).toContain('class="alert stack-sm"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('This view failed to load');
    expect(html).toContain('Reload page');
    expect(html).toContain('Reset view');
  });
});

describe('ViewErrorBoundary', () => {
  it('renders the view, and the alert once an error is stored', () => {
    const boundary = new ViewErrorBoundary({
      view: 'practice',
      children: createElement('p', null, 'Practice'),
    });
    expect(renderToStaticMarkup(boundary.render())).toContain('Practice');

    boundary.state = { error: new Error('missing chunk'), view: 'practice', retry: 0 };
    const html = renderToStaticMarkup(boundary.render());
    expect(html).toContain('class="alert stack-sm"');
    expect(html).toContain('Reload page');
    expect(html).toContain('Reset view');
    expect(html).not.toContain('Practice');
  });

  it('stores a thrown error and clears it when the view changes', () => {
    const error = new Error('missing chunk');
    expect(ViewErrorBoundary.getDerivedStateFromError(error)).toEqual({ error });

    const failed = { error, view: 'explore' as const, retry: 2 };
    expect(ViewErrorBoundary.getDerivedStateFromProps({ view: 'explore', children: null }, failed)).toBeNull();
    expect(ViewErrorBoundary.getDerivedStateFromProps({ view: 'dictionary', children: null }, failed)).toEqual({
      error: null,
      view: 'dictionary',
    });
  });
});
