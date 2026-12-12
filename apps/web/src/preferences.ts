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
/**
 * Where a preference lives in this browser. Shared settings take the key of ProAnima Brand's
 * `standard.settings` (rule set-keys), the same in every product and store; the console's own
 * choices are prefixed with the product id. Console versions before the brand keys wrote
 * `arkvory.ui.<name>`; that value is read once more and moved.
 */
export const PREFERENCE_KEYS = {
  theme: 'theme.mode',
  language: 'language',
  navigation: 'arkvory.navigation',
  tours: 'tours',
  toursSeen: 'arkvory.tours.seen',
} as const;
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
  syncThemeColor();
}
/**
 * The browser and system bars take the canvas of the theme in use (ProAnima Brand sys-edge-bars).
 * The colour comes from the tokens, so the page carries no colour of its own: before the
 * stylesheet arrives the property is empty and the console calls this again once it starts.
 */
export function syncThemeColor() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();
  if (color === '') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta === null) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = color;
}
