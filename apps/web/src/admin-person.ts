import type { AccountResponse, GroupResponse } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { message, t } from './i18n.js';
import type { MessageKey } from './messages.js';

type Access = 'read' | 'write';
/** What a new person gets: a group, a repository, administration, or nothing yet. */
export type AccessChoice =
  | { readonly kind: 'none' | 'administrator' }
  | { readonly kind: 'group'; readonly group: string }
  | { readonly kind: 'repository'; readonly repository: string; readonly access: Access };

const GROUP_NAME_MAX = 64;

/** The group that gives exactly this access and nothing else. */
const groupFor = (groups: readonly GroupResponse[], repository: string, access: Access) =>
  groups.find(
    ({ grants }) =>
      grants.length === 1 && grants[0]?.repository === repository && grants[0].access === access,
  );

/** A free name such as `releases-read`; a repository name may be longer than a group name. */
export function groupNameFor(names: readonly string[], repository: string, access: Access) {
  for (let number = 1; ; number++) {
    const ending = number === 1 ? `-${access}` : `-${access}-${String(number)}`;
    const name = repository.slice(0, GROUP_NAME_MAX - ending.length) + ending;
    if (!names.includes(name)) return name;
  }
}

export function readAccessChoice(value: string): AccessChoice | undefined {
  if (value === 'none' || value === 'administrator') return { kind: value };
  const at = value.indexOf(':');
  const kind = value.slice(0, at),
    name = value.slice(at + 1);
  if (at < 1 || !name) return undefined;
  if (kind === 'group') return { kind, group: name };
  return kind === 'read' || kind === 'write'
    ? { kind: 'repository', repository: name, access: kind }
    : undefined;
}

function option(value: string, key: MessageKey, params: Readonly<Record<string, string>> = {}) {
  const item = document.createElement('option');
  item.value = value;
  message(item, key, params);
  return item;
}

function section(label: MessageKey, items: readonly HTMLOptionElement[]) {
  const group = document.createElement('optgroup');
  group.label = t(label);
  group.append(...items);
  return group;
}

/** Every access a new person can get, in one list; a group that gives the same stands for it. */
export function fillAccessChoices(
  groups: readonly GroupResponse[],
  repositories: readonly string[],
) {
  const list = element('new-user-access', HTMLSelectElement);
  const named = groups.map((group) => {
    const item = document.createElement('option');
    item.value = `group:${group.id}`;
    item.textContent = group.name;
    return item;
  });
  const direct = repositories.flatMap((repository) => [
    ...(groupFor(groups, repository, 'read')
      ? []
      : [option(`read:${repository}`, 'accessReadTo', { repository })]),
    ...(groupFor(groups, repository, 'write')
      ? []
      : [option(`write:${repository}`, 'accessWriteTo', { repository })]),
  ]);
  list.replaceChildren(
    option('', 'accessChoose'),
    ...(named.length ? [section('accessGroups', named)] : []),
    ...(direct.length ? [section('repositories', direct)] : []),
    section('accessOther', [
      option('administrator', 'accessAdministrator'),
      option('none', 'accessNone'),
    ]),
  );
}

/**
 * Gives the new account its access. Rights belong to groups, so a repository chosen directly gets
 * a group of its own, which the next person with the same choice joins. `current` tells whether
 * the page still belongs to whoever asked: after signing out no step is made in another's name.
 */
export async function giveAccess(
  client: ArkvoryClient,
  groups: readonly GroupResponse[],
  account: AccountResponse,
  choice: AccessChoice,
  current: () => boolean,
) {
  if (!current()) return;
  if (choice.kind === 'group') await client.setGroupMember(choice.group, account.id, true);
  if (choice.kind !== 'repository') return;
  const { repository, access } = choice;
  let group = groupFor(groups, repository, access);
  if (!group) {
    const names = groups.map(({ name }) => name);
    group = await client.createAccessGroup(groupNameFor(names, repository, access));
    if (!current()) return;
    await client.setGroupGrant(group.id, repository, access);
    if (!current()) return;
  }
  await client.setGroupMember(group.id, account.id, true);
}
