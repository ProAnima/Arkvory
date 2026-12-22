import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import {
  clearMessage,
  currentChoice,
  currentLanguage,
  message,
  onLanguageChange,
  setLanguage,
  type LanguageChoice,
} from './i18n.js';
import { LANGUAGES, SYSTEM, isLanguage } from './languages.js';
import { onViewOpen, openView } from './shell.js';
import { aboutDetails, legalUrl, privacyUrl, productSiteUrl } from './about.js';
import { forgetTours, setToursEnabled, toursEnabled } from './tour-controller.js';
import { licenceSummary } from './licence-states.js';

interface Installed {
  readonly version: string;
  readonly channel: string | undefined;
}

function languageOptions(select: HTMLSelectElement) {
  const system = document.createElement('option');
  system.value = SYSTEM;
  system.dataset['i18n'] = 'languageSystem';
  const options = LANGUAGES.map((info) => {
    const option = document.createElement('option');
    option.value = info.code;
    option.lang = info.code;
    option.textContent = info.name;
    return option;
  });
  select.replaceChildren(system, ...options);
}

/** A section shows only where the console has something in it (brand rule set-order). */
function syncSections() {
  const nav = (id: string) => !element(id, HTMLButtonElement).hidden;
  element('settings-account', HTMLElement).hidden = !nav('modules-nav');
  element('settings-updates', HTMLElement).hidden = !nav('updates-nav');
  element('settings-privacy-admin', HTMLElement).hidden = !nav('privacy-nav');
  element('about-feedback-item', HTMLElement).hidden = element(
    'report-open',
    HTMLButtonElement,
  ).hidden;
}

/** The theme as segments (brand: two to four choices); the top bar's control owns the value. */
function installTheme() {
  const header = element('theme', HTMLSelectElement);
  const choices = [
    ...element('settings-theme', HTMLElement).querySelectorAll<HTMLButtonElement>(
      '[data-theme-choice]',
    ),
  ];
  const sync = () => {
    for (const choice of choices)
      choice.setAttribute('aria-pressed', String(choice.dataset['themeChoice'] === header.value));
  };
  for (const choice of choices)
    choice.onclick = () => {
      header.value = choice.dataset['themeChoice'] ?? 'system';
      header.dispatchEvent(new Event('change'));
    };
  header.addEventListener('change', sync);
  sync();
}

/** Guided tours: the brand's switch `tours` and "Show tours again"; both apply at once. */
function installTourSettings() {
  const toggle = element('settings-tours', HTMLInputElement);
  const status = element('settings-tours-status', HTMLOutputElement);
  toggle.onchange = () => {
    setToursEnabled(toggle.checked);
    clearMessage(status);
  };
  element('settings-tours-restart', HTMLButtonElement).onclick = () => {
    forgetTours();
    setToursEnabled(true);
    toggle.checked = true;
    message(status, 'settingsToursForgotten');
  };
  return () => {
    toggle.checked = toursEnabled();
    clearMessage(status);
  };
}

/** The licence state of Account and licence, in the brand's words, for administrators. */
function installLicence(client: ArkvoryClient) {
  const summary = element('settings-licence-state', HTMLElement);
  let generation = 0;
  const clear = () => {
    generation++;
    summary.hidden = true;
    summary.replaceChildren();
  };
  const show = () => {
    clear();
    const current = generation;
    if (element('settings-account', HTMLElement).hidden) return;
    client.system.license().then(
      (licences) => {
        if (generation !== current || element('modules-nav', HTMLButtonElement).hidden) return;
        licenceSummary(summary, licences);
        summary.hidden = false;
      },
      () => {
        // The link to the detailed page remains available for a retry.
      },
    );
  };
  return { clear, show };
}

/** About: version and channel for administrators, the product site in the console language. */
function installAbout(client: ArkvoryClient) {
  const version = element('about-version', HTMLElement);
  const channel = element('about-channel', HTMLElement);
  const details = element('about-details', HTMLPreElement);
  const status = element('about-status', HTMLOutputElement);
  let installed: Installed | undefined;
  const showDetails = () => {
    details.textContent = aboutDetails(
      installed?.version,
      installed?.channel,
      currentLanguage(),
      navigator.userAgent,
    );
    // The studio's sites in the language of the console (brand rule about-links).
    element('about-site', HTMLAnchorElement).href = productSiteUrl(currentLanguage());
    element('about-legal', HTMLAnchorElement).href = legalUrl(currentLanguage());
    element('about-privacy', HTMLAnchorElement).href = privacyUrl(currentLanguage());
  };
  element('about-feedback', HTMLButtonElement).onclick = () => {
    element('report-open', HTMLButtonElement).click();
  };
  element('about-copy', HTMLButtonElement).onclick = () => {
    showDetails();
    navigator.clipboard.writeText(details.textContent).then(
      () => {
        message(status, 'aboutCopied');
      },
      () => {
        message(status, 'aboutCopyFailed');
        getSelection()?.selectAllChildren(details);
      },
    );
  };
  const showInstalled = (value: Installed | undefined) => {
    installed = value;
    version.hidden = !value;
    if (value) message(version, 'aboutVersion', { version: value.version });
    // The channel is shown beside the version when it is not stable (brand rule about-version).
    channel.hidden = !value?.channel || value.channel === 'stable';
    if (value?.channel === 'beta') message(channel, 'updateChannelBeta');
    showDetails();
  };
  onLanguageChange(showDetails);
  return () => {
    clearMessage(status);
    showDetails();
    // The installed version is known to administrators through the host updater.
    if (element('updates-nav', HTMLButtonElement).hidden) return;
    client.updates.status().then(
      ({ snapshot }) => {
        showInstalled(
          snapshot ? { version: snapshot.currentVersion, channel: snapshot.channel } : undefined,
        );
      },
      () => {
        showInstalled(undefined);
      },
    );
  };
}

/**
 * The Settings page (`#/settings`, Ctrl+, or Cmd+,): the brand's sections in its order, General,
 * Appearance, Account and licence, Updates, Privacy, Advanced, About, as rows in groups. Personal
 * choices (language, theme, tours) apply at once and live in this browser only; the server's
 * settings stay on their own administrator pages, linked from here.
 */
export function installSettings(client: ArkvoryClient) {
  const language = element('settings-language', HTMLSelectElement);
  const header = element('theme', HTMLSelectElement);
  languageOptions(language);
  installTheme();
  const syncTours = installTourSettings();
  const openAbout = installAbout(client);
  const licence = installLicence(client);
  const sync = () => {
    language.value = currentChoice();
  };
  language.onchange = () => {
    const value = language.value;
    const chosen: LanguageChoice = isLanguage(value) ? value : SYSTEM;
    void setLanguage(chosen).then(sync);
  };
  onLanguageChange(sync);
  element('settings-reset', HTMLButtonElement).onclick = () => {
    header.value = 'system';
    header.dispatchEvent(new Event('change'));
    setToursEnabled(true);
    syncTours();
    void setLanguage(SYSTEM).then(sync);
  };
  onViewOpen('settings', () => {
    syncSections();
    sync();
    syncTours();
    openAbout();
    licence.show();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === ',' && (event.ctrlKey || event.metaKey) && !event.altKey) {
      event.preventDefault();
      openView('settings');
    }
  });
  sync();
  return {
    clear() {
      licence.clear();
      syncSections();
    },
  };
}
