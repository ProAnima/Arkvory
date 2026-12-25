import type { AccountResponse, GroupResponse } from '@proanima/arkvory-contracts';
import type { AccessState } from './admin-dialogs.js';
import { element } from './dom.js';
import { tile } from './file-kind.js';
import { message } from './i18n.js';
import type { MessageKey } from './messages.js';
import { tag, tagLine } from './tags.js';

/** Shows the table or its empty hint, never both. */
export function tableState(rows: HTMLTableSectionElement) {
  const empty = element(`${rows.id}-empty`, HTMLParagraphElement);
  empty.hidden = rows.rows.length > 0;
  const table = rows.closest<HTMLElement>('.table');
  if (table) table.hidden = !empty.hidden;
}

/** Nothing was read yet: neither rows nor the words of an empty list, which would be a guess. */
export function tableUnknown(rows: HTMLTableSectionElement) {
  rows.replaceChildren();
  element(`${rows.id}-empty`, HTMLParagraphElement).hidden = true;
}

function cell(text?: string, key?: MessageKey) {
  const result = document.createElement('td');
  if (text) result.textContent = text;
  else if (key) message(result, key);
  return result;
}

/** A person has the first letter of the name, a group its icon; the name follows in words. */
function nameCell(
  prefix: string,
  { id, name }: { readonly id: string; readonly name: string },
  mark: HTMLElement,
) {
  const result = document.createElement('td');
  const main = document.createElement('div');
  main.className = 'with-tile';
  const words = document.createElement('span');
  words.id = `${prefix}-${id}`;
  words.textContent = name;
  // What is said about the name follows it, and goes under it when the name is long.
  const about = document.createElement('div');
  about.className = 'name-line';
  about.append(words);
  main.append(mark, about);
  result.append(main);
  return { cell: result, main: about, words };
}

function avatar(name: string) {
  const [letter = ''] = name.trim();
  const result = document.createElement('span');
  result.className = 'account-mark';
  result.setAttribute('aria-hidden', 'true');
  result.textContent = letter.toLocaleUpperCase();
  return result;
}

function badge(key: MessageKey, tone: 'info' | 'idle') {
  const result = document.createElement('span');
  result.className = 'badge';
  result.dataset['tone'] = tone;
  message(result, key);
  return result;
}

function tagsCell(tags: readonly Node[], none: MessageKey) {
  const result = tags.length ? document.createElement('td') : cell(undefined, none);
  if (tags.length) result.append(tagLine(...tags));
  return result;
}

/** The last cell of a row: one button that opens everything about it. */
function manage(name: HTMLElement, open: () => void) {
  const result = document.createElement('td');
  const button = document.createElement('button');
  button.type = 'button';
  // One target: a press anywhere on the row opens it.
  button.className = 'secondary small row-cover';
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
    .map(({ name }) => tag(name));
  return tagsCell(
    account.administrator ? [badge('administrator', 'info'), ...names] : names,
    'accessNone',
  );
}

export function renderUsers(
  rows: HTMLTableSectionElement,
  { accounts, groups }: AccessState,
  open: (account: AccountResponse) => void,
) {
  rows.replaceChildren(
    ...accounts.map((account) => {
      const row = document.createElement('tr');
      row.className = 'row-link';
      const name = nameCell('person', account, avatar(account.name));
      // Active is the usual state and says nothing; an account that is off is marked.
      if (!account.enabled) name.main.append(badge('disabled', 'idle'));
      row.append(
        name.cell,
        reach(account, groups),
        manage(name.words, () => {
          open(account);
        }),
      );
      return row;
    }),
  );
}

/** What a group may do in one repository, as one tag: the repository, then the access. */
function grantTag({ repository, access }: GroupResponse['grants'][number]) {
  const result = tag('');
  // The words around the name are of this language, so the tag reads in its direction.
  result.removeAttribute('dir');
  const where = document.createElement('b');
  message(where, 'grantRepository', { repository });
  const what = document.createElement('span');
  message(what, access);
  result.append(where, ' ', what);
  return result;
}

export function renderGroups(
  rows: HTMLTableSectionElement,
  { accounts, groups }: AccessState,
  open: (group: GroupResponse) => void,
) {
  rows.replaceChildren(
    ...groups.map((group) => {
      const row = document.createElement('tr');
      row.className = 'row-link';
      const name = nameCell('group', group, tile('shield'));
      const members = group.members.map((id) =>
        tag(accounts.find((account) => account.id === id)?.name ?? id),
      );
      row.append(
        name.cell,
        tagsCell(members, 'accessNobody'),
        tagsCell(group.grants.map(grantTag), 'accessNone'),
        manage(name.words, () => {
          open(group);
        }),
      );
      return row;
    }),
  );
}
