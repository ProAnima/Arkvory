import assert from 'node:assert/strict';
import { chooseLanguage } from './language.mjs';

/**
 * The Settings page (brand rules set-order, set-apply, set-shortcut, set-keys, about-content):
 * Ctrl+, opens it, the sections follow the brand's order and show only what this account has,
 * language and theme apply at once under the brand's keys, the reset returns them to "Same as
 * system", and About names the product, the studio and the links.
 */
export async function exerciseSettings(page) {
  await page.locator('#page-title').focus();
  await page.keyboard.press('Control+Comma');
  await page.waitForFunction(() => location.hash === '#/settings');
  assert.equal(await page.locator('#settings-panel').isVisible(), true);
  const headings = await page
    .locator('#settings-panel .settings-page > section:not([hidden]) > h2')
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.i18n));
  const brandOrder = [
    'settingsGeneral',
    'settingsAppearance',
    'settingsAccount',
    'updates',
    'privacy',
    'settingsAdvanced',
    'settingsAbout',
  ];
  assert.deepEqual(
    headings,
    brandOrder.filter((key) => headings.includes(key)),
    'brand order',
  );
  for (const [section, nav] of [
    ['#settings-account', '#modules-nav'],
    ['#settings-updates', '#updates-nav'],
    ['#settings-privacy-admin', '#privacy-nav'],
  ])
    assert.equal(
      await page.locator(section).isHidden(),
      await page.locator(nav).isHidden(),
      `${section} follows ${nav}`,
    );
  // A choice applies without a Save button and is stored under the brand's keys.
  await page.locator('#settings-language').selectOption('de');
  await page.waitForFunction(() => document.documentElement.lang === 'de');
  await page.locator('#settings-theme [data-theme-choice="dark"]').click();
  assert.equal(await page.locator('#theme').inputValue(), 'dark');
  assert.equal(
    await page.locator('#settings-theme [data-theme-choice="dark"]').getAttribute('aria-pressed'),
    'true',
  );
  // Guided tours: the brand's switch `tours` applies at once (scenarios start with it off).
  const tours = page.locator('#settings-tours');
  assert.equal(await tours.isChecked(), false);
  await tours.click();
  assert.equal(await page.evaluate(() => localStorage.getItem('tours')), 'true');
  // The browser bar takes the canvas of the theme in use, whatever the system says (sys-edge-bars).
  assert.deepEqual(
    await page.evaluate(() => {
      const canvas = getComputedStyle(document.documentElement).getPropertyValue('--color-bg');
      const bars = [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) =>
        meta.getAttribute('content'),
      );
      return { canvas: canvas.trim(), bars };
    }),
    { canvas: '#05070A', bars: ['#05070A'] },
  );
  assert.deepEqual(
    await page.evaluate(() => [
      localStorage.getItem('language'),
      localStorage.getItem('theme.mode'),
    ]),
    ['de', 'dark'],
  );
  // About: the product's name, the endorsement and the studio's copyright, no personal name.
  const about = await page.locator('#settings-panel .about').innerText();
  assert.match(about, /Arkvory/);
  assert.match(about, /by ProAnima/);
  assert.match(about, /© \d{4} ProAnima Studio/);
  assert.doesNotMatch(await page.locator('body').innerText(), /Ian Panaev/);
  assert.equal(
    await page.locator('#about-site').getAttribute('href'),
    'https://arkvory.proanima.net/de/',
  );
  assert.equal(
    await page.locator('#about-legal').getAttribute('href'),
    'https://proanima.net/de/terms/',
  );
  assert.equal(
    await page.locator('#about-privacy').getAttribute('href'),
    'https://proanima.net/de/privacy/',
  );
  await page.locator('#settings-reset').click();
  assert.equal(await page.locator('#settings-language').inputValue(), 'system');
  assert.equal(await page.locator('#theme').inputValue(), 'system');
  assert.equal(await page.evaluate(() => localStorage.getItem('theme.mode')), 'system');
  assert.equal(await tours.isChecked(), true, 'the reset turns tours back on');
  // The scenarios after this one run without tours.
  await tours.click();
  assert.equal(await page.evaluate(() => localStorage.getItem('tours')), 'false');
  await chooseLanguage(page, 'en');
  await page.locator('#theme').selectOption('light');
}
