import { chromium } from 'playwright';

/**
 * The browser of the scenarios. Guided tours open by themselves after sign-in and stand over the
 * parts a scenario clicks, and the statistics question waits for them: every context starts with
 * tours off unless a page sets the brand's `tours` key itself (tests/browser/tours.mjs).
 */
export async function launchBrowser(options = {}) {
  const browser = await chromium.launch({
    headless: true,
    ...options,
    ...(process.env.ARKVORY_BROWSER_CHANNEL
      ? { channel: process.env.ARKVORY_BROWSER_CHANNEL }
      : {}),
  });
  // Browser.newPage makes its context through newContext, so both get the script.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    await context.addInitScript(() => {
      try {
        if (localStorage.getItem('tours') === null) localStorage.setItem('tours', 'false');
      } catch {
        // about:blank and other opaque origins have no storage: nothing to turn off there.
      }
    });
    return context;
  };
  return browser;
}
