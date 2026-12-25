import { ArkvoryClient, ArkvoryHttpError } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { errorKey, feedback, quietFeedback, showFailure, UiError } from './feedback.js';
import { accountNameField, newPasswordField, withFieldErrors } from './field-errors.js';
import type { Credential } from './feedback.js';
import type { SignedAccount } from './account-view.js';
import { message } from './i18n.js';
import type { MessageKey } from './messages.js';
import { offerRepositoryOptions } from './repository-options.js';
import { readableRepositories } from './readable-repositories.js';
import { openView, showView } from './shell.js';
import { applyRegistrationOption, registrationEnabled } from './user-token-model.js';
import { bindOwnerSetup, takeSetupCode } from './owner-setup-form.js';

export interface AuthConsoleContext {
  client: ArkvoryClient;
  token: HTMLInputElement;
  repository: HTMLInputElement;
  repositoryOptions: HTMLElement;
  output: HTMLOutputElement;
  apiBaseUrl: string;
  run: (action: () => Promise<void>) => void;
  list: () => Promise<void>;
  clearCatalog: () => void;
  resetHistory: () => void;
  downloads: { reset: () => void };
  administration: { show: () => void };
  /** Settles once the screens that follow the role know whether their entries show. */
  updates: { connect: (admin: boolean) => Promise<void> };
  management: { connect: () => Promise<void> };
  backups: { connect: () => Promise<void> };
  userTokens: { show: () => void; hide: () => void; refresh: () => Promise<void> };
  session: (credential: Credential) => void;
  /** Shows who is signed in. */
  account: (account: SignedAccount) => void;
  routes: { pending: () => boolean; restore: (ready: Promise<void>) => Promise<void> };
  getGeneration: () => number;
  nextGeneration: () => number;
  isRepositoryEdited: () => boolean;
  setRepositoryEdited: (value: boolean) => void;
  getStopSignal: () => AbortController | undefined;
}

type AuthHandler = (
  session: { token: string; account: { name: string; administrator: boolean } },
  generation: number,
  successKey: 'signedIn' | 'accountRegistered',
) => Promise<void>;

/**
 * The reason of a 401 says whether the typed password or the page credential failed (ADR 0051).
 * Servers without reasons meant the typed password on these forms.
 */
async function passwordAttempt<T>(attempt: () => Promise<T>, failure: MessageKey): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (error instanceof ArkvoryHttpError && error.status === 401 && error.reason === undefined)
      throw new UiError(failure);
    throw error;
  }
}
const signInFields = { '/name': accountNameField('login-name'), '/password': 'login-password' };
const registerFields = {
  '/name': accountNameField('register-name'),
  '/password': newPasswordField('register-password'),
};
const passwordFields = {
  '/currentPassword': 'current-password',
  '/newPassword': newPasswordField('own-new-password'),
};

/**
 * While the server checks, the button says so and takes no second press. Whoever corrects a field
 * meanwhile may send the form again at once: the earlier answer is not waited for.
 */
function checking(formId: string, label: MessageKey, action: () => Promise<void>) {
  return async () => {
    const form = element(formId, HTMLFormElement);
    const button = form.querySelector<HTMLButtonElement>('button:not([type="button"])');
    const own = new AbortController();
    const ready = () => {
      if (!button || own.signal.aborted) return;
      own.abort();
      button.disabled = false;
      message(button, label);
    };
    if (button) {
      button.disabled = true;
      message(button, 'signInChecking');
      form.addEventListener('input', ready, { signal: own.signal });
    }
    try {
      await action();
    } finally {
      ready();
    }
  };
}

/** Restricted screens appear once management, backup and role-following screens are known. */
async function connectManagement(ctx: AuthConsoleContext, signed: Promise<void>): Promise<void> {
  await Promise.all([ctx.management.connect(), ctx.backups.connect(), signed]);
}

function signedOut(ctx: AuthConsoleContext) {
  ctx.downloads.reset();
  // Nothing goes on under the credential of whoever signs in next.
  ctx.getStopSignal()?.abort();
  ctx.token.value = '';
  ctx.userTokens.hide();
  ctx.setRepositoryEdited(false);
  ctx.repositoryOptions.replaceChildren();
  ctx.clearCatalog();
  ctx.resetHistory();
  ctx.session('none');
}

function showSignIn() {
  element('register', HTMLFormElement).hidden = true;
  element('login', HTMLFormElement).hidden = false;
  element('login-name', HTMLInputElement).focus();
}

export function installAuthConsole(ctx: AuthConsoleContext) {
  const handleAuthSession = createAuthSessionHandler(ctx);
  bindPasswordForms(ctx, handleAuthSession);
  // Before routing starts: the code leaves the address before any route reads it.
  bindOwnerSetup(ctx.client, ctx.nextGeneration, handleAuthSession, takeSetupCode());
  bindSessionLifecycle(ctx);
  const controls = {
    toggle: element('toggle-register', HTMLButtonElement),
    register: element('register', HTMLFormElement),
    login: element('login', HTMLFormElement),
  };
  applyRegistrationOption(false, controls);
  void registrationEnabled(() => ctx.client.authOptions()).then((enabled) => {
    applyRegistrationOption(enabled, controls);
  });
  return {
    /** Ends an expired or revoked password session locally and offers the sign-in form. */
    expire(error: unknown) {
      // Wording depends on the session credential, so it is chosen before signing out.
      const key = errorKey(error);
      ctx.nextGeneration();
      signedOut(ctx);
      showSignIn();
      showFailure(ctx.output, error, key);
    },
  };
}

function createAuthSessionHandler(ctx: AuthConsoleContext): AuthHandler {
  const { client, token, repository, repositoryOptions, output, apiBaseUrl } = ctx;
  return async (session, generation, successKey) => {
    if (generation !== ctx.getGeneration()) {
      await new ArkvoryClient(apiBaseUrl, () => session.token).logout().catch(() => undefined);
      return;
    }
    ctx.downloads.reset();
    token.value = session.token;
    ctx.clearCatalog();
    const [me, readable] = await Promise.all([client.me(), readableRepositories(client)]);
    if (generation !== ctx.getGeneration()) return;
    ctx.session('session');
    ctx.account({ ...session.account, credential: 'session' });
    const hasRepository = offerRepositoryOptions(
      readable,
      repository,
      repositoryOptions,
      ctx.isRepositoryEdited(),
    );
    const managed = connectManagement(ctx, ctx.updates.connect(me.administrator));
    element('change-password', HTMLFormElement).hidden = false;
    ctx.userTokens.show();
    void ctx.userTokens.refresh();
    if (me.administrator) ctx.administration.show();
    await showFirstScreen(ctx, hasRepository, me.administrator);
    if (generation !== ctx.getGeneration()) return;
    if (successKey === 'accountRegistered') feedback(output, successKey, {}, 'success');
    else if (hasRepository) quietFeedback(output, successKey, { name: session.account.name });
    await ctx.routes.restore(managed);
  };
}

/**
 * Everyone starts with the files. Without a readable repository an administrator starts where
 * access is given, and anybody else reads whom to ask.
 */
async function showFirstScreen(
  ctx: AuthConsoleContext,
  hasRepository: boolean,
  administrator: boolean,
) {
  const linked = ctx.routes.pending();
  if (hasRepository) {
    if (!linked) showView('catalog');
    await ctx.list();
  } else if (administrator) {
    if (!linked) openView('administration');
  } else {
    if (!linked) showView('catalog');
    feedback(ctx.output, 'noRepositoryAccess', {}, 'error');
  }
}

function bindSessionLifecycle(ctx: AuthConsoleContext): void {
  const { client, token, repository, repositoryOptions, output, run } = ctx;
  element('connect', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    const generation = ctx.nextGeneration();
    const connect = async () => {
      const [me, readable] = await Promise.all([client.me(), readableRepositories(client)]);
      if (generation !== ctx.getGeneration()) return;
      // Password and token management need an interactive session, not a pasted token.
      const session = me.credential === 'session';
      ctx.session(session ? 'session' : 'key');
      ctx.account({ name: undefined, ...me });
      if (me.administrator) ctx.administration.show();
      const managed = connectManagement(ctx, ctx.updates.connect(me.administrator));
      element('change-password', HTMLFormElement).hidden = !session;
      if (session) {
        ctx.userTokens.show();
        void ctx.userTokens.refresh();
      } else ctx.userTokens.hide();
      const hasRepository = offerRepositoryOptions(
        readable,
        repository,
        repositoryOptions,
        ctx.isRepositoryEdited(),
      );
      await showFirstScreen(ctx, hasRepository, me.administrator);
      if (generation === ctx.getGeneration()) await ctx.routes.restore(managed);
    };
    run(checking('connect', 'connect', connect));
  };

  element('change-password', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    const generation = ctx.getGeneration();
    run(
      withFieldErrors(passwordFields, async () => {
        const current = element('current-password', HTMLInputElement);
        const next = element('own-new-password', HTMLInputElement);
        await passwordAttempt(
          () => client.changePassword(current.value, next.value),
          'currentPasswordWrong',
        );
        if (generation !== ctx.getGeneration()) return;
        ctx.nextGeneration();
        current.value = '';
        next.value = '';
        signedOut(ctx);
        feedback(output, 'passwordChangedSignIn', {}, 'success');
      }),
    );
  };

  element('logout', HTMLButtonElement).onclick = () => {
    ctx.downloads.reset();
    ctx.getStopSignal()?.abort();
    const generation = ctx.nextGeneration();
    run(async () => {
      try {
        if (token.value) await client.logout();
      } finally {
        if (generation === ctx.getGeneration()) {
          signedOut(ctx);
          feedback(output, 'disconnected');
        }
      }
    });
  };
}

function bindPasswordForms(ctx: AuthConsoleContext, handleAuthSession: AuthHandler): void {
  const { client, run } = ctx;
  element('toggle-register', HTMLButtonElement).onclick = () => {
    element('login', HTMLFormElement).hidden = true;
    element('register', HTMLFormElement).hidden = false;
    element('register-name', HTMLInputElement).focus();
  };
  element('toggle-login', HTMLButtonElement).onclick = showSignIn;

  element('login', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    const generation = ctx.nextGeneration();
    const signIn = withFieldErrors(signInFields, async () => {
      const name = element('login-name', HTMLInputElement).value;
      const pwd = element('login-password', HTMLInputElement);
      const session = await passwordAttempt(() => client.login(name, pwd.value), 'signInFailed');
      pwd.value = '';
      await handleAuthSession(session, generation, 'signedIn');
    });
    run(checking('login', 'signIn', signIn));
  };

  element('register', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    const generation = ctx.nextGeneration();
    const register = withFieldErrors(registerFields, async () => {
      const name = element('register-name', HTMLInputElement).value;
      const pwd = element('register-password', HTMLInputElement);
      const session = await client.register(name, pwd.value);
      pwd.value = '';
      await handleAuthSession(session, generation, 'accountRegistered');
    });
    run(checking('register', 'registerAccount', register));
  };
}
