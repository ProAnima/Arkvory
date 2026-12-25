import { element } from './dom.js';
import { isMessageKey, type MessageKey } from './messages.js';
import type { View } from './routes.js';

/**
 * The menu shows sections; the pages of a section are its tabs. Both live in the page: a section
 * is a `data-section` button, its pages are the `data-nav` buttons of the group `data-tabs` with
 * the same name, and a page without a tab names its section with `data-in`. A new section, or an
 * application with sections of its own, adds markup and no code here.
 */
const groups = () => [...document.querySelectorAll<HTMLElement>('[data-tabs]')];
const tabsOf = (group: HTMLElement) =>
  [...group.querySelectorAll<HTMLButtonElement>('[data-nav]')].filter((tab) => !tab.hidden);
const buttonOf = (section: string | undefined) =>
  document.querySelector<HTMLButtonElement>(`[data-section="${section ?? ''}"]`);

function sectionOf(view: View): string | undefined {
  const group = document.querySelector(`[data-nav="${view}"]`)?.closest<HTMLElement>('[data-tabs]');
  return (
    group?.dataset['tabs'] ??
    document.querySelector<HTMLElement>(`[data-view="${view}"]`)?.dataset['in']
  );
}

/** The name of a section is the text of its button in the menu. */
export function sectionTitle(view: View): MessageKey {
  const key = buttonOf(sectionOf(view))?.querySelector<HTMLElement>('[data-i18n]')?.dataset['i18n'];
  return key !== undefined && isMessageKey(key) ? key : 'productName';
}

/** The pages a person may open now, by section: what the quick search offers. */
export function openPages(): readonly { readonly section: string; readonly tab: HTMLElement }[] {
  return groups().flatMap((group) => {
    const tabs = tabsOf(group);
    const button = buttonOf(group.dataset['tabs']);
    const section = button?.querySelector('[data-i18n]')?.textContent ?? '';
    return tabs.map((tab) => ({ section, tab }));
  });
}

/**
 * A section without a page this person may open leaves the menu, a section of one page needs no
 * tabs, and a mark on a page (an update waits) shows on its section as well.
 */
function refresh() {
  for (const group of groups()) {
    const tabs = tabsOf(group);
    const button = buttonOf(group.dataset['tabs']);
    if (!button) continue;
    button.hidden = tabs.length === 0;
    group.toggleAttribute('data-single', tabs.length < 2);
    const notice = button.querySelector<HTMLElement>('.nav-notice');
    if (notice) notice.hidden = !tabs.some((tab) => tab.querySelector('.nav-notice:not([hidden])'));
  }
}

/** Marks the section and the tab of the page on the screen. */
export function selectSection(view: View) {
  const section = sectionOf(view);
  for (const button of document.querySelectorAll<HTMLElement>('[data-section]')) {
    const current = button.dataset['section'] === section;
    button.setAttribute('aria-current', current ? 'true' : 'false');
  }
  for (const group of groups()) group.hidden = group.dataset['tabs'] !== section;
  for (const tab of document.querySelectorAll<HTMLElement>('[data-nav]')) {
    const current = tab.dataset['nav'] === view;
    tab.setAttribute('aria-current', current ? 'page' : 'false');
    // On a phone the tabs scroll sideways: the chosen one is never cut by the edge.
    if (current) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/** A click on a section opens the first of its pages this person may open. */
export function installSections(open: (view: string) => void) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-section]'))
    button.onclick = () => {
      const group = groups().find((item) => item.dataset['tabs'] === button.dataset['section']);
      const view = group && tabsOf(group)[0]?.dataset['nav'];
      if (view) open(view);
    };
  // The rights of a person arrive page by page: the menu follows the `hidden` of the tabs.
  new MutationObserver(refresh).observe(element('section-bar', HTMLElement), {
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
  });
  refresh();
}
