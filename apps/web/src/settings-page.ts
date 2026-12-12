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
import { aboutDetails, productSiteUrl } from './about.js';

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

/**
 * The Settings page (`#/settings`, Ctrl+, or Cmd+,): the brand's sections in its order, General,
 * Appearance, Account and licence, Updates, Privacy, Advanced, About. Personal choices (language,
 * theme) apply at once and live in this browser only; the server's settings stay on their own
 * administrator pages, linked from here.
 */
export function installSettings(client: ArkvoryClient) {
  const language = element('settings-language', HTMLSelectElement);
  const theme = element('settings-theme', HTMLSelectElement);
  const header = element('theme', HTMLSelectElement);
  const version = element('about-version', HTMLElement);
  const channel = element('about-channel', HTMLElement);
  const details = element('about-details', HTMLPreElement);
  const status = element('about-status', HTMLOutputElement);
  let installed: Installed | undefined;
  languageOptions(language);
  const showDetails = () => {
    details.textContent = aboutDetails(
      installed?.version,
      installed?.channel,
      currentLanguage(),
      navigator.userAgent,
    );
  };
  const site = element('about-site', HTMLAnchorElement);
  const sync = () => {
    language.value = currentChoice();
    theme.value = header.value;
    // The studio's site in the language of the console (brand rule about-links).
    site.href = productSiteUrl(currentLanguage());
    showDetails();
  };
  language.onchange = () => {
    const value = language.value;
    const chosen: LanguageChoice = isLanguage(value) ? value : SYSTEM;
    void setLanguage(chosen).then(sync);
  };
  // The top bar's control owns the theme: both stay one setting.
  theme.onchange = () => {
    header.value = theme.value;
    header.dispatchEvent(new Event('change'));
  };
  header.addEventListener('change', sync);
  onLanguageChange(sync);
  element('settings-reset', HTMLButtonElement).onclick = () => {
    header.value = 'system';
    header.dispatchEvent(new Event('change'));
    void setLanguage(SYSTEM).then(sync);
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
  onViewOpen('settings', () => {
    clearMessage(status);
    syncSections();
    sync();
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
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === ',' && (event.ctrlKey || event.metaKey) && !event.altKey) {
      event.preventDefault();
      openView('settings');
    }
  });
  sync();
}
