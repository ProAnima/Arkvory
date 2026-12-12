// About (brand rules about-content, about-links, about-details): the parts without the page.

/** The studio's page of the product, in the languages the site has (brand `cross_promo.link`). */
const SITE_LANGUAGES: Readonly<Record<string, string>> = {
  en: 'en',
  ru: 'ru',
  es: 'es',
  'zh-Hans': 'zh',
};
export function productSiteUrl(language: string) {
  return `https://proanima.net/${SITE_LANGUAGES[language] ?? 'en'}/products/arkvory/`;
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
