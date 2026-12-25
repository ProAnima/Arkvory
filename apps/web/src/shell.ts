import { initializeTooltips } from './tooltips.js';
import { initializeFileInputs } from './file-inputs.js';
import { initializeCommandBlocks } from './command-blocks.js';
import { element } from './dom.js';
import { message } from './i18n.js';
import { installLanguageMenu } from './language-menu.js';
import {
  themePreference,
  readPreference,
  savePreference,
  applyTheme,
  syncThemeColor,
} from './preferences.js';
import { initializeActionTooltips } from './action-tooltips.js';
import { initializeAppearanceControls } from './appearance-controls.js';
import { initializeStaticIcons } from './icons.js';
import { initializeProductSigns } from './product-sign.js';
import { formatRoute, isView } from './routes.js';
import type { View } from './routes.js';
import { installSections, sectionTitle, selectSection } from './sections.js';
import { installAccountMenu } from './account-view.js';
import { initializePasswordFields } from './password-field.js';
export type { View } from './routes.js';

type HistoryMode = 'push' | 'replace' | 'keep';
const openers = new Map<View, (() => void)[]>();
let artifactRoute: string | undefined;
let navigation = 0;

/** A pending action can still populate its panel, but a later navigation owns the screen. */
export function currentNavigation() {
  return navigation;
}

/** Loads data for a screen the person opened (navigation, link or Back), not for redirects. */
export function onViewOpen(view: View, open: () => void) {
  openers.set(view, [...(openers.get(view) ?? []), open]);
}
export function openView(view: View, mode: HistoryMode = 'push') {
  showView(view, { history: mode });
  for (const open of openers.get(view) ?? []) open();
}
/** The details screen links to the selected artifact while one is open. */
export function setArtifactRoute(route: string | undefined) {
  artifactRoute = route;
}

/** Signed out, only the two guides are pages; any other address waits behind the sign-in form. */
export function signInShown() {
  const { session, screen } = document.documentElement.dataset;
  return session !== 'active' && screen !== 'onboarding' && screen !== 'help';
}

/**
 * Puts the parts that exist once where they are needed: messages into the sign-in card while it is
 * on the screen, theme and language into the menu of the account while somebody is signed in.
 */
export function arrangeShell() {
  const signIn = signInShown();
  const view = document.documentElement.dataset['screen'];
  const active = document.documentElement.dataset['session'] === 'active';
  const notices = element('global-feedback', HTMLDivElement);
  // The brand's backdrop: rings around the sign-in form, slow light on the first steps, still on
  // the working pages.
  element('backdrop', HTMLDivElement).dataset['level'] = signIn
    ? 'stage'
    : view === 'onboarding'
      ? 'calm'
      : 'quiet';
  if (signIn) element('sign-in-feedback', HTMLDivElement).append(notices);
  else element('main', HTMLElement).prepend(notices);
  element(active ? 'preferences-private' : 'preferences-public', HTMLDivElement).append(
    element('preferences', HTMLDivElement),
  );
  message(
    element('page-title', HTMLHeadingElement),
    signIn || !view || !isView(view) ? 'signInTitle' : sectionTitle(view),
  );
}

/** The first field on a computer; on a touch screen the keyboard would cover the form. */
function focusScreen() {
  const title = element('page-title', HTMLHeadingElement);
  if (signInShown() && matchMedia('(pointer: fine)').matches)
    element('login-name', HTMLInputElement).focus({ preventScroll: true });
  else title.focus({ preventScroll: true });
  // A shorter destination must not leave the user below its heading after a long form.
  title.scrollIntoView({ block: 'nearest' });
}

export function showView(
  view: View,
  options: { readonly route?: string; readonly history?: HistoryMode } = {},
) {
  navigation++;
  element('global-feedback', HTMLDivElement).hidden = true;
  const root = document.documentElement;
  root.dataset['screen'] = view;
  for (const panel of document.querySelectorAll<HTMLElement>('[data-view]'))
    panel.hidden = panel.dataset['view'] !== view;
  selectSection(view);
  arrangeShell();
  element('repository-switch', HTMLElement).hidden = !document.querySelector(
    `[data-view="${view}"][data-resource]`,
  );
  element('heading-upload', HTMLButtonElement).hidden = ![
    'catalog',
    'packages',
    'history',
  ].includes(view);
  element('workspace-navigation', HTMLElement).dataset['expanded'] = 'false';
  element('navigation-toggle', HTMLButtonElement).setAttribute('aria-expanded', 'false');
  focusScreen();
  const route =
    options.route ??
    (view === 'metadata' ? artifactRoute : undefined) ??
    formatRoute({ kind: 'view', view });
  const mode = options.history ?? 'push';
  if (mode !== 'keep' && location.hash !== route) {
    if (mode === 'push') history.pushState(null, '', route);
    else history.replaceState(null, '', route);
  }
}
export function initializeShell() {
  initializeStaticIcons();
  initializeProductSigns();
  initializeCommandBlocks();
  initializeTooltips();
  initializeFileInputs();
  initializePasswordFields();
  const toggle = element('navigation-toggle', HTMLButtonElement);
  const navigation = element('workspace-navigation', HTMLElement);
  toggle.onclick = () => {
    const expanded = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(expanded));
    navigation.dataset['expanded'] = String(expanded);
  };
  navigation.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      toggle.setAttribute('aria-expanded', 'false');
      navigation.dataset['expanded'] = 'false';
      toggle.focus();
    }
  });
  installLanguageMenu();
  const theme = element('theme', HTMLSelectElement);
  theme.value = themePreference(readPreference('theme'));
  syncThemeColor();
  theme.onchange = () => {
    const value = themePreference(theme.value);
    savePreference('theme', value);
    applyTheme(value);
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (theme.value === 'system') applyTheme('system');
  });
  installAccountMenu();
  installSections((view) => {
    if (isView(view)) openView(view);
  });
  element('status-close', HTMLButtonElement).onclick = () => {
    element('global-feedback', HTMLDivElement).hidden = true;
  };
  initializeAppearanceControls();
  initializeActionTooltips();
  for (const button of document.querySelectorAll<HTMLElement>('[data-nav], [data-go]'))
    button.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const value = button.dataset['nav'] ?? button.dataset['go'];
      if (value && isView(value)) {
        event.preventDefault();
        openView(value);
      }
    };
  arrangeShell();
  document.documentElement.dataset['appearanceReady'] = 'true';
}
