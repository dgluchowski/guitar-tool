/** localStorage key for the Light/Dark toggle. `'0'` is light; anything else, including a missing value, is dark. */
export const THEME_STORAGE_KEY = 'gt-dark';

/** Dark is the default when the visitor has not saved a preference. */
export function isDarkPreference(saved: string | null): boolean {
  return saved !== '0';
}

/** Persist light as `'0'` and dark as `'1'`. */
export function persistThemeValue(dark: boolean): '0' | '1' {
  return dark ? '1' : '0';
}

/** Next theme after a Light/Dark toggle, including the value written to storage. */
export function themeAfterToggle(currentlyDark: boolean): { dark: boolean; stored: '0' | '1' } {
  const dark = !currentlyDark;
  return { dark, stored: persistThemeValue(dark) };
}
