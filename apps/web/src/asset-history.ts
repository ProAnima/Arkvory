import { ArkvoryHttpError } from '@proanima/arkvory-sdk';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import type { AssetRevisionResponse } from '@proanima/arkvory-contracts';
import { element } from './dom.js';
import { message, dateMessage } from './i18n.js';
import { feedback, showFailure } from './feedback.js';
import { labelledCell } from './management-dom.js';
import type { MessageKey } from './messages.js';
import { installHistoryPaths } from './asset-history-paths.js';
import { repositoryOperations } from './registry-rights.js';

interface HistoryView {
  repository: string;
  path: string;
  revision: number;
  next: number | null;
  /** Whether the credential may restore a revision of the path. */
  readonly restorable: boolean;
}
/** One history request at a time; `view` identifies the path whose rows are on screen. */
interface HistoryState {
  pending: AbortController | undefined;
  view: HistoryView | undefined;
}
interface HistoryActions {
  open: (repository: string, id: string, name: string) => Promise<void>;
  restore: (item: AssetRevisionResponse, snapshot: HistoryView, button: HTMLButtonElement) => void;
  run: (action: () => Promise<void>) => void;
}

/** The reload may have replaced the view; report only while the same path is on screen. */
function showsPath(state: HistoryState, snapshot: HistoryView) {
  return state.view?.repository === snapshot.repository && state.view.path === snapshot.path;
}

function restoreButton(
  item: AssetRevisionResponse,
  snapshot: HistoryView,
  actions: HistoryActions,
) {
  const restore = document.createElement('button');
  restore.className = 'secondary small';
  message(restore, 'restore', { revision: item.revision });
  restore.disabled = item.revision === snapshot.revision;
  restore.onclick = () => {
    actions.restore(item, snapshot, restore);
  };
  return restore;
}

function historyRow(item: AssetRevisionResponse, snapshot: HistoryView, actions: HistoryActions) {
  const row = document.createElement('tr');
  const text = (label: MessageKey, value: string | number | null) =>
    labelledCell(label, (node) => {
      node.textContent = value === null ? '—' : String(value);
    });
  row.append(
    text('revision', item.revision),
    labelledCell('date', (node) => {
      if (item.createdAt === null) node.textContent = '—';
      else dateMessage(node, item.createdAt);
    }),
    text('actor', item.actor),
    // Most versions were not restored from another one: their cell stays empty.
    item.sourceRevision === null
      ? document.createElement('td')
      : text('source', item.sourceRevision),
  );
  const cell = document.createElement('td');
  const buttons = document.createElement('div');
  buttons.className = 'download-actions';
  const select = document.createElement('button');
  message(select, 'open');
  select.className = 'secondary small';
  select.onclick = () => {
    actions.run(() =>
      actions.open(snapshot.repository, item.artifactId, item.path.split('/').at(-1) ?? item.path),
    );
  };
  buttons.append(select);
  if (snapshot.restorable) buttons.append(restoreButton(item, snapshot, actions));
  cell.append(buttons);
  row.append(cell);
  return row;
}

/** Restores an older revision of the shown path, then reloads the history from its top. */
function restoreRevision(
  parts: {
    readonly client: ArkvoryClient;
    readonly state: HistoryState;
    readonly status: HTMLOutputElement;
    readonly run: (action: () => Promise<void>) => void;
    readonly load: () => Promise<void>;
  },
  item: Parameters<HistoryActions['restore']>[0],
  snapshot: Parameters<HistoryActions['restore']>[1],
  button: HTMLButtonElement,
) {
  const { client, state, status, run, load } = parts;
  run(async () => {
    if (state.pending || state.view !== snapshot) return;
    const controller = new AbortController();
    state.pending = controller;
    button.disabled = true;
    try {
      const result = await client.restoreAsset(
        snapshot.repository,
        snapshot.path,
        item.revision,
        snapshot.revision,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      state.pending = undefined;
      await load();
      if (showsPath(state, snapshot))
        feedback(status, 'restored', { revision: result.revision }, 'success');
    } catch (error) {
      if (controller.signal.aborted) return;
      // The history view has its own wording for a stale path; the reference still shows.
      if (error instanceof ArkvoryHttpError && error.code === 'conflict')
        showFailure(status, error, 'historyConflict');
      else throw error;
    } finally {
      if (state.pending === controller) state.pending = undefined;
      button.disabled = false;
    }
  });
}

export function installAssetHistory(
  client: ArkvoryClient,
  repository: HTMLInputElement,
  token: HTMLInputElement,
  open: (repository: string, id: string, name: string) => Promise<void>,
  run: (action: () => Promise<void>) => void,
) {
  const path = element('history-path', HTMLInputElement);
  const rows = element('asset-history', HTMLTableSectionElement);
  const more = element('history-more', HTMLButtonElement);
  const status = element('history-status', HTMLOutputElement);
  const table = element('history-table', HTMLElement);
  const start = element('history-start', HTMLElement);
  const state: HistoryState = { pending: undefined, view: undefined };
  const reset = () => {
    state.pending?.abort();
    state.pending = undefined;
    state.view = undefined;
    rows.replaceChildren();
    table.hidden = true;
    start.hidden = false;
    more.hidden = true;
    feedback(status, 'historyEmpty');
  };
  for (const input of [path, repository, token]) input.addEventListener('input', reset);
  const actions: HistoryActions = {
    open,
    run,
    restore: (item, snapshot, button) => {
      restoreRevision({ client, state, status, run, load }, item, snapshot, button);
    },
  };
  async function load(before?: number) {
    if (before === undefined) reset();
    if (state.pending) return;
    const controller = new AbortController();
    state.pending = controller;
    more.disabled = true;
    start.hidden = true;
    const repo = repository.value,
      assetPath = path.value;
    try {
      const [page, operations] = await Promise.all([
        client.assetHistory(repo, assetPath, before, controller.signal),
        before === undefined
          ? repositoryOperations(client, repo, 'catalog', controller.signal)
          : undefined,
      ]);
      if (controller.signal.aborted) return;
      if (operations)
        state.view = {
          repository: repo,
          path: assetPath,
          revision: page.items[0]?.revision ?? 0,
          next: page.next,
          restorable: operations.has('restoreAsset'),
        };
      const view = state.view;
      if (!view) return;
      view.next = page.next;
      for (const item of page.items) rows.append(historyRow(item, view, actions));
      table.hidden = rows.rows.length === 0;
      feedback(status, 'historyCount', { count: rows.rows.length, revision: view.revision });
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (state.pending === controller) {
        state.pending = undefined;
        start.hidden = !table.hidden;
        more.disabled = false;
        more.hidden = state.view?.next === undefined || state.view.next === null;
      }
    }
  }
  element('history', HTMLFormElement).onsubmit = (event) => {
    event.preventDefault();
    run(() => load());
  };
  more.onclick = () => {
    if (state.view?.next) run(() => load(state.view?.next ?? undefined));
  };
  const clearPaths = installHistoryPaths(client, repository);
  return () => {
    reset();
    clearPaths();
  };
}
