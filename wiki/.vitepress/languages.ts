/**
 * The documentation is in the console's languages: one list, kept with the console
 * (apps/web/src/languages.ts). Adding a language is a folder of pages here, a site text file
 * (`text/<folder>.json`) and a console dictionary; the tests check that each has everything
 * English has.
 *
 * Here `code` is the language's folder of the site, which is also how the site's texts and the
 * API reference are named. It is the console's code except for Portuguese and Chinese, published
 * as /pt/ and /zh/ before the console took the brand's codes (pt-BR, zh-Hans): the folders stay,
 * so links already given out keep opening. `lang` is the BCP 47 code of the brand.
 */
import { LANGUAGES as CONSOLE, SOURCE } from '../../apps/web/src/languages.ts';

export interface Language {
  /** The folder of the site (English is its root). */
  readonly code: string;
  /** The brand's code: `<html lang>` and the console's dictionary. */
  readonly lang: string;
  readonly name: string;
  readonly dir?: 'rtl';
}

export const LANGUAGES: readonly Language[] = CONSOLE.map((language) => ({
  code: 'docs' in language ? language.docs : language.code,
  lang: language.code,
  name: language.name,
  ...('dir' in language ? { dir: language.dir } : {}),
}));

export const CODES: readonly string[] = LANGUAGES.map((language) => language.code);

export { SOURCE };
