import { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { OperationDescriptor } from '@proanima/arkvory-contracts';
import { element } from './dom.js';
import { clearMessage, message } from './i18n.js';
import { feedback, showFailure } from './feedback.js';
import { onViewOpen } from './shell.js';
import { tag } from './tags.js';

function labelledValue(label: 'helpRetry' | 'helpActions', value: string) {
  const line = document.createElement('p');
  const caption = document.createElement('strong');
  const content = document.createElement('span');
  message(caption, label);
  content.textContent = value;
  line.append(caption, ' ', content);
  return line;
}

/** The API help changes its hint with the connection instead of asking to sign in again. */
export function showGuideConnection(connected: boolean) {
  message(element('help-hint', HTMLParagraphElement), connected ? 'helpHintConnected' : 'helpHint');
  // Signed in, the first steps start with the files.
  element('welcome-access', HTMLElement).hidden = connected;
}

/** A path may break after a slash and nowhere else. */
function pathLine(path: string) {
  const line = document.createElement('code');
  for (const [index, part] of path.split('/').entries()) {
    if (index) line.append('/', document.createElement('wbr'));
    line.append(part);
  }
  return line;
}

const METHODS = ['get', 'head', 'post', 'put', 'patch', 'delete'];
/** By address, and for one address reading comes before writing. */
function byAddress(a: OperationDescriptor, b: OperationDescriptor) {
  const rank = ({ method }: OperationDescriptor) => METHODS.indexOf(method.toLowerCase());
  return a.path < b.path ? -1 : a.path > b.path ? 1 : rank(a) - rank(b);
}

/** What the operations are about: the first part of the address after the version. */
const subject = (path: string) => /^\/api\/v\d+\/[^/]+/.exec(path)?.[0] ?? path;

/** A whole API is too long to read: its parts are closed and say how much they hold. */
function operationGroups(operations: readonly OperationDescriptor[]) {
  const groups = new Map<string, OperationDescriptor[]>();
  for (const operation of operations) {
    const name = subject(operation.path);
    const group = groups.get(name) ?? [];
    group.push(operation);
    groups.set(name, group);
  }
  return [...groups].map(([name, items]) => {
    const group = document.createElement('details');
    group.className = 'guide-group';
    const summary = document.createElement('summary');
    summary.append(pathLine(name), ' ', tag(String(items.length)));
    group.append(summary, ...items.map(operationCard));
    return group;
  });
}

function operationCard(operation: OperationDescriptor) {
  const card = document.createElement('details');
  card.className = 'guide-operation';
  const summary = document.createElement('summary');
  const method = tag(operation.method.toUpperCase());
  method.classList.add('pa-tag--mono');
  summary.append(method, ' ', pathLine(operation.path));
  const description = document.createElement('p');
  description.textContent = operation.summary;
  const identity = document.createElement('code');
  message(identity, 'helpOperationIdentity', {
    id: operation.operationId,
    surface: operation.surface,
    visibility: operation.visibility,
  });
  const retry = labelledValue('helpRetry', operation.retry);
  const actions = labelledValue('helpActions', operation.requiredActions.join(', ') || '—');
  card.append(summary, description, identity, retry, actions);
  return card;
}

export function initializeGuides() {
  const token = element('token', HTMLInputElement);
  const repository = element('repository', HTMLInputElement);
  const base =
    document.querySelector<HTMLMetaElement>('meta[name="arkvory-api-base-url"]')?.content.trim() ||
    location.origin;
  const client = new ArkvoryClient(base, () => token.value);
  const list = element('help-operations', HTMLDivElement);
  const search = element('help-search', HTMLInputElement);
  const status = element('help-status', HTMLOutputElement);
  const load = element('help-load', HTMLButtonElement);
  let operations: readonly OperationDescriptor[] = [];
  let generation = 0;
  let pending: AbortController | undefined;
  /** The page asks for the operations by itself, once for every sign-in and repository. */
  let asked = false;
  const reset = () => {
    generation++;
    pending?.abort();
    asked = false;
    operations = [];
    list.replaceChildren();
    clearMessage(status);
    load.disabled = false;
  };
  const render = () => {
    const query = search.value.trim().toLowerCase();
    const found = operations.filter((item) =>
      [item.method, item.path, item.operationId, item.summary, item.surface]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
    list.replaceChildren(...(query ? found.map(operationCard) : operationGroups(found)));
    if (!found.length) {
      const empty = document.createElement('p');
      message(empty, 'helpEmpty');
      list.append(empty);
    }
  };
  search.addEventListener('input', () => {
    if (asked) render();
    else load.click();
  });
  load.onclick = () => {
    reset();
    asked = true;
    const current = generation;
    const controller = new AbortController();
    pending = controller;
    load.disabled = true;
    void (async () => {
      const result: OperationDescriptor[] = [];
      let after: string | undefined;
      do {
        const page = await client.operations(
          { repository: repository.value, limit: 100, ...(after ? { after } : {}) },
          controller.signal,
        );
        if (current !== generation) return;
        result.push(...page.items);
        if (result.length > 2000 || (page.next && after && page.next <= after))
          throw new Error('Invalid operation pagination');
        after = page.next ?? undefined;
      } while (after);
      operations = result.sort(byAddress);
      render();
      feedback(status, 'helpLoaded', { count: result.length });
    })()
      .catch((error: unknown) => {
        if (current === generation) showFailure(status, error);
      })
      .finally(() => {
        if (current === generation) load.disabled = false;
      });
  };
  onViewOpen('help', () => {
    if (token.value && !asked) load.click();
  });
  for (const input of [token, repository]) input.addEventListener('input', reset);
  for (const id of ['connect', 'login', 'change-password'])
    element(id, HTMLFormElement).addEventListener('submit', reset, true);
  element('logout', HTMLButtonElement).addEventListener('click', reset, true);
  for (const id of ['welcome-sign-in', 'sign-in-open'])
    element(id, HTMLButtonElement).addEventListener('click', () => {
      element('register', HTMLFormElement).hidden = true;
      element('login', HTMLFormElement).hidden = false;
    });
}
