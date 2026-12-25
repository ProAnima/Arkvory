import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { AccessDialogs, changeIn, installDialog, onSubmit } from './admin-dialogs.js';
import type { AccessState, Run } from './admin-dialogs.js';
import { fillAccessChoices, giveAccess, readAccessChoice } from './admin-person.js';
import { renderGroups, renderUsers, tableState } from './admin-tables.js';
import { dismissConfirmation } from './confirm-dialog.js';
import { element } from './dom.js';
import { feedback } from './feedback.js';
import { accountNameField, newPasswordField } from './field-errors.js';
import { clearMessage } from './i18n.js';
import { onViewOpen } from './shell.js';

const value = (id: string) => element(id, HTMLInputElement).value;

/** The repositories this person may read, and the one the console works with now. */
function knownRepositories() {
  const list = element('repository-options', HTMLDataListElement);
  const names = [...list.options].map((option) => option.value);
  return [...new Set([...names, value('repository')])].filter(Boolean);
}

/** What the windows for something new share with the page. */
interface AccessPage {
  readonly client: ArkvoryClient;
  readonly run: Run;
  readonly status: HTMLOutputElement;
  readonly state: () => AccessState;
  readonly refresh: () => Promise<void>;
  /** Whether the person who is signed in now is still there when the returned check is asked. */
  readonly session: () => () => boolean;
}

export function installAdministration(client: ArkvoryClient, run: Run) {
  const nav = element('admin-nav', HTMLButtonElement);
  const rows = element('group-rows', HTMLTableSectionElement);
  const userRows = element('user-rows', HTMLTableSectionElement);
  const status = element('status', HTMLOutputElement);
  let state: AccessState = { accounts: [], groups: [] };
  let generation = 0;
  let people = 0;
  const panel = element('administration-panel', HTMLElement);
  const refresh = async () => {
    const current = ++generation;
    panel.setAttribute('aria-busy', 'true');
    const [accounts, groups] = await Promise.all([client.users(), client.accessGroups()]).finally(
      () => {
        if (current === generation) panel.removeAttribute('aria-busy');
      },
    );
    if (current !== generation) return;
    state = { accounts, groups };
    renderUsers(userRows, state, (account) => {
      dialogs.openPerson(account);
    });
    renderGroups(rows, state, (group) => {
      dialogs.openGroup(group.id);
    });
    tableState(userRows);
    tableState(rows);
    dialogs.update(state);
  };
  const dialogs = new AccessDialogs(client, run, refresh);
  const page: AccessPage = {
    client,
    run,
    status,
    state: () => state,
    refresh,
    session: () => {
      const person = people;
      return () => person === people;
    },
  };
  const newPerson = installNewPerson(page);
  const newGroup = installNewGroup(page, (id) => {
    dialogs.openGroup(id);
  });
  onViewOpen('administration', () => {
    run(refresh);
  });
  return {
    clear: () => {
      generation++;
      panel.removeAttribute('aria-busy');
      people++;
      dismissConfirmation();
      nav.hidden = true;
      state = { accounts: [], groups: [] };
      rows.replaceChildren();
      userRows.replaceChildren();
      dialogs.clear();
      newPerson.close();
      newGroup.close();
    },
    refresh,
    show: () => {
      nav.hidden = false;
    },
  };
}

/** A failure that arrives after signing out concerns nobody who is on the page now. */
const forPerson = (current: () => boolean, action: () => Promise<void>) => async () => {
  try {
    await action();
  } catch (error) {
    if (current()) throw error;
  }
};

/** A window with a form that always opens empty. */
function formDialog(name: string, form: string, output: string, open?: () => void) {
  const dialog = installDialog(name);
  const status = element(output, HTMLOutputElement);
  let opening = 0;
  dialog.addEventListener('close', () => {
    opening++;
    element(form, HTMLFormElement).reset();
    clearMessage(status);
  });
  element(`${name}-open`, HTMLButtonElement).onclick = () => {
    clearMessage(status);
    open?.();
    dialog.showModal();
  };
  return {
    dialog,
    status,
    /** Closes the window as it is open now, not one opened anew while an answer was on its way. */
    closer: () => {
      const own = opening;
      return () => {
        if (own === opening) dialog.close();
      };
    },
  };
}

/** Name, password and access in one form: the account, its group and the rights follow. */
function installNewPerson({ client, run, status: page, state, refresh, session }: AccessPage) {
  const { dialog, status, closer } = formDialog('user-dialog', 'create-user', 'user-status', () => {
    fillAccessChoices(state().groups, knownRepositories());
  });
  onSubmit('create-user', async () => {
    const name = value('new-user-name');
    const choice = readAccessChoice(element('new-user-access', HTMLSelectElement).value);
    if (!choice) return;
    const current = session();
    const close = closer();
    const create = async () => {
      const administrator = choice.kind === 'administrator';
      const account = await client.createUser(name, value('new-user-password'), administrator);
      const given = await giveAccess(client, state().groups, account, choice, current).then(
        () => true,
        () => false,
      );
      if (!current()) return;
      close();
      // The account exists already: a second try of the whole form would only say so.
      if (given) feedback(page, 'userCreated', { name }, 'success');
      else feedback(page, 'userCreatedNoAccess', { name }, 'error');
      // The window is closed by now: a failure to read the tables again belongs on the page.
      run(refresh);
    };
    await changeIn(run, status, forPerson(current, create), undefined, {
      '/name': accountNameField('new-user-name'),
      '/password': newPasswordField('new-user-password'),
    });
  });
  return dialog;
}

/** A new group opens at once: who is in it and what it may do are the next questions. */
function installNewGroup(
  { client, run, refresh, session }: AccessPage,
  open: (id: string) => void,
) {
  const { dialog, status, closer } = formDialog(
    'new-group-dialog',
    'create-group',
    'new-group-status',
  );
  onSubmit('create-group', async () => {
    const current = session();
    const close = closer();
    const create = async () => {
      const group = await client.createAccessGroup(value('new-group-name'));
      if (!current()) return;
      close();
      run(async () => {
        await refresh();
        if (current()) open(group.id);
      });
    };
    await changeIn(run, status, forPerson(current, create), undefined, {
      '/name': 'new-group-name',
    });
  });
  return dialog;
}
