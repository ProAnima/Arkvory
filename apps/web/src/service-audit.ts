import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { dateMessage, message } from './i18n.js';
import { command, disclosure, node } from './management-dom.js';
import { requestCurrent, type ManagementTask } from './management-task.js';

/** The journal of one service account, read a page at a time and only when someone asks. */
export class ServiceAudit {
  readonly root = disclosure('serviceAudit');
  private readonly rows = node('div', undefined, 'management-stack');
  private readonly more = command('managementMore', () => {
    this.task.run((signal) => this.load(signal, this.cursor));
  });
  private account: string | undefined;
  private cursor = '0';
  constructor(
    private readonly client: ArkvoryClient,
    private readonly task: ManagementTask,
  ) {
    this.root.append(
      command('managementReload', () => {
        this.task.run((signal) => this.load(signal));
      }),
      this.rows,
      this.more,
    );
    this.more.disabled = true;
  }
  /** Another account starts with an empty journal; without the right the section is not there. */
  open(account: string, allowed: boolean) {
    this.account = account;
    this.rows.replaceChildren();
    this.cursor = '0';
    this.more.disabled = true;
    this.root.hidden = !allowed;
  }
  clear() {
    this.account = undefined;
  }
  private async load(signal: AbortSignal, after = '0') {
    if (!this.account) return;
    const records = await this.client.serviceAudit(this.account, after, signal);
    if (!requestCurrent(signal)) return;
    this.rows.replaceChildren();
    this.more.disabled = records.length < 100;
    this.cursor = records.at(-1)?.sequence ?? after;
    for (const record of records) {
      const row = node('div', undefined, 'binding-row'),
        time = node('time'),
        detail = node('p');
      dateMessage(time, record.occurredAt);
      message(detail, 'serviceAuditLine', {
        action: record.action,
        actor: record.actor,
        key: record.keyId ?? '—',
      });
      row.append(time, detail);
      this.rows.append(row);
    }
    if (!records.length) this.rows.append(node('p', 'serviceAuditEmpty', 'hint'));
  }
}
