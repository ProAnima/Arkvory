import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { feedback, showFailure } from './feedback.js';
import { accountNameField, newPasswordField, withFieldErrors } from './field-errors.js';

/**
 * ADR 0098: Setup opens the console at `#/setup/<code>`. A fragment never reaches a server or
 * its logs; the code is taken before routing and the address loses it at once, so it stays
 * neither in the address bar nor in the route the console keeps.
 */
const PREFIX = '#/setup/';
const CODE = /^[0-9A-Za-z][0-9A-Za-z -]{18,30}[0-9A-Za-z]$/;

export function takeSetupCode(): string | null {
  if (!location.hash.startsWith(PREFIX)) return null;
  let code = '';
  try {
    code = decodeURIComponent(location.hash.slice(PREFIX.length));
  } catch {
    // A malformed escape is no code; the address is cleaned all the same.
  }
  history.replaceState(history.state, '', `${location.pathname}${location.search}#/onboarding`);
  return CODE.test(code) ? code : null;
}

type SessionHandler = (
  session: { token: string; account: { name: string; administrator: boolean } },
  generation: number,
  successKey: 'signedIn',
) => Promise<void>;

const fields = {
  '/code': 'welcome-code',
  '/name': accountNameField('welcome-name'),
  '/password': newPasswordField('welcome-password'),
};

/** The first owner by a one-time code: the server checks it, the owner is signed in at once. */
export function bindOwnerSetup(
  client: ArkvoryClient,
  nextGeneration: () => number,
  signIn: SessionHandler,
  code: string | null,
): void {
  const form = element('welcome-owner-form', HTMLFormElement);
  const status = element('welcome-status', HTMLOutputElement);
  const input = element('welcome-code', HTMLInputElement);
  if (code) {
    input.value = code;
    element('welcome-owner', HTMLDetailsElement).open = true;
    element('welcome-name', HTMLInputElement).focus();
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    const password = element('welcome-password', HTMLInputElement);
    const name = element('welcome-name', HTMLInputElement).value;
    const submit = element('welcome-create', HTMLButtonElement);
    const typed = password.value;
    password.value = '';
    submit.disabled = true;
    const attempt = nextGeneration();
    void withFieldErrors(fields, async () => {
      const session = await client.claimOwner(input.value, name, typed);
      input.value = '';
      feedback(status, 'welcomeCreated', {}, 'success');
      await signIn(session, attempt, 'signedIn');
    })()
      .catch((error: unknown) => {
        showFailure(status, error);
      })
      .finally(() => {
        submit.disabled = false;
      });
  };
}
