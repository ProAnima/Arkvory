import { icon } from './icons.js';
import { message, t } from './i18n.js';

/** Every password field of the page and what makes it unreadable again. */
const fields = new Map<HTMLInputElement, () => void>();

/**
 * Somebody else may use the page next: no password typed so far stays in a field. The key in use
 * lives in the field `token`, whose owner clears it.
 */
export function forgetPasswords() {
  for (const [input, hide] of fields) {
    if (input.id !== 'token') input.value = '';
    hide();
  }
}

/**
 * Every password field has a button that shows what was typed and a line about Caps Lock
 * (ProAnima Brand: SignIn). The field, its label and its rules stay as they are in the page.
 */
export function initializePasswordFields() {
  for (const input of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
    const field = document.createElement('span');
    field.className = 'password-field';
    const show = document.createElement('button');
    show.type = 'button';
    show.className = 'ghost password-show';
    const caps = document.createElement('small');
    caps.className = 'password-caps';
    caps.setAttribute('role', 'status');
    message(caps, 'capsLock');
    caps.hidden = true;
    const render = () => {
      const visible = input.type === 'text';
      show.setAttribute('aria-pressed', String(visible));
      show.replaceChildren(icon(visible ? 'hidden' : 'visible'));
    };
    show.dataset['i18nLabel'] = 'passwordShow';
    show.setAttribute('aria-label', t('passwordShow'));
    show.onclick = () => {
      input.type = input.type === 'text' ? 'password' : 'text';
      render();
    };
    // A form that was sent or cleared does not keep a password readable.
    const hide = () => {
      if (input.type === 'password') return;
      input.type = 'password';
      render();
    };
    input.form?.addEventListener('submit', hide);
    input.form?.addEventListener('reset', hide);
    fields.set(input, hide);
    const warn = (event: KeyboardEvent) => {
      caps.hidden = !event.getModifierState('CapsLock');
    };
    input.addEventListener('keydown', warn);
    input.addEventListener('keyup', warn);
    input.addEventListener('blur', () => {
      caps.hidden = true;
    });
    input.replaceWith(field);
    field.append(input, show, caps);
    render();
  }
}
