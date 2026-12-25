import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { fileIcon, tile } from './file-kind.js';
import { message } from './i18n.js';
import { onViewOpen } from './shell.js';

const TYPING_MS = 250;
const LISTED = 50;

/** One press on a file asks for its history. */
function fileRow(path: string, choose: (path: string) => void) {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pick';
  const name = document.createElement('span');
  name.textContent = path;
  button.append(tile(fileIcon(path)), name);
  button.onclick = () => {
    choose(path);
  };
  row.append(button);
  return row;
}

/** The files with a permanent path, narrowed while a path is typed; a press shows the history. */
export function installHistoryPaths(client: ArkvoryClient, repository: HTMLInputElement) {
  const form = element('history', HTMLFormElement);
  const path = element('history-path', HTMLInputElement);
  const files = element('history-files', HTMLUListElement);
  const none = element('history-none', HTMLDivElement);
  const note = element('history-files-note', HTMLParagraphElement);
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    pending?.abort();
    files.replaceChildren();
    none.hidden = true;
    note.hidden = true;
    // A path belongs to its repository and to the person who typed it.
    path.value = '';
  };
  const choose = (value: string) => {
    path.value = value;
    // The list gives way to the versions: the focus stays on what remains on the screen.
    form.querySelector('button')?.focus({ preventScroll: true });
    form.requestSubmit();
  };
  const read = async () => {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const prefix = path.value.trim();
    try {
      const page = await client.assetPage(
        repository.value,
        { ...(prefix ? { prefix } : {}), limit: LISTED },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      files.replaceChildren(...page.items.map((item) => fileRow(item.path, choose)));
      const found = page.items.length > 0;
      none.hidden = found || prefix !== '';
      note.hidden = found ? page.next === null : prefix === '';
      if (found) message(note, 'historyFirstFiles', { count: page.items.length });
      else message(note, 'historyNoPath');
    } catch {
      // An offer only: a refusal shows when the history itself is asked for.
    }
  };
  onViewOpen('history', () => {
    if (repository.value) void read();
  });
  path.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void read();
    }, TYPING_MS);
  });
  // The history itself is asked for: another list would come too late to help.
  form.addEventListener('submit', () => {
    clearTimeout(timer);
  });
  repository.addEventListener('input', clear);
  return clear;
}
