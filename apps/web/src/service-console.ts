import { requestCurrent } from './management-task.js';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { ServiceAccountResponse } from '@proanima/arkvory-contracts';
import { BindingsEditor } from './bindings-editor.js';
import { command, disclosure, field, helpText, node, submit } from './management-dom.js';
import { emptyVisual } from './product-sign.js';
import { ManagementTask } from './management-task.js';
import type { ManagementDialogs } from './management-dialogs.js';
import type { ServiceAuthority } from './service-authority.js';
import { ServiceAudit } from './service-audit.js';
import { ServiceKeys } from './service-keys.js';
import { message } from './i18n.js';
import { element } from './dom.js';
import { tile } from './file-kind.js';
import { feedback } from './feedback.js';

export class ServiceConsole {
  private readonly task: ManagementTask;
  private readonly list = node('div', undefined, 'management-stack');
  /** The list and creation; an open account takes their place until "All accounts". */
  private readonly overview = node('div', undefined, 'management-stack');
  private readonly selected = node('section', undefined, 'management-stack');
  private readonly title = node('h3');
  private readonly state = node('p', undefined, 'hint');
  private readonly off = node('span', 'disabled', 'badge');
  private readonly policy = new BindingsEditor();
  private readonly policyControls = node('fieldset', undefined, 'management-stack');
  private readonly toggle = command('serviceDisable', () => {
    this.changeEnabled();
  });
  private readonly next = command('managementMore', () => {
    this.task.run((signal) => this.load(signal, this.cursor ?? undefined));
  });
  private readonly keys: ServiceKeys;
  private readonly audit: ServiceAudit;
  private account: ServiceAccountResponse | undefined;
  private cursor: string | null = null;
  constructor(
    private readonly client: ArkvoryClient,
    controls: HTMLFieldSetElement,
    output: HTMLOutputElement,
    private readonly authority: ServiceAuthority,
    private readonly dialogs: ManagementDialogs,
  ) {
    this.task = new ManagementTask(controls, output);
    this.keys = new ServiceKeys(client, this.task, authority, dialogs);
    this.audit = new ServiceAudit(client, this.task);
    this.selected.hidden = true;
    this.selected.id = 'service-selected';
    this.list.id = 'service-account-list';
    const create = this.createForm();
    const actions = node('div', undefined, 'management-actions service-toolbar');
    actions.append(
      command('managementReload', () => {
        this.reload();
      }),
      this.next,
      create.open,
    );
    this.next.hidden = true;
    const heading = node('div', undefined, 'service-heading');
    heading.append(
      command(
        'serviceBack',
        () => {
          this.back();
        },
        'ghost',
      ),
      this.title,
      this.off,
      this.toggle,
      command('serviceRefresh', () => {
        this.refreshSelected();
      }),
    );
    this.selected.append(heading, this.keys.root);
    this.installPolicy();
    this.selected.append(this.audit.root, this.state);
    this.overview.append(actions, create.form, this.list);
    controls.replaceChildren(this.overview, this.selected);
    if (!authority.bootstrap) this.overview.prepend(node('p', 'serviceDelegated', 'hint'));
    if (authority.delegations.length) {
      const own = disclosure('delegationOwn');
      for (const grant of authority.delegations) {
        const row = node('p');
        message(row, 'delegationGrantLine', {
          target: grant.targetAccountId,
          actions: grant.actions.join(', '),
        });
        own.append(row, node('span', grant.enabled ? 'enabled' : 'disabled'));
      }
      this.overview.append(own);
    }
  }
  clear() {
    this.task.clear();
    this.dialogs.clear();
    this.account = undefined;
    this.keys.clear();
    this.audit.clear();
    this.selected.hidden = true;
    this.overview.hidden = false;
    this.list.replaceChildren();
  }
  reload() {
    this.task.run((signal) => this.load(signal));
  }
  /** Back to the list, with the focus on the account that was open. */
  private back() {
    const id = this.account?.id;
    this.account = undefined;
    this.keys.clear();
    this.audit.clear();
    this.selected.hidden = true;
    this.overview.hidden = false;
    this.list.querySelector<HTMLButtonElement>(`[data-account-id="${id ?? ''}"] button`)?.focus();
  }
  /** The main action of the page opens the form in its place; the form closes itself. */
  private createForm() {
    const form = node('form', undefined, 'management-stack service-create'),
      name = field('service-create-name', 'serviceName'),
      bindings = new BindingsEditor();
    const show = (visible: boolean) => {
      form.hidden = !visible;
      open.hidden = visible;
      if (!visible) return;
      form.reset();
      // The usual account works with the repository on the screen and reads it.
      bindings.suggest(element('repository', HTMLInputElement).value);
      name.input.focus();
    };
    const open = command(
      'serviceCreate',
      () => {
        show(true);
      },
      'primary',
    );
    open.id = 'service-create-open';
    form.id = 'service-create-form';
    form.hidden = true;
    name.input.required = true;
    name.input.pattern = '[a-zA-Z0-9_.-]{3,64}';
    const actions = node('div', undefined, 'management-actions');
    actions.append(
      submit('serviceCreate'),
      command('confirmCancel', () => {
        show(false);
        open.focus();
      }),
    );
    const rights = node('div', undefined, 'inline');
    rights.append(
      node('h4', 'servicePolicy'),
      helpText('servicePolicyHint', 'servicePolicyHelpLabel'),
    );
    form.append(name.label, rights, bindings.root, actions);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.task.run(async (signal) => {
        const result = await this.client.createServiceAccount(
          name.input.value.trim(),
          bindings.read(),
          signal,
        );
        if (!requestCurrent(signal)) return;
        show(false);
        await this.load(signal);
        if (!requestCurrent(signal)) return;
        await this.open(result, signal);
        // An account without a key does nothing: the next step is on the screen already.
        if (requestCurrent(signal)) this.keys.start(result.name);
      });
    };
    if (!this.authority.bootstrap || !this.authority.writable) open.hidden = true;
    return { open, form };
  }
  private installPolicy() {
    const form = node('form', undefined, 'management-stack');
    form.id = 'service-policy-form';
    this.policyControls.append(this.policy.root, submit('servicePolicySave'));
    form.append(this.policyControls);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.task.run(async (signal) => {
        if (!this.account) return;
        const updated = await this.client.setServicePolicy(
          this.account.id,
          this.account.revision,
          this.policy.read(),
          signal,
        );
        if (!requestCurrent(signal)) return;
        await this.open(updated, signal);
        if (requestCurrent(signal)) feedback(this.task.status, 'managementSaved', {}, 'success');
      });
    };
    const details = disclosure('servicePolicy');
    details.append(helpText('servicePolicyHint', 'servicePolicyHelpLabel'), form);
    this.selected.append(details);
  }
  private async load(signal: AbortSignal, after?: string) {
    const result = await this.client.serviceAccounts(after, signal);
    if (!requestCurrent(signal)) return;
    this.cursor = result.next;
    this.next.hidden = !result.next;
    this.list.replaceChildren();
    for (const account of result.items) {
      const row = node('article', undefined, 'management-account row-link');
      const name = node('strong');
      name.textContent = account.name;
      const open = command(
        'accessManage',
        () => {
          this.task.run((current) => this.open(account, current));
        },
        'secondary small row-cover',
      );
      row.dataset['accountId'] = account.id;
      name.id = `service-${account.id}`;
      open.setAttribute('aria-describedby', name.id);
      const off = node('span', 'disabled', 'badge');
      off.dataset['tone'] = 'idle';
      row.append(tile('secret'), name, ...(account.enabled ? [] : [off]), open);
      this.list.append(row);
    }
    // The file-based owner key administers access but is not itself a service account.
    if (!result.items.length) {
      if (this.authority.bootstrap && this.authority.writable) {
        const empty = node('div', undefined, 'empty-state compact-empty');
        empty.append(
          emptyVisual(),
          node('h3', 'serviceEmpty'),
          helpText('serviceEmptyOwner', 'serviceOwnerKeyHelpLabel'),
        );
        this.list.append(empty);
      } else this.list.append(node('p', 'serviceEmptyDelegated', 'hint'));
    }
  }
  private async open(account: ServiceAccountResponse, signal: AbortSignal) {
    this.account = account;
    this.title.textContent = account.name;
    this.title.tabIndex = -1;
    this.selected.hidden = false;
    this.overview.hidden = true;
    this.off.hidden = account.enabled;
    this.title.focus();
    message(this.state, 'managementAccountInfo', { id: account.id, revision: account.revision });
    message(this.toggle, account.enabled ? 'serviceDisable' : 'serviceEnable');
    this.toggle.hidden =
      !this.authority.allows(account.id, 'service-account.manage') ||
      !this.authority.covers(account.id, account.bindings);
    this.policy.set(account.bindings);
    this.policyControls.disabled =
      !this.authority.allows(account.id, 'policy.manage') ||
      !this.authority.covers(account.id, account.bindings);
    this.audit.open(account.id, this.authority.allows(account.id, 'service-audit.read'));
    await this.keys.open(account, signal);
  }
  private refreshSelected() {
    this.task.run(async (signal) => {
      if (!this.account) return;
      const account = this.authority.allows(this.account.id, 'service-account.read')
        ? await this.client.serviceAccount(this.account.id, signal)
        : await this.client.servicePolicy(this.account.id, signal);
      if (requestCurrent(signal)) await this.open(account, signal);
    });
  }
  private changeEnabled() {
    this.task.run(async (signal) => {
      if (!this.account) return;
      const account = this.account;
      if (
        account.enabled &&
        !(await this.dialogs.confirm(account.name, 'serviceDisableHint', signal))
      )
        return;
      if (!requestCurrent(signal)) return;
      const updated = await this.client.updateServiceAccount(
        account.id,
        account.revision,
        !account.enabled,
        signal,
      );
      if (!requestCurrent(signal)) return;
      await this.load(signal);
      if (requestCurrent(signal)) await this.open(updated, signal);
    });
  }
}
