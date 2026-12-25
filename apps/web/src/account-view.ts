import type { CredentialKindName } from '@proanima/arkvory-contracts';
import { element } from './dom.js';
import { clearMessage, message } from './i18n.js';
import type { MessageKey } from './messages.js';

export interface SignedAccount {
  /** The name of the account; a key and a token have none on this page. */
  readonly name: string | undefined;
  readonly administrator: boolean;
  readonly credential: CredentialKindName | null;
}

function roleOf({ administrator, credential }: SignedAccount): MessageKey {
  if (credential === 'service-key' || credential === 'file-key') return 'serviceKey';
  if (credential === 'personal-token') return 'accountToken';
  return administrator ? 'administrator' : 'accountMember';
}

/** Who is signed in: at the foot of the menu and on the account page. */
export function showAccount(account: SignedAccount) {
  const role = roleOf(account);
  const button = element('account-open', HTMLButtonElement);
  const names = [element('account-name', HTMLElement), element('account-title', HTMLElement)];
  for (const node of names)
    if (account.name) {
      clearMessage(node);
      node.textContent = account.name;
    } else message(node, role);
  message(element('account-role', HTMLElement), role);
  element('account-role', HTMLElement).hidden = !account.name;
  message(element('account-kind', HTMLElement), role);
  element('account-kind', HTMLElement).hidden = !account.name;
  const [letter = ''] = names[0]?.textContent.trim() ?? '';
  for (const mark of document.querySelectorAll('.account-mark'))
    mark.textContent = letter.toLocaleUpperCase();
  element('account-key-note', HTMLElement).hidden = account.credential === 'session';
  button.hidden = false;
}

export function clearAccount() {
  element('account-open', HTMLButtonElement).hidden = true;
  element('account-menu', HTMLElement).hidePopover();
  for (const id of ['account-name', 'account-title', 'account-role', 'account-kind'])
    clearMessage(element(id, HTMLElement));
  for (const mark of document.querySelectorAll('.account-mark')) mark.textContent = '';
}

/** The menu of the account: an action closes it, the choices of theme and language do not. */
export function installAccountMenu() {
  const menu = element('account-menu', HTMLElement);
  const button = element('account-open', HTMLButtonElement);
  menu.addEventListener('toggle', (event) => {
    button.setAttribute('aria-expanded', String(event.newState === 'open'));
  });
  menu.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('.menu-action')) menu.hidePopover();
  });
}
