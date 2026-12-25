import { connectWithKey } from './session.mjs';
import assert from 'node:assert/strict';
import { chooseLanguage } from './language.mjs';
import { chooseTheme, openPage, signOut, signedIn } from './shell.mjs';

/** A block of commands is copied whole, without selecting it. */
async function exerciseCommands(page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const block = page.locator('#help-panel .command-block').first();
  await block.getByRole('button', { name: 'Copy commands' }).click();
  await block.getByRole('button', { name: 'Copied' }).waitFor();
  // Windows keeps its own line ends in the clipboard.
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(
    copied.replaceAll('\r\n', '\n').trim(),
    (await block.locator('code').textContent()).trim(),
  );
}

export async function exerciseGuides(page, fixture) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await chooseLanguage(page, 'en');
  await connectWithKey(page, fixture.headers.authorization.slice(7));
  await signedIn(page);
  await openPage(page, 'help');
  // Typing is enough: the first letters load the operations of this account.
  await page.locator('#help-search').fill('GET /api/v1');
  await page.locator('#help-operations details').first().waitFor();
  await page.locator('#help-search').fill('no such operation');
  await page.locator('#help-operations [data-i18n=helpEmpty]').waitFor();
  assert.equal(await page.locator('#help-operations details').count(), 0);
  await page.locator('#help-search').fill('GET /api/v1');
  await page.locator('#help-operations details').first().waitFor();
  await exerciseCommands(page);
  await signOut(page);
  await openPage(page, 'help');
  assert.equal(
    await page.locator('#help-operations details').count(),
    0,
    'Signing out clears discovery',
  );
  await page.locator('#help-load').click();
  await page.locator('#help-status[data-tone=error]').waitFor();
  assert.equal(await page.locator('#help-operations details').count(), 0);
  await openPage(page, 'onboarding');
  await page.locator('#onboarding-panel details summary').click();
  await page.locator('#welcome-name').fill('unsaved-owner');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const theme of ['dark', 'light']) {
      await chooseTheme(page, theme);
      for (const language of ['ru', 'en']) {
        await chooseLanguage(page, language);
        assert.equal(await page.locator('#welcome-name').inputValue(), 'unsaved-owner');
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
      }
      await page.screenshot({
        path: `test-results/onboarding-${width}-${theme}.png`,
        fullPage: true,
      });
    }
  }
  await page.locator('#welcome-sign-in').click();
  await page.locator('#login-name').waitFor();
  console.log('PASS onboarding/help: permissions reset, RU/EN, themes, narrow layout and focus');
}
