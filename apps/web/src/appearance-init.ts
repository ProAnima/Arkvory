import {
  applyTheme,
  themePreference,
  readPreference,
  languagePreference,
  navigationPreference,
} from './preferences.js';
import { directionOf } from './languages.js';
applyTheme(themePreference(readPreference('theme')));
// Before the first paint as well: the menu does not jump from names to icons on load.
document.documentElement.dataset['navigation'] = navigationPreference(readPreference('navigation'));
// Before the first paint: the page mirrors for Arabic before the console script arrives.
const language = languagePreference(readPreference('language'), navigator.languages);
document.documentElement.lang = language;
document.documentElement.dir = directionOf(language);
