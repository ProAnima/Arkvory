import assert from 'node:assert/strict';
import { connectWithKey } from './session.mjs';
import { chooseLanguage } from './language.mjs';
import { openPage } from './shell.mjs';

/**
 * Modules & licence (ADR 0078, 0079) for a global administrator: a link opened before sign-in
 * waits for the entry, the page lists the built-in modules of the core with their state and says
 * that no licence is needed, and it fits a phone in a right-to-left language.
 */
export async function exerciseModules(browser, origin, f) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/console/#/modules`);
    await chooseLanguage(page, 'en');
    // Until the licences are read the page claims nothing about them.
    assert.equal(await page.locator('#licence-none').isVisible(), false);
    await connectWithKey(page, f.headers.authorization.slice(7));
    await page.locator('#modules-panel').waitFor();
    await page.locator('#modules-rows tr').first().waitFor();
    assert.equal(
      await page.locator('[data-nav][aria-current=page]').innerText(),
      'Modules & licence',
    );
    assert.match(await page.locator('#modules-api').innerText(), /^Extension API \d+\.\d+/);
    const rows = await page.locator('#modules-rows tr').allInnerTexts();
    assert.ok(rows.length > 0);
    // Without packages every module is built in; only those that are never off are free core.
    assert.ok(
      rows.every((row) => row.includes('Built in')),
      rows.join('\n'),
    );
    assert.ok(
      rows.some((row) => row.includes('Free core')),
      rows.join('\n'),
    );
    assert.ok(
      rows.some((row) => row.includes('Running')),
      rows.join('\n'),
    );
    // A test installation has no licence; the page says the core needs none.
    assert.equal(await page.locator('#licence-none').isVisible(), true);
    assert.equal(await page.locator('#licence-table').isVisible(), false);
    await page.keyboard.press('Control+Comma');
    const summary = page.locator('#settings-licence-state');
    await summary.waitFor();
    assert.equal(await summary.innerText(), 'No licence');
    await openPage(page, 'modules');
    await page.locator('#licence-none').waitFor();
    await page.route('**/api/v1/system/license', (route) =>
      route.fulfill({ json: mixedLicences() }),
    );
    await page.keyboard.press('Control+Comma');
    await summary.waitFor();
    assert.deepEqual(await summary.locator('.badge').allInnerTexts(), [
      'Active',
      'Licence server unreachable',
      'Grace period',
      'Expired',
      'Not valid: constructor',
    ]);
    assert.match(await summary.innerText(), /Expired\s*×\s*2/);
    assert.match(await summary.innerText(), /Activations 7/);
    assert.equal(await summary.locator('bdi').innerText(), 'delta, mirror, storage');
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseLanguage(page, 'ar');
    assert.doesNotMatch(await summary.innerText(), /Expired/);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await chooseLanguage(page, 'en');
    await openPage(page, 'modules');
    await page.locator('#modules-host summary').click();
    assert.equal(
      await page.locator('#modules-panel pre').innerText(),
      'sudo arkvory module list --root /opt/proanima-arkvory',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseLanguage(page, 'ar');
    assert.equal(
      await page.locator('[data-nav][aria-current=page]').innerText(),
      'الوحدات والترخيص',
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await chooseLanguage(page, 'en');
    await page.keyboard.press('Control+Comma');
    await summary.waitFor();
    await connectWithKey(page, f.readerHeaders.authorization.slice(7));
    await page.locator('#modules-nav').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+Comma');
    assert.equal(await page.locator('#settings-account').isVisible(), false);
    assert.equal(
      await summary.textContent(),
      '',
      'The previous account’s entitlements are cleared',
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

function mixedLicences() {
  const activation = (id, state, ...features) => ({
    licenseId: `lic_${String(id).padStart(26, '0')}`,
    activationId: `act_${String(id).padStart(26, '0')}`,
    licensee: null,
    licenseType: 'standard',
    activation: 'online',
    features,
    limits: {},
    notAfter: null,
    graceUntil: state === 'grace' ? '2027-01-01T00:00:00Z' : null,
    offlineGraceUntil: '2027-01-01T00:00:00Z',
    lastRefreshAt: null,
    refreshFailing: false,
    state,
    reason: null,
  });
  return {
    installation: 'test',
    effectiveTime: '2026-12-01T00:00:00Z',
    clockRollback: false,
    pendingRequests: 0,
    licenses: [
      activation(1, 'expired', 'old'),
      activation(2, 'valid', 'storage', 'delta'),
      activation(3, 'expired', 'other'),
      activation(4, 'grace', 'delta'),
      activation(5, 'offline-grace', 'mirror'),
      activation(6, 'constructor', 'unknown'),
      { ...activation(7, 'grace', 'ended'), graceUntil: '2026-12-01T00:00:00Z' },
    ],
  };
}
