import type { AccountResponse, GroupResponse } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { confirmAction } from './confirm-dialog.js';
import { element } from './dom.js';
import { credentialRejected } from './error-keys.js';
import { feedback, showFailure } from './feedback.js';
import { newPasswordField, withFieldErrors } from './field-errors.js';
import type { FieldMap } from './field-errors.js';
import { clearMessage, message } from './i18n.js';
import { command, node } from './management-dom.js';
import type { MessageKey } from './messages.js';
import { guardUnsaved } from './unsaved-dialog.js';

export interface AccessState {
  readonly accounts: readonly AccountResponse[];
  readonly groups: readonly GroupResponse[];
}
export type Run = (action: () => Promise<void>) => void;

/** Sends a form once: its button waits for the answer and then has the focus it had before. */
export function onSubmit(id: string, action: () => Promise<unknown>) {
  const form = element(id, HTMLFormElement);
  const button = form.querySelector<HTMLButtonElement>('button:not([type="button"])');
  let sent = false;
  form.onsubmit = (event) => {
    event.preventDefault();
    if (sent) return;
    sent = true;
    const focused = document.activeElement === button;
    if (button) button.disabled = true;
    void action().finally(() => {
      sent = false;
      if (button) button.disabled = false;
      if (focused && document.activeElement === document.body) button?.focus();
    });
  };
}

/**
 * Runs a change and says in the window itself how it ended; resolves false when it failed. An
 * ended session is the business of the whole page.
 */
export async function changeIn(
  run: Run,
  status: HTMLOutputElement,
  action: () => Promise<void>,
  done?: MessageKey,
  fields: FieldMap = {},
): Promise<boolean> {
  clearMessage(status);
  try {
    await withFieldErrors(fields, action)();
    if (done) feedback(status, done, {}, 'success');
    return true;
  } catch (error) {
    if (credentialRejected(error)) run(() => Promise.reject(error));
    else showFailure(status, error);
    return false;
  }
}

/** Cancel and Done close at once; Escape asks first when something was typed. */
export function installDialog(id: string) {
  const dialog = element(id, HTMLDialogElement);
  guardUnsaved(dialog, () =>
    [...dialog.querySelectorAll<HTMLInputElement>('form input')].some((input) => input.value),
  );
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-close]'))
    button.onclick = () => {
      dialog.close();
    };
  return dialog;
}

/** One line with a switch: a person in a group or a group of a person. */
function switchRow(
  name: string,
  on: boolean,
  change: (on: boolean) => Promise<boolean>,
  note?: MessageKey,
) {
  const row = node('label', undefined, 'pa-row access-row');
  const text = node('span', undefined, 'pa-row-text');
  const title = node('b');
  title.textContent = name;
  text.append(title);
  if (note) text.append(node('span', note));
  const input = node('input', undefined, 'pa-toggle');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.checked = on;
  input.onchange = () => {
    input.disabled = true;
    // The switch shows what the server has: a refused or failed change goes back.
    void change(input.checked).then((changed) => {
      if (!changed) input.checked = !input.checked;
      input.disabled = false;
      input.focus();
    });
  };
  row.append(text, input);
  return row;
}

/** The windows of a person and of a group: everything about one of them in one place. */
export class AccessDialogs {
  private readonly person = installDialog('person-dialog');
  private readonly group = installDialog('group-dialog');
  private readonly personStatus = element('person-status', HTMLOutputElement);
  private readonly groupStatus = element('group-status', HTMLOutputElement);
  private state: AccessState = { accounts: [], groups: [] };
  private personId = '';
  private groupId = '';

  constructor(
    private readonly client: ArkvoryClient,
    private readonly run: Run,
    private readonly refresh: () => Promise<void>,
  ) {
    this.installPerson();
    this.installGroup();
    this.returnFocus(this.person, () => `person-${this.personId}`);
    this.returnFocus(this.group, () => `group-${this.groupId}`);
  }

  /** A change draws the tables anew, and the button that opened the window went with its row. */
  private returnFocus(dialog: HTMLDialogElement, name: () => string) {
    dialog.addEventListener('close', () => {
      const row = document.getElementById(name())?.closest('tr');
      row?.querySelector<HTMLButtonElement>('button')?.focus();
    });
  }

  /**
   * A change, then the tables and this window with what the server has now. Resolves true once the
   * server took the change, even when reading the tables again failed: that failure is shown.
   */
  private async save(
    status: HTMLOutputElement,
    action: () => Promise<unknown>,
    done: MessageKey = 'accessSaved',
    fields: FieldMap = {},
  ) {
    let taken = false;
    const change = async () => {
      await action();
      taken = true;
      await this.refresh();
    };
    await changeIn(this.run, status, change, done, fields);
    return taken;
  }

  /** New data from the server: an open window shows it. */
  update(state: AccessState) {
    this.state = state;
    if (this.person.open) this.renderPerson();
    if (this.group.open) this.renderGroup();
  }

  clear() {
    this.state = { accounts: [], groups: [] };
    for (const dialog of [this.person, this.group]) if (dialog.open) dialog.close();
    for (const id of ['person-groups', 'group-members', 'group-grants'])
      element(id, HTMLElement).replaceChildren();
  }

  openPerson(account: AccountResponse) {
    this.personId = account.id;
    clearMessage(this.personStatus);
    element('reset-password', HTMLFormElement).reset();
    this.renderPerson(true);
    this.person.showModal();
  }

  openGroup(id: string) {
    this.groupId = id;
    clearMessage(this.groupStatus);
    element('group-grant', HTMLFormElement).reset();
    this.renderGroup(true);
    this.group.showModal();
  }

  private installPerson() {
    this.person.addEventListener('close', () => {
      element('reset-password', HTMLFormElement).reset();
    });
    onSubmit('reset-password', async () => {
      const input = element('reset-password-value', HTMLInputElement);
      const change = async () => {
        await this.client.updateUser(this.personId, { password: input.value });
        input.value = '';
      };
      const fields = { '/password': newPasswordField(input.id) };
      await this.save(this.personStatus, change, 'passwordChanged', fields);
    });
    element('person-toggle', HTMLButtonElement).onclick = () => {
      void this.toggleAccount();
    };
  }

  private async toggleAccount() {
    const account = this.account();
    if (!account) return;
    const { id, name, enabled } = account;
    if (enabled && !(await confirmAction('confirmDisableUser', { name }, 'disableUser'))) return;
    await this.save(this.personStatus, () => this.client.updateUser(id, { enabled: !enabled }));
  }

  private installGroup() {
    onSubmit('group-grant', async () => {
      const repository = element('grant-repository', HTMLInputElement);
      const access = element('grant-access', HTMLSelectElement).value;
      if (access !== 'read' && access !== 'write') return;
      await this.save(this.groupStatus, async () => {
        await this.client.setGroupGrant(this.groupId, repository.value.trim(), access);
        repository.value = '';
      });
    });
  }

  private account() {
    return this.state.accounts.find(({ id }) => id === this.personId);
  }

  /** Puts a person into a group or takes them out; false when nothing changed. */
  private async member(
    group: GroupResponse,
    account: AccountResponse,
    present: boolean,
    status: HTMLOutputElement,
  ): Promise<boolean> {
    const question = { user: account.name, group: group.name };
    if (!present && !(await confirmAction('confirmRemoveMember', question, 'removeMember')))
      return false;
    return this.save(status, () => this.client.setGroupMember(group.id, account.id, present));
  }

  private async removeGrant(group: GroupResponse, repository: string) {
    const question = { group: group.name, repository };
    if (!(await confirmAction('confirmRemoveGrant', question, 'removeGrant'))) return;
    const remove = () => this.client.setGroupGrant(group.id, repository, null);
    if (await this.save(this.groupStatus, remove))
      element('grant-repository', HTMLInputElement).focus();
  }

  private renderPerson(opening = false) {
    const account = this.account();
    if (!account) return;
    element('person-title', HTMLElement).textContent = account.name;
    message(
      element('person-role', HTMLElement),
      !account.enabled ? 'disabled' : account.administrator ? 'administrator' : 'accountMember',
    );
    const toggle = element('person-toggle', HTMLButtonElement);
    message(toggle, account.enabled ? 'disableUser' : 'enableUser');
    element('person-groups-empty', HTMLElement).hidden = this.state.groups.length > 0;
    // Only an opening rebuilds the switches: a change made here keeps the focus on its own.
    if (!opening) return;
    element('person-groups', HTMLElement).replaceChildren(
      ...this.state.groups.map((group) =>
        switchRow(group.name, group.members.includes(account.id), (on) =>
          this.member(group, account, on, this.personStatus),
        ),
      ),
    );
  }

  private renderGroup(opening = false) {
    const group = this.state.groups.find(({ id }) => id === this.groupId);
    if (!group) return;
    element('group-title', HTMLElement).textContent = group.name;
    element('group-grants', HTMLElement).replaceChildren(
      ...group.grants.map((grant) => this.grantRow(group, grant)),
    );
    element('group-grants-empty', HTMLElement).hidden = group.grants.length > 0;
    if (!opening) return;
    element('group-members', HTMLElement).replaceChildren(
      ...this.state.accounts.map((account) =>
        switchRow(
          account.name,
          group.members.includes(account.id),
          (on) => this.member(group, account, on, this.groupStatus),
          // The role opens no files, so an administrator is a member like anybody else.
          account.administrator ? 'administrator' : undefined,
        ),
      ),
    );
  }

  private grantRow(group: GroupResponse, grant: GroupResponse['grants'][number]) {
    const row = node('div', undefined, 'pa-row access-row');
    const text = node('span', undefined, 'pa-row-text');
    const title = node('b');
    title.textContent = grant.repository;
    text.append(title, node('span', grant.access));
    const remove = command('removeGrant', () => {
      void this.removeGrant(group, grant.repository);
    });
    title.id = `grant-${String(group.grants.indexOf(grant))}`;
    remove.setAttribute('aria-describedby', title.id);
    row.append(text, remove);
    return row;
  }
}
