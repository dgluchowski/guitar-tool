import { describe, expect, it } from 'vitest';
import { isDarkPreference, persistThemeValue, themeAfterToggle } from './theme';

describe('theme preference', () => {
  it('defaults to dark mode when no saved preference exists', () => {
    expect(isDarkPreference(null)).toBe(true);
    expect(isDarkPreference('1')).toBe(true);
    expect(isDarkPreference('0')).toBe(false);
  });

  it('persists light mode as 0 after toggling away from the dark default', () => {
    const next = themeAfterToggle(true);
    expect(next.dark).toBe(false);
    expect(next.stored).toBe('0');
    expect(persistThemeValue(false)).toBe('0');
    expect(themeAfterToggle(false)).toEqual({ dark: true, stored: '1' });
  });
});
