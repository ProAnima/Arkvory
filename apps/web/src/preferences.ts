import { preferredLanguage, type Language } from './languages.js';
export type Theme = 'light' | 'dark' | 'system';
export type Navigation = 'expanded' | 'compact';
export function themePreference(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}
/** The full menu with names unless the person chose the rail of icons. */
export function navigationPreference(value: string | null): Navigation {
  return value === 'compact' ? 'compact' : 'expanded';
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
type Preference = 'theme' | 'language' | 'navigation';
export function readPreference(key: Preference): string | null {
  try {
    return localStorage.getItem(`arkvory.ui.${key}`);
  } catch {
    return null;
  }
}
export function savePreference(key: Preference, value: string) {
  try {
    localStorage.setItem(`arkvory.ui.${key}`, value);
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
