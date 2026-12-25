import assert from 'node:assert/strict';
import { LANGUAGES, preferredLanguage } from '../../apps/web/dist/languages.js';
import { chooseLanguage } from './language.mjs';
import { openAccountMenu } from './shell.mjs';

// Each language's own script: a fetched dictionary really replaced the English on the screen.
const SCRIPT = {
  'zh-Hans': /\p{Script=Han}/u,
  ja: /\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Han}/u,
  ko: /\p{Script=Hangul}/u,
  hi: /\p{Script=Devanagari}/u,
  ar: /\p{Script=Arabic}/u,
};
const VIEWS = [
  'catalog',
  'upload',
  'downloads',
  'packages',
  'history',
  'metadata',
  'mirrors',
  'help',
  'settings',
];

/** On a phone the tabs scroll sideways, but the chosen one is whole on the screen. */
const tabInView = (page) =>
  page.evaluate(() => {
    const tab = document.querySelector('[data-nav][aria-current=page]');
    if (!tab?.checkVisibility()) return true;
    const [box, bar] = [tab, tab.closest('nav')].map((node) => node.getBoundingClientRect());
    return box.left >= bar.left - 1 && box.right <= bar.right + 1;
  });

/** A table that turns its rows into blocks needs no scrolling sideways at any width. */
const stacksFit = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.table-stack')].every(
      (table) => !table.checkVisibility() || table.scrollWidth <= table.clientWidth + 1,
    ),
  );

/**
 * Every language the console fetches (English and Russian are checked with every width and
 * theme by the caller): the page takes its direction, nothing is wider than the window at the
 * narrowest and the widest width, no translated control is left blank, and the documentation
 * link opens the same language.
 */
export async function exerciseLanguages(page, go) {
  for (const language of LANGUAGES.filter(({ code }) => code !== 'en' && code !== 'ru')) {
    const { code } = language;
    // Portuguese and Chinese keep the documentation folders they were published in.
    const folder = 'docs' in language ? language.docs : code;
    await chooseLanguage(page, code);
    await page.waitForFunction((lang) => document.documentElement.lang === lang, code);
    assert.equal(
      await page.evaluate(() => document.documentElement.dir),
      code === 'ar' ? 'rtl' : 'ltr',
      `${code}: direction`,
    );
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const view of VIEWS) {
        await go(view);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        if (overflow > 0)
          await page.screenshot({ path: `test-results/console-${code}-${view}-${width}.png` });
        assert.ok(overflow <= 0, `${code}/${view}/${width}: ${String(overflow)}px wider`);
        assert.equal(await tabInView(page), true, `${code}/${view}/${width}: the tab is cut`);
        assert.equal(await stacksFit(page), true, `${code}/${view}/${width}: a table scrolls`);
        const blank = await page.evaluate(() =>
          [...document.querySelectorAll('main [data-i18n]')]
            .filter((node) => node.checkVisibility() && node.textContent.trim() === '')
            .map((node) => node.getAttribute('data-i18n')),
        );
        assert.deepEqual(blank, [], `${code}/${view}: blank texts`);
        if (SCRIPT[code])
          assert.match(await page.locator('main').innerText(), SCRIPT[code], `${code}/${view}`);
      }
    }
    assert.match(
      (await page.locator('#help-docs').getAttribute('href')) ?? '',
      new RegExp(`/Arkvory/${folder}/$`),
      `${code}: documentation link`,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await go('catalog');
    await page.screenshot({ path: `test-results/console-language-${code}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await chooseLanguage(page, 'en');
}

/**
 * The menu itself: "Same as system" and then the brand's languages in its order, the flag and
 * letters of the current language, every item with a flag that loaded, keyboard (arrows, Home,
 * End, a letter, Escape, Enter), the document's language and the way back to the browser's.
 */
export async function exerciseLanguageMenu(page) {
  const button = page.locator('#language');
  const list = page.locator('#language-list');
  // Signed in, the languages are in the menu of the account, which stays open around the list.
  await openAccountMenu(page);
  const loaded = (selector) =>
    page
      .locator(selector)
      .evaluateAll((nodes) => nodes.every((node) => node.complete && node.naturalWidth > 0));
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  assert.match((await button.getAttribute('aria-label')) ?? '', /English/);
  assert.equal(await loaded('#language img.flag'), true, 'the current flag loads');
  await button.click();
  assert.equal(await list.evaluate((node) => node.matches(':popover-open')), true);
  // The menu reacts to the toggle event, a task after the popover opens (slower on Linux CI).
  await page.waitForFunction(
    () =>
      document.querySelector('#language')?.getAttribute('aria-expanded') === 'true' &&
      document.activeElement?.dataset.lang === 'en',
  );
  await page.screenshot({ path: 'test-results/console-language-menu.png' });
  assert.equal(await list.locator('[role=menuitemradio]').count(), LANGUAGES.length + 1);
  assert.deepEqual(
    await list
      .locator('[role=menuitemradio]')
      .evaluateAll((items) => items.map((item) => item.dataset.lang)),
    ['system', ...LANGUAGES.map(({ code }) => code)],
  );
  assert.equal(await loaded('#language-list img.flag'), true, 'every flag loads');
  assert.equal(await list.locator('[aria-checked=true]').getAttribute('data-lang'), 'en');
  // The names are each in their own script, whatever the page is in.
  assert.equal(await list.locator('[data-lang=ar] .lang-menu-name').getAttribute('dir'), 'rtl');
  const focused = () => page.evaluate(() => document.activeElement?.dataset.lang ?? '');
  assert.equal(await focused(), 'en', 'the open list starts at the current language');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(), 'de');
  await page.keyboard.press('End');
  assert.equal(await focused(), 'ar');
  await page.keyboard.press('Home');
  assert.equal(await focused(), 'system');
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(), 'ar', 'the list wraps');
  // A letter finds a language by its own name, its letters or its English name.
  await page.keyboard.press('d');
  assert.equal(await focused(), 'de');
  await page.keyboard.press('j');
  assert.equal(await focused(), 'ja');
  await page.keyboard.press('Escape');
  assert.equal(await list.evaluate((node) => node.matches(':popover-open')), false);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'language');
  await button.focus();
  await page.keyboard.press('ArrowDown');
  // The list opens and takes the focus a moment later; keys go to it once it has.
  await page.waitForFunction(
    () =>
      document.querySelector('#language-list').matches(':popover-open') &&
      document.activeElement?.dataset.lang === 'en',
  );
  await page.keyboard.press('d');
  assert.equal(await focused(), 'de');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.documentElement.lang === 'de');
  assert.match((await button.getAttribute('aria-label')) ?? '', /Deutsch/);
  assert.equal(await button.locator('.lang-menu-short').textContent(), 'DE');
  // "Same as system" takes the browser's language and stays the choice.
  const system = preferredLanguage(null, await page.evaluate(() => [...navigator.languages]));
  await button.click();
  await list.locator('[data-lang=system]').click();
  await page.waitForFunction((code) => document.documentElement.lang === code, system);
  assert.equal(await list.locator('[aria-checked=true]').getAttribute('data-lang'), 'system');
  await chooseLanguage(page, 'en');
}
