import assert from 'node:assert/strict';
import { chooseLanguage } from './language.mjs';

const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );

export async function exerciseCatalogUsability(page, go) {
  const credential = await page.locator('#token').inputValue();
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await go('history');
  await page.locator('#history-path').fill('retained/draft.upack');
  await page.locator('.brand').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#catalog-panel').isVisible(), true);
  assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin);
  assert.equal(await page.locator('#token').inputValue(), credential);
  assert.equal(await page.locator('#history-path').inputValue(), 'retained/draft.upack');
  assert.equal(
    await page.locator('#page-title').evaluate((n) => n === document.activeElement),
    true,
  );
  await page.locator('#history-path').evaluate((field) => (field.value = ''));

  await page.evaluate(() => {
    const picker = window.showSaveFilePicker;
    window.showSaveFilePicker = async () => {
      window.showSaveFilePicker = picker;
      throw new DOMException('User cancelled', 'AbortError');
    };
  });
  await page.locator('#artifacts button').nth(1).click();
  await settle(page);
  assert.equal(await page.locator('#global-feedback').isVisible(), false);
  assert.equal(await page.locator('#download-rows tr').count(), 0);
  assert.equal(await page.locator('#catalog-panel').isVisible(), true);

  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  const stale = '**/search?q=stale-request&label=';
  await page.route(stale, async (route) => {
    await delayed;
    await route.abort('failed');
  });
  await page.locator('#query').fill('stale-request');
  await Promise.all([
    page.waitForRequest((r) => r.url().includes('q=stale-request')),
    page.locator('#search button').first().click(),
  ]);
  await page.locator('#search-clear').click();
  // Loaded rows are progress, not news: the status text follows without raising the bar.
  await page.locator('#status[data-i18n=loaded]').waitFor({ state: 'attached' });
  const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('q=stale-request'));
  release();
  await failed;
  await settle(page);
  assert.equal(await page.locator('#status').getAttribute('data-i18n'), 'loaded');
  assert.notEqual(await page.locator('#status').getAttribute('data-tone'), 'error');
  assert.equal(await page.locator('#search button').first().isEnabled(), true);
  await page.unroute(stale);
}

export async function exerciseClearedMessages(page) {
  for (const language of ['en', 'ru']) {
    await chooseLanguage(page, language);
    for (const id of [
      'account-name',
      'person-groups',
      'group-members',
      'group-grants',
      'user-rows',
      'group-rows',
      'package-status',
      'package-page',
      'updates-status',
    ]) {
      assert.equal(await page.locator(`#${id}`).textContent(), '', `${id}/${language}`);
    }
  }
}
