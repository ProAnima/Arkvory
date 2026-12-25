import type { AccountResponse, GroupResponse } from '@proanima/arkvory-contracts';
import type { AccessState } from './admin-dialogs.js';
import { element } from './dom.js';
import { message } from './i18n.js';
import type { MessageKey } from './messages.js';

/** Shows the table or its empty hint, never both. */
export function tableState(rows: HTMLTableSectionElement) {
  const empty = element(`${rows.id}-empty`, HTMLParagraphElement);
  empty.hidden = rows.rows.length > 0;
  const table = rows.closest<HTMLElement>('.table');
  if (table) table.hidden = !empty.hidden;
}

function cell(text?: string, key?: MessageKey) {
  const result = document.createElement('td');
  if (text) result.textContent = text;
  else if (key) message(result, key);
  return result;
}

function nameCell(prefix: string, { id, name }: { readonly id: string; readonly name: string }) {
  const result = cell(name);
  result.id = `${prefix}-${id}`;
  return result;
}

/** The last cell of a row: one button that opens everything about it. */
function manage(name: HTMLElement, open: () => void) {
  const result = document.createElement('td');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary small';
  message(button, 'accessManage');
  button.setAttribute('aria-describedby', name.id);
  button.onclick = open;
  result.append(button);
  return result;
}

/** The groups an account reaches files through. An administrator needs them just the same. */
function reach(account: AccountResponse, groups: readonly GroupResponse[]) {
  const names = groups
    .filter(({ members }) => members.includes(account.id))
    .map(({ name }) => name)
    .join(', ');
  if (!account.administrator) return cell(names, 'accessNone');
  const role = document.createElement('span');
  role.className = 'badge';
  message(role, 'administrator');
  const result = cell(names || undefined);
  result.prepend(role, ' ');
  return result;
}

export function renderUsers(
  rows: HTMLTableSectionElement,
  { accounts, groups }: AccessState,
  open: (account: AccountResponse) => void,
) {
  rows.replaceChildren(
    ...accounts.map((account) => {
      const row = document.createElement('tr');
      const name = nameCell('person', account);
      // Active is the usual state and says nothing; an account that is off is marked.
      if (!account.enabled) {
        const off = document.createElement('span');
        off.className = 'badge';
        message(off, 'disabled');
        name.append(' ', off);
      }
      row.append(
        name,
        reach(account, groups),
        manage(name, () => {
          open(account);
        }),
      );
      return row;
    }),
  );
}

export function renderGroups(
  rows: HTMLTableSectionElement,
  { accounts, groups }: AccessState,
  open: (group: GroupResponse) => void,
) {
  rows.replaceChildren(
    ...groups.map((group) => {
      const row = document.createElement('tr');
      const name = nameCell('group', group);
      const members = group.members
        .map((id) => accounts.find((account) => account.id === id)?.name ?? id)
        .join(', ');
      const grants = group.grants.length
        ? document.createElement('td')
        : cell(undefined, 'accessNone');
      for (const grant of group.grants) {
        const line = document.createElement('div');
        const repository = document.createElement('span');
        message(repository, 'grantRepository', { repository: grant.repository });
        const access = document.createElement('span');
        message(access, grant.access);
        line.append(repository, ' ', access);
        grants.append(line);
      }
      row.append(
        name,
        cell(members, 'accessNobody'),
        grants,
        manage(name, () => {
          open(group);
        }),
      );
      return row;
    }),
  );
}
