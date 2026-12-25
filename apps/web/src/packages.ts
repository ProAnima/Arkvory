import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { PackageResponse } from '@proanima/arkvory-contracts';
import type { ConsoleContext } from './application.js';
import { afterTyping, installFilterToggle } from './catalog-filter.js';
import { element } from './dom.js';
import { feedback } from './feedback.js';
import { clearMessage, message } from './i18n.js';
import { decorateStages, packageRow } from './package-stages.js';
import { repositoryOperations } from './registry-rights.js';
import { onViewOpen } from './shell.js';

type PackagePage = Awaited<ReturnType<ArkvoryClient['packages']>>;
const filters = [
  'package-group',
  'package-name',
  'package-sort',
  'package-direction',
  'package-group-by',
] as const;

function select<T extends string>(id: string, allowed: readonly T[], fallback: T): T {
  const value = element(id, HTMLSelectElement).value;
  return allowed.find((item) => item === value) ?? fallback;
}

function packageQuery(after: string | undefined) {
  const group = element('package-group', HTMLInputElement).value;
  const name = element('package-name', HTMLInputElement).value;
  return {
    ...(group ? { group } : {}),
    ...(name ? { name } : {}),
    sort: select('package-sort', ['group', 'name', 'version'], 'group'),
    direction: select('package-direction', ['asc', 'desc'], 'asc'),
    groupBy: select('package-group-by', ['group', 'package', 'none'], 'group'),
    ...(after ? { after } : {}),
  };
}

function resetFilterFields() {
  element('package-group', HTMLInputElement).value = '';
  element('package-name', HTMLInputElement).value = '';
  element('package-sort', HTMLSelectElement).value = 'group';
  element('package-direction', HTMLSelectElement).value = 'asc';
  element('package-group-by', HTMLSelectElement).value = 'group';
}

function renderPackages(
  rows: HTMLTableSectionElement,
  result: PackagePage,
  open: (item: PackageResponse) => void,
  download: ((item: PackageResponse) => void) | undefined,
) {
  rows.replaceChildren();
  const add = (item: PackageResponse) => {
    rows.append(
      packageRow(
        item,
        () => {
          open(item);
        },
        download &&
          (() => {
            download(item);
          }),
      ),
    );
  };
  if (!result.groups.length) {
    for (const item of result.items) add(item);
    return;
  }
  for (const group of result.groups) {
    const header = document.createElement('tr');
    header.className = 'group-row';
    const title = document.createElement('th');
    title.colSpan = 5;
    title.scope = 'rowgroup';
    if (group.name)
      message(title, 'packageGroupHeading', { group: group.group || '—', name: group.name });
    else title.textContent = group.group || '—';
    header.append(title);
    rows.append(header);
    for (const item of group.items) add(item);
  }
}

interface PagerState {
  generation: number;
  cursors: (string | undefined)[];
  page: number;
  next: string | null;
}

/** Cursor pagination; a failed page keeps the old one, a single page shows no buttons. */
function packagePager(run: (action: () => Promise<void>) => void, refresh: () => Promise<void>) {
  const page = element('package-page', HTMLSpanElement);
  const bar = element('package-pager', HTMLDivElement);
  const previous = element('package-prev', HTMLButtonElement);
  const next = element('package-next', HTMLButtonElement);
  const state: PagerState = { generation: 0, cursors: [undefined], page: 0, next: null };
  const controls = (busy: boolean) => {
    previous.disabled = busy || state.page === 0;
    next.disabled = busy || state.next === null;
    if (!busy) bar.hidden = state.page === 0 && state.next === null;
  };
  const navigate = (target: number, cursor?: string) => {
    const before = state.page;
    state.page = target;
    if (cursor) state.cursors[target] = cursor;
    run(async () => {
      try {
        const current = state.generation + 1;
        await refresh();
        if (current === state.generation) page.focus({ preventScroll: false });
      } catch (error) {
        if (state.page === target) {
          state.page = before;
          controls(false);
        }
        throw error;
      }
    });
  };
  previous.onclick = () => {
    if (state.page > 0) navigate(state.page - 1);
  };
  next.onclick = () => {
    if (state.next) navigate(state.page + 1, state.next);
  };
  return {
    state,
    controls,
    page,
    reset() {
      state.generation++;
      state.cursors = [undefined];
      state.page = 0;
      state.next = null;
      controls(false);
    },
  };
}

export function installPackageView(context: ConsoleContext, open: (id: string) => Promise<void>) {
  const { client, token, resource: repository, run, download } = context;
  const rows = element('package-rows', HTMLTableSectionElement);
  const status = element('package-status', HTMLOutputElement);
  const pager = packagePager(run, () => refresh());
  const { state, page } = pager;
  const clear = () => {
    pager.reset();
    rows.replaceChildren();
    clearMessage(status);
    clearMessage(page);
  };
  for (const field of [repository, token]) field.addEventListener('input', clear);
  const refresh = async () => {
    const current = ++state.generation;
    pager.controls(true);
    const repo = repository.value;
    let result, operations;
    try {
      [result, operations] = await Promise.all([
        client.packages(repo, packageQuery(state.cursors[state.page])),
        repositoryOperations(client, repo, 'transfers'),
      ]);
    } catch (error) {
      if (current !== state.generation) return;
      pager.controls(false);
      throw error;
    }
    if (current !== state.generation || repo !== repository.value) return;
    renderPackages(
      rows,
      result,
      (item) => {
        run(() => open(item.artifactId));
      },
      operations.has('downloadArtifact')
        ? (item) => {
            run(() => download(repo, item.artifactId, `${item.name}-${item.version}.upack`));
          }
        : undefined,
    );
    // Stage chips are decorative; a missing artifact.list permission leaves them empty.
    void decorateStages(client, repo, rows).catch(() => undefined);
    feedback(status, result.items.length ? 'packageCount' : 'noPackages', {
      count: result.items.length,
    });
    state.next = result.next;
    pager.controls(false);
    message(page, 'pageNumber', { page: state.page + 1 });
  };
  const apply = () => {
    pager.reset();
    if (token.value) run(refresh);
  };
  const typing = afterTyping(apply);
  element('package-filter', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    typing.stop();
    apply();
  };
  // Filters apply by themselves; the page keeps its rows until the new ones arrive.
  for (const id of filters)
    element(id, HTMLElement).addEventListener('input', () => {
      typing.start();
    });
  installFilterToggle('package-filters-toggle', 'package-filters');
  element('package-clear', HTMLButtonElement).onclick = () => {
    typing.stop();
    resetFilterFields();
    pager.reset();
    if (token.value) run(refresh);
    else clear();
  };
  onViewOpen('packages', () => {
    pager.reset();
    run(refresh);
  });
  return clear;
}
