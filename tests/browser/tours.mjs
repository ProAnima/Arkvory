import assert from 'node:assert/strict';
import { TOURS } from '../../apps/web/dist/tours.js';
import { connectWithKey } from './session.mjs';
import { chooseLanguage } from './language.mjs';
import { openAccountMenu, openPage, pagesOf } from './shell.mjs';

const card = '#tour';

async function step(page) {
  return page.evaluate(() => ({
    counter: document.querySelector('#tour-step')?.textContent ?? '',
    title: document.querySelector('#tour-title')?.textContent ?? '',
    targets: document.querySelectorAll('.tour-target').length,
    skipShown: !(document.querySelector('#tour-skip')?.hidden ?? true),
  }));
}

const startTour = async (page) => (await openAccountMenu(page)).locator('#tour-start').click();

async function seen(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('arkvory.tours.seen') ?? '[]'));
}

/** The whole first-run tour: six steps or more, Skip on every one, one part marked at a time. */
async function walkFirstRun(page) {
  await page.locator(card).waitFor();
  const first = await step(page);
  const total = Number(/of (\d+)/.exec(first.counter)?.[1]);
  assert.ok(total >= 6, `the first run has ${String(total)} steps`);
  assert.equal(first.title, 'Files');
  for (let index = 1; index <= total; index++) {
    const now = await step(page);
    assert.equal(now.counter, `Step ${String(index)} of ${String(total)}`);
    assert.equal(now.skipShown, true, 'Skip is always there');
    assert.equal(now.targets, 1, 'one part of the window is marked');
    assert.equal(await page.locator('#tour-back').isVisible(), index > 1);
    const next = page.locator('#tour-next');
    assert.equal(await next.innerText(), index === total ? 'Done' : 'Next');
    await next.click();
  }
  await page.locator(card).waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.tour-target').count(), 0);
  assert.deepEqual(await seen(page), ['console']);
}

/** Tours that ended do not come back by themselves; the menu of the account always has them. */
async function exerciseScreenTours(page, key) {
  await openPage(page, 'upload');
  await page.locator(card).waitFor();
  assert.match((await step(page)).counter, /^Step 1 of ([6-9]|\d{2,})$/);
  await page.keyboard.press('Escape');
  await page.locator(card).waitFor({ state: 'hidden' });
  assert.deepEqual((await seen(page)).sort(), ['console', 'upload']);
  // The key lives only in the tab: after a reload the console signs in again, as a person would.
  await page.reload();
  await connectWithKey(page, key);
  await page.locator('#upload-panel').waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(card).isHidden(), true, 'a seen tour stays closed');
  await startTour(page);
  await page.locator(card).waitFor();
  await page.locator('#tour-skip').click();
  await page.locator(card).waitFor({ state: 'hidden' });
}

/**
 * Every key screen has six stops or more, also on a server where nothing was done yet: the tour
 * opens on the first visit, when the lists are still empty.
 */
async function exerciseTourLengths(page) {
  for (const view of (await pagesOf(page)).filter((name) => Object.hasOwn(TOURS, name))) {
    await openPage(page, view);
    // On the first visit the tour opens by itself.
    await page.locator(card).waitFor();
    assert.match((await step(page)).counter, /^Step 1 of ([6-9]|\d{2,})$/, view);
    await page.keyboard.press('Escape');
    await page.locator(card).waitFor({ state: 'hidden' });
  }
}

/** The brand's switch `tours` in General: off, no tour opens by itself; the menu still works. */
async function exerciseTourSettings(page) {
  await openPage(page, 'settings');
  await page.locator(card).waitFor();
  await page.locator('#tour-skip').click();
  const toggle = page.locator('#settings-tours');
  assert.equal(await toggle.isChecked(), true);
  // Off: the paywall below runs without a tour over it.
  await toggle.click();
  assert.equal(await page.evaluate(() => localStorage.getItem('tours')), 'false');
  await openPage(page, 'packages');
  await page.locator('#packages-panel').waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(card).isHidden(), true, 'tours are off');
  await startTour(page);
  await page.locator(card).waitFor();
  assert.match((await step(page)).counter, /^Step 1 of /);
  await page.locator('#tour-skip').click();
}

/** "Show tours again" turns tours on and forgets every finished one, the first run included. */
async function exerciseTourRestart(page) {
  await openPage(page, 'settings');
  await page.locator('#settings-tours-restart').click();
  assert.equal(await page.locator('#settings-tours').isChecked(), true);
  assert.deepEqual(await seen(page), []);
  assert.equal(
    await page.locator('#settings-tours-status').innerText(),
    'Tours will open again on each screen.',
  );
}

/**
 * Arkvory Pro (brand Paywall, pay-trigger, pay-honest, dlg-outside): it opens only from its button,
 * a click beside it does nothing, Escape and Not now close it, and it names no price.
 */
async function exercisePaywall(page) {
  await openPage(page, 'modules');
  await page.locator('#pro-card').waitFor();
  assert.equal(await page.locator('#paywall').isVisible(), false, 'never by itself');
  await page.locator('#pro-open').click();
  const paywall = page.locator('#paywall');
  await paywall.waitFor();
  assert.equal(await page.locator('.paywall-benefits li').count(), 3);
  assert.doesNotMatch(await paywall.innerText(), /[$€₽£¥]/);
  await page.mouse.click(4, 4);
  assert.equal(await paywall.isVisible(), true, 'the backdrop does nothing');
  await page.keyboard.press('Escape');
  await paywall.waitFor({ state: 'hidden' });
  await page.locator('#pro-open').click();
  await page.locator('#paywall-key > summary').click();
  assert.match(
    await page.locator('#paywall-key pre').innerText(),
    /^sudo arkvory license activate /,
  );
  await page.locator('#paywall-later').click();
  await paywall.waitFor({ state: 'hidden' });
}

/**
 * Guided tours (ProAnima Brand: set-first-run, Onboarding): the first run walks the main parts of
 * the window, each key screen has its own tour once, Skip and Escape end a tour for good, the
 * switch in Settings turns them off, and on a phone the card stays inside the screen.
 */
export async function exerciseTours(browser, origin, f) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  // Scenarios start with tours off (launch.mjs); this one turns them on once, as a new browser has.
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('tours-scenario')) {
      localStorage.setItem('tours', 'true');
      sessionStorage.setItem('tours-scenario', '1');
    }
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/console/#/catalog`);
    await chooseLanguage(page, 'en');
    assert.equal(await page.locator('#tour-start').isHidden(), true, 'no tour before sign-in');
    await connectWithKey(page, f.headers.authorization.slice(7));
    await walkFirstRun(page);
    await exerciseScreenTours(page, f.headers.authorization.slice(7));
    await exerciseTourSettings(page);
    await exercisePaywall(page);
    await exerciseTourRestart(page);
    await exerciseTourLengths(page);
    // A phone: the parts behind the menu are shown at the menu button, the card fits the screen.
    await page.setViewportSize({ width: 390, height: 844 });
    await openPage(page, 'catalog');
    await page.locator(card).waitFor();
    const box = await page.locator(card).boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
    await page.locator('#tour-skip').click();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
