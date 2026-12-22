/**
 * The languages of the console and of the documentation (wiki/.vitepress/languages.ts reads this
 * list): the set of ProAnima Brand (`standard.languages`, dist/l10n/languages.json), in its codes
 * and in its order, which the switch shows. English and Russian are in the bundle; every other
 * dictionary is `apps/web/locales/<code>.json`, fetched when its language is chosen.
 * `tests/web-locales.test.mjs` checks that each has every English text.
 */
export interface LanguageInfo {
  /** BCP 47 code of the brand: the dictionary, `<html lang>`, the saved choice. */
  readonly code: string;
  /** The language's own name, as the brand names it in every product's menu. */
  readonly name: string;
  /** Right to left (Arabic): the page mirrors; keys, hashes and addresses stay left to right. */
  readonly dir?: 'rtl';
  /** The tag for numbers and dates where it is not `code` (Arabic: Latin digits, as sizes and ports have). */
  readonly intl?: string;
  /** Two letters beside the flag on the switch's button. */
  readonly short: string;
  /**
   * The flag shown beside the language: a picture only, apps/web/flags/<flag>.svg (flag-icons,
   * MIT). A flag is a country, not a language: English is shown with the United Kingdom's,
   * Portuguese with Brazil's (the translation is Brazilian), Arabic with Saudi Arabia's.
   */
  readonly flag: string;
  /**
   * The language's folder of the documentation where it is not `code`. Portuguese and Chinese
   * were published as /pt/ and /zh/ before the console took the brand's codes; the folders stay,
   * so links already given out keep opening.
   */
  readonly docs?: string;
}

export const LANGUAGES = [
  { code: 'ru', name: 'Русский', short: 'RU', flag: 'ru' },
  { code: 'en', name: 'English', short: 'EN', flag: 'gb' },
  { code: 'de', name: 'Deutsch', short: 'DE', flag: 'de' },
  { code: 'fr', name: 'Français', short: 'FR', flag: 'fr' },
  { code: 'es', name: 'Español', short: 'ES', flag: 'es' },
  { code: 'pt-BR', name: 'Português (Brasil)', short: 'PT', flag: 'br', docs: 'pt' },
  { code: 'zh-Hans', name: '简体中文', short: 'ZH', flag: 'cn', docs: 'zh' },
  { code: 'ja', name: '日本語', short: 'JA', flag: 'jp' },
  { code: 'ko', name: '한국어', short: 'KO', flag: 'kr' },
  { code: 'hi', name: 'हिन्दी', short: 'HI', flag: 'in' },
  { code: 'ar', name: 'العربية', short: 'AR', flag: 'sa', dir: 'rtl', intl: 'ar-u-nu-latn' },
] as const satisfies readonly LanguageInfo[];

export type Language = (typeof LANGUAGES)[number]['code'];

/** The language every other one is translated from, and the one shown when nothing matches. */
export const SOURCE: Language = 'en';

/** The saved value of `language` that follows the browser (brand setting, its default). */
export const SYSTEM = 'system';

export const CODES: readonly Language[] = LANGUAGES.map((language) => language.code);

export function isLanguage(value: string): value is Language {
  return (CODES as readonly string[]).includes(value);
}

function infoOf(code: Language): LanguageInfo {
  return LANGUAGES.find((language) => language.code === code) ?? LANGUAGES[0];
}

export function directionOf(code: Language): 'ltr' | 'rtl' {
  return infoOf(code).dir ?? 'ltr';
}

/** The locale `Intl` formats numbers, sizes and dates with. */
export function intlOf(code: Language): string {
  return infoOf(code).intl ?? code;
}

/** The folder of the documentation in this language (English is at the site's root). */
export function docsFolderOf(code: Language): string {
  return infoOf(code).docs ?? code;
}

// Tags that name a language of the set by another code (`aliases` of the brand's languages.json):
// a choice saved as `pt` or `zh` before the brand's codes keeps its language.
const ALIASES: Readonly<Record<string, Language>> = {
  pt: 'pt-BR',
  zh: 'zh-Hans',
  'zh-cn': 'zh-Hans',
};

/**
 * The language of the set a BCP 47 tag means, or null: the code itself, then an alias, then the
 * primary language (`de-AT` reads German, `pt-PT` Brazilian Portuguese, every Chinese Simplified,
 * since the set has no Traditional Chinese). `matchLanguage` of the brand's pa-lang.js.
 */
export function matchLanguage(tag: string | null | undefined): Language | null {
  if (!tag || tag === SYSTEM) return null;
  const value = tag.trim().replace(/_/g, '-').toLowerCase();
  const exact = CODES.find((code) => code.toLowerCase() === value);
  if (exact) return exact;
  const alias = ALIASES[value];
  if (alias) return alias;
  const base = value.split('-')[0] ?? '';
  return ALIASES[base] ?? CODES.find((code) => code.toLowerCase().split('-')[0] === base) ?? null;
}

/**
 * The saved choice when it is a language of the set (`system` or nothing follows the browser);
 * otherwise the first of the browser's languages the set has; otherwise English. The brand's
 * rule l10n-choice, `pickLanguage` of pa-lang.js.
 */
export function preferredLanguage(saved: string | null, browser: readonly string[]): Language {
  const chosen = matchLanguage(saved);
  if (chosen) return chosen;
  for (const tag of browser) {
    const found = matchLanguage(tag);
    if (found) return found;
  }
  return SOURCE;
}
