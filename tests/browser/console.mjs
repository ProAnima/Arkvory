import { launchBrowser } from './launch.mjs';
import { exerciseSignIn, exerciseSignInPage, fillKey, jargon } from './session.mjs';
import { exerciseStoragePolicy } from './storage-policy.mjs';
import { exerciseGuides } from './guides.mjs';
import { exerciseAppearance } from './appearance.mjs';
import { exerciseCatalogUsability, exerciseClearedMessages } from './usability.mjs';
// Browser gate against real API/database. Only the OS save picker is substituted.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setup, create, base } from '../integration/fixture.mjs';
import { exerciseBuildDetails } from './build-details.mjs';
import { exerciseDeletion } from './deletion.mjs';
import { exercisePromotion } from './promotion.mjs';
import { exerciseErrorFeedback } from './errors.mjs';
import { exerciseDesktopDensity } from './density.mjs';
import { exerciseBackups } from './backups.mjs';
import { exerciseMirror } from './mirror.mjs';
import { exerciseFleet } from './fleet.mjs';
import { exerciseCluster } from './cluster.mjs';
import { exerciseModules } from './modules.mjs';
import { exerciseCapacity } from './capacity.mjs';
import { exerciseLanguageMenu, exerciseLanguages } from './languages.mjs';
import { exerciseSettings } from './settings.mjs';
import { exerciseTours } from './tours.mjs';
import { exerciseReadOnly, exerciseUpload } from './upload.mjs';
import { exerciseHandover } from './handover.mjs';
import { chooseLanguage } from './language.mjs';
import {
  exerciseAdminConfirmations,
  exerciseAdministrationLoading,
  exerciseNewPerson,
} from './access.mjs';
import { chooseTheme, openPage, signOut } from './shell.mjs';
const browser = await launchBrowser();
const cleanup = [];
try {
  const f = await setup({
    after(fn) {
      cleanup.push(fn);
    },
  });
  const bytes = Buffer.from('Arkvory UI acceptance');
  const id = (await create(f, bytes)).json().id;
  assert.equal(
    (
      await f.app.inject({
        method: 'PUT',
        url: `${base}/uploads/${id}/content`,
        headers: { ...f.headers, 'content-type': 'application/octet-stream' },
        payload: bytes,
      })
    ).statusCode,
    200,
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => {
    window.showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('ui-download', { create: true });
  });
  const go = async (view) => {
    await openPage(page, view);
    assert.equal(await page.locator(`#${view}-panel`).isVisible(), true);
    assert.equal(
      await page.locator('#page-title').evaluate((n) => n === document.activeElement),
      true,
    );
  };
  const origin = await f.listen();
  await page.goto(`${origin}/console/`);
  await chooseLanguage(page, 'en');
  await exerciseSignInPage(page);
  assert.equal(await page.locator('#login-name').isVisible(), true);
  assert.equal(await page.locator('#token').isVisible(), false);
  assert.equal(await page.locator('#account-open').isVisible(), false);
  await fillKey(page, f.headers.authorization.slice(7));
  await page.locator('#connect-submit').click();
  await page.locator('#artifacts tr').waitFor();
  assert.equal(await page.locator('#connection-card').isVisible(), false);
  // The workspace is behind the sign-in page: its appearance is exercised once connected.
  await exerciseAppearance(page);
  await page.locator('#artifacts tr').waitFor();
  await page.locator('#query').fill('not-present');
  await page.locator('#search button').first().click();
  await page.locator('#catalog-empty').waitFor();
  assert.equal(await page.locator('#empty-title').getAttribute('data-i18n'), 'noResultsTitle');
  await page.locator('#search-clear').click();
  await page.locator('#artifacts tr').waitFor();
  await exerciseCatalogUsability(page, go);
  // Direct download does not require opening the metadata editor.
  await page.locator('#artifacts button').nth(1).click();
  await page.getByRole('cell', { name: 'Verified and saved', exact: true }).waitFor();
  await page.locator('#downloads-clear-finished').click();
  await page.locator('#download-empty').waitFor();
  // An empty queue has no buttons of a queue; its settings hold it before anything is in it.
  assert.equal(await page.locator('#downloads-pause').isVisible(), false);
  assert.equal(await page.locator('#downloads-cancel').isDisabled(), true);
  assert.equal(await page.locator('#download-policy').isVisible(), false);
  await page.locator('.queue-settings summary').click();
  await page.locator('#downloads-hold').press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'downloads-resume');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'downloads-back');
  assert.equal(await page.locator('#download-held').isVisible(), false);
  await page.locator('#download-concurrency').fill('3');
  await page.locator('#download-policy button[type=submit]').click();
  await page.locator('#download-status[data-tone=success]').waitFor();
  await page.locator('.queue-settings summary').click();
  await go('catalog');
  await page.locator('#artifacts button').first().click();
  await page.locator('#selected-name').waitFor();
  assert.equal(await page.locator('#selected-name').textContent(), 'artifact.upack');
  // The attachments are the last to come; whether deletion is offered is decided with them.
  await page.locator('#build-attachments').waitFor();
  assert.equal(await page.locator('#artifact-deletion').isVisible(), false);
  await page.locator('#metadata-advanced summary').click();
  await page.locator('#metadata').fill('{invalid');
  await page.locator('#annotation-save').click();
  await page.locator('#status[data-tone=error]').waitFor();
  await page.locator('#metadata').fill('{"release":"candidate"}');
  await page.locator('#labels').fill('reviewed, stable');
  await page.locator('#annotation-save').click();
  await page.locator('#status[data-tone=success]').waitFor();
  await go('catalog');
  await page.locator('#query').fill('CANDIDATE');
  await page.locator('#search button').first().click();
  await page.waitForFunction(
    () =>
      document.querySelector('#artifacts').rows.length === 1 &&
      !document.querySelector('#catalog-panel').hasAttribute('aria-busy'),
  );
  await page.locator('#filters-toggle').click();
  await page.locator('#filter-metadata-key').fill('release');
  await page.locator('#filter-metadata-value').fill('missing');
  await page.locator('#search button').first().click();
  await page.waitForFunction(
    () =>
      document.querySelector('#artifacts').rows.length === 0 &&
      !document.querySelector('#catalog-panel').hasAttribute('aria-busy'),
  );
  await page.locator('#search-clear').click();
  await page.waitForFunction(
    () =>
      document.querySelector('#artifacts').rows.length > 0 &&
      !document.querySelector('#catalog-panel').hasAttribute('aria-busy'),
  );
  assert.equal(await page.locator('#filter-metadata-key').inputValue(), '');
  assert.equal(await page.locator('#filter-metadata-value').inputValue(), '');
  await go('metadata');
  await exerciseBuildDetails(page, f, id);
  await page.locator('#artifact-more > summary').click();
  await page.locator('#asset-path').fill('releases/latest.upack');
  await page.locator('#asset button').click();
  await page.waitForFunction(() => document.querySelector('#asset-revision').value === '1');
  await go('history');
  await page.locator('#history-path').fill('releases/latest.upack');
  await page.locator('#history button[data-i18n=historyLoad]').click();
  await page.locator('#asset-history tr').waitFor();
  // The page lists what has a history: one press is enough, nothing is typed.
  await page.locator('#history-path').fill('');
  await page.locator('#history-files button', { hasText: 'releases/latest.upack' }).click();
  await page.locator('#asset-history tr').waitFor();
  assert.equal(await page.locator('#history-path').inputValue(), 'releases/latest.upack');
  await exerciseAdministrationLoading(page, go);
  await exerciseNewPerson(page, f);
  await exerciseAdminConfirmations(page);
  await exerciseUpload(page, f, go);
  // Appearance changes and navigation must preserve unsaved form fields.
  await go('metadata');
  await page.locator('#labels').fill('unsaved-label');
  await mkdir('test-results', { recursive: true });
  for (const width of [320, 390, 768, 1440])
    for (const theme of ['light', 'dark'])
      for (const language of ['ru', 'en']) {
        await page.setViewportSize({ width, height: 1000 });
        await chooseTheme(page, theme);
        await chooseLanguage(page, language);
        for (const view of [
          'catalog',
          'upload',
          'downloads',
          'packages',
          'history',
          'metadata',
          'administration',
          'mirrors',
          'settings',
        ]) {
          await go(view);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          );
          if (overflow) {
            await page.screenshot({ path: 'test-results/console-overflow.png', fullPage: true });
            console.log(
              await page.evaluate(() =>
                [...document.querySelectorAll('body *')]
                  .filter((node) => node.getBoundingClientRect().right > innerWidth)
                  .slice(0, 16)
                  .map((node) => ({
                    tag: node.tagName,
                    id: node.id,
                    className: node.getAttribute('class'),
                    right: node.getBoundingClientRect().right,
                  })),
              ),
            );
          }
          assert.equal(overflow, false, `${width}/${theme}/${language}/${view}`);
          if (width === 1440 && theme === 'light')
            assert.doesNotMatch(
              await page.locator('main').innerText(),
              jargon,
              `${language}/${view}`,
            );
          if (width !== 768 && language === (width === 390 ? 'ru' : 'en'))
            await page.screenshot({
              path: `test-results/console-${view}-${width}-${theme}.png`,
              fullPage: true,
            });
        }
      }
  await exerciseLanguageMenu(page);
  await exerciseLanguages(page, go);
  await exerciseSettings(page);
  assert.equal(await page.locator('#labels').inputValue(), 'unsaved-label');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#navigation-toggle').click();
  await page.locator('[data-section=files]').focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#navigation-toggle').getAttribute('aria-expanded'), 'false');
  assert.equal(
    await page.locator('#navigation-toggle').evaluate((n) => n === document.activeElement),
    true,
  );
  // Disconnect clears private views, while preferences remain usable.
  await signOut(page);
  assert.equal(await page.locator('#token').inputValue(), '');
  assert.equal(await page.locator('#selected-name').isVisible(), false);
  await exerciseClearedMessages(page);
  assert.equal(await page.locator('#account-open').isVisible(), false);
  await exerciseSignIn(browser, origin, f, id);
  await exerciseHandover(browser, origin, f, id);
  await exercisePromotion(page, f);
  await exerciseDeletion(page, f);
  await exerciseStoragePolicy(page, f);
  await exerciseGuides(page, f);
  // Before density: that pass then also measures the populated Backups screen.
  await exerciseBackups(browser, origin, f);
  await exerciseModules(browser, origin, f);
  await exerciseTours(browser, origin, f);
  await exerciseCapacity(browser, origin, f);
  await exerciseReadOnly(browser, origin, f);
  await exerciseDesktopDensity(browser, origin, f);
  // It exhausts the sign-in budget of this server's loopback client.
  await exerciseErrorFeedback(browser, origin, f);
  // Last: they restart the server as a fleet controller, with the repository as a mirror,
  // then as an HA cluster.
  await exerciseFleet(browser, f, cleanup);
  await exerciseMirror(browser, f);
  await exerciseCluster(browser, f);
  assert.deepEqual(errors, []);
  console.log(
    'PASS console: API upload/download, metadata, history, users, search/reset, keyboard menu, 7 views × 4 widths × RU/EN × light/dark, 9 more languages × 2 widths',
  );
} finally {
  await browser.close();
  for (const close of cleanup.reverse()) await close();
}
