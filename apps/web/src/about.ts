// About (brand rules about-content, about-links, about-details): the parts without the page.

/**
 * The studio's sites name every language of the brand's set in their addresses; Brazilian
 * Portuguese and Chinese keep the addresses they were published under (`pt-br`, `zh`).
 */
const SITE_LOCALES: Readonly<Record<string, string>> = {
  ru: 'ru',
  en: 'en',
  de: 'de',
  fr: 'fr',
  es: 'es',
  'pt-BR': 'pt-br',
  'zh-Hans': 'zh',
  ja: 'ja',
  ko: 'ko',
  hi: 'hi',
  ar: 'ar',
};
const siteLocale = (language: string) => SITE_LOCALES[language] ?? 'en';

/** Arkvory's own site, arkvory.proanima.net, in the language of the console. */
export function productSiteUrl(language: string) {
  return `https://arkvory.proanima.net/${siteLocale(language)}/`;
}

/** The studio's terms, where the legal line of the seller lives (brand `name.legal`). */
export function legalUrl(language: string) {
  return `https://proanima.net/${siteLocale(language)}/terms/`;
}

/** The studio's privacy page: what the products, Arkvory among them, send and when. */
export function privacyUrl(language: string) {
  return `https://proanima.net/${siteLocale(language)}/privacy/`;
}

/** What "Copy details" puts on the clipboard for a feedback message: no account, no addresses. */
export function aboutDetails(
  version: string | undefined,
  channel: string | undefined,
  language: string,
  browser: string,
) {
  return [
    `Arkvory ${version ?? 'unknown'}${channel && channel !== 'stable' ? ` (${channel})` : ''}`,
    `Language: ${language}`,
    `Browser: ${browser}`,
  ].join('\n');
}
