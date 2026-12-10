import { preferredLanguage, type Language } from './languages.js';
export type Theme = 'light' | 'dark' | 'system';
export function themePreference(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}
export function languagePreference(
  value: string | null,
  browserLanguages: string | readonly string[],
): Language {
  return preferredLanguage(
    value,
    typeof browserLanguages === 'string' ? [browserLanguages] : browserLanguages,
  );
}
/**
 * Where a preference lives in this browser: the key of ProAnima Brand's `standard.settings`
 * (rule set-keys), the same in every product and store. Console versions before the brand keys
 * wrote `arkvory.ui.<name>`; that value is read once more and moved.
 */
export const PREFERENCE_KEYS = { theme: 'theme.mode', language: 'language' } as const;
type PreferenceName = keyof typeof PREFERENCE_KEYS;
const LEGACY_PREFIX = 'arkvory.ui.';

export function readPreference(name: PreferenceName): string | null {
  try {
    const value = localStorage.getItem(PREFERENCE_KEYS[name]);
    if (value !== null) return value;
    const legacy = localStorage.getItem(`${LEGACY_PREFIX}${name}`);
    if (legacy !== null) savePreference(name, legacy);
    return legacy;
  } catch {
    return null;
  }
}
export function savePreference(name: PreferenceName, value: string) {
  try {
    localStorage.setItem(PREFERENCE_KEYS[name], value);
    localStorage.removeItem(`${LEGACY_PREFIX}${name}`);
  } catch {
    /* Preferences are optional in restricted browsers. */
  }
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset['theme'] =
    theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
}
