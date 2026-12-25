// The parts of the console every scenario passes through, used the way a person uses them: the
// sections and their tabs, the menu of the account, the theme, signing in and out.

const session = (page) => page.evaluate(() => document.documentElement.dataset.session);

/** Waits until somebody is signed in, or, with `false`, until nobody is. */
export const signedIn = (page, active = true) =>
  page.waitForFunction(
    (wanted) => (document.documentElement.dataset.session === 'active') === wanted,
    active,
  );

/** On a phone the sections are behind the menu button. */
async function openSections(page, section) {
  if (!(await section.isVisible())) await page.locator('#navigation-toggle').click();
  await section.click();
}

/**
 * Opens a page from anywhere: its tab when its section is on the screen, otherwise the section
 * and then the tab. A section of one page has no tabs, the section itself opens it. The details
 * of a file have no entry in the menu: they are opened by their address.
 */
export async function openPage(page, view) {
  if (view === 'metadata') {
    await page.evaluate(() => (location.hash = '#/metadata'));
    await page.locator('#metadata-panel').waitFor();
    return;
  }
  const tab = page.locator(`[data-nav=${view}]`);
  // Before sign-in the two guides are links under the card.
  const guide = page.locator(`#connection-card [data-go=${view}]`);
  if (await guide.isVisible()) {
    await guide.click();
    return;
  }
  if (await tab.isVisible()) {
    await tab.click();
    return;
  }
  const name = await tab.evaluate((node) => node.closest('[data-tabs]').dataset.tabs);
  await openSections(page, page.locator(`[data-section=${name}]`));
  if ((await tab.getAttribute('aria-current')) !== 'page') await tab.click();
}

/** The row of one file: names repeat, the name of its button is unique. */
export const fileRow = (page, id) =>
  page.locator('#artifacts tr', { has: page.locator(`[id="artifact-name-${id}"]`) });

/** Waits until the server said that this person may open a page; its tab may be in another section. */
export const entryOf = (page, view) =>
  page.waitForFunction((name) => !document.querySelector(`[data-nav=${name}]`).hidden, view);

/** The pages this person may open, in the order of the menu. */
export const pagesOf = (page) =>
  page
    .locator('[data-tabs] [data-nav]')
    .evaluateAll((tabs) => tabs.filter((tab) => !tab.hidden).map((tab) => tab.dataset.nav));

/** Opens the menu of the account; it stays open until an action, Escape or a click elsewhere. */
export async function openAccountMenu(page) {
  const menu = page.locator('#account-menu');
  if (!(await menu.evaluate((node) => node.matches(':popover-open'))))
    await page.locator('#account-open').click();
  await menu.waitFor();
  return menu;
}

/**
 * Theme and language are in the top bar before sign-in and in the menu of the account after it.
 * The menu closes again, so the next step of a scenario meets the page and not the menu.
 */
export async function inPreferences(page, choose) {
  if ((await session(page)) !== 'active') {
    await choose();
    return;
  }
  const menu = await openAccountMenu(page);
  await choose();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
}

export const chooseTheme = (page, theme) =>
  inPreferences(page, () => page.locator('#theme').selectOption(theme));

export async function signOut(page) {
  const menu = await openAccountMenu(page);
  await menu.locator('#logout').click();
  await signedIn(page, false);
}

/** The sign-in card is every page but the two guides, which lead to it from the top bar. */
export async function openSignIn(page) {
  if ((await session(page)) === 'active') await signOut(page);
  if (!(await page.locator('#login-name').isVisible())) await page.locator('#sign-in-open').click();
}
