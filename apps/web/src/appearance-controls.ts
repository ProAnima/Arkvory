import { element } from './dom.js';
import { icon } from './icons.js';
import { message, onLanguageChange, t } from './i18n.js';
import { savePreference } from './preferences.js';

export function initializeAppearanceControls() {
  const theme = element('theme', HTMLSelectElement);
  const themeIcon = element('theme-icon', HTMLSpanElement);
  const update = () => {
    const name = theme.value === 'light' ? 'sun' : theme.value === 'dark' ? 'moon' : 'monitor';
    themeIcon.replaceChildren(icon(name));
    theme.setAttribute(
      'aria-label',
      t('themeCurrent', {
        value: t(theme.value === 'light' ? 'light' : theme.value === 'dark' ? 'dark' : 'system'),
      }),
    );
    const nativeHelp = typeof HTMLElement.prototype.showPopover !== 'function';
    theme.title = nativeHelp ? (theme.getAttribute('aria-label') ?? t('theme')) : '';
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-section]'))
      button.title = nativeHelp ? button.textContent.trim() : '';
  };
  theme.addEventListener('change', update);
  onLanguageChange(update);
  const toggle = element('sidebar-toggle', HTMLButtonElement);
  const sync = () => {
    const compact = document.documentElement.dataset['navigation'] === 'compact';
    toggle.setAttribute('aria-expanded', String(!compact));
    message(toggle, compact ? 'navigationExpand' : 'navigationCollapse');
  };
  toggle.onclick = () => {
    const next =
      document.documentElement.dataset['navigation'] === 'compact' ? 'expanded' : 'compact';
    document.documentElement.dataset['navigation'] = next;
    savePreference('navigation', next);
    sync();
  };
  sync();
  update();
}
