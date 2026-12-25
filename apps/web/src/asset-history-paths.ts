import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { onViewOpen } from './shell.js';

const TYPING_MS = 250;
const SUGGESTED = 50;

/** Files of the repository offered under the path field; without them the path is typed. */
export function installHistoryPaths(client: ArkvoryClient, repository: HTMLInputElement) {
  const path = element('history-path', HTMLInputElement);
  const options = element('history-paths', HTMLDataListElement);
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    pending?.abort();
    options.replaceChildren();
  };
  const read = async () => {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const prefix = path.value.trim();
    try {
      const page = await client.assetPage(
        repository.value,
        { ...(prefix ? { prefix } : {}), limit: SUGGESTED },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      options.replaceChildren(
        ...page.items.map((item) => {
          const option = document.createElement('option');
          option.value = item.path;
          return option;
        }),
      );
    } catch {
      // Suggestions only: a refusal shows when the history itself is asked for.
    }
  };
  onViewOpen('history', () => {
    void read();
  });
  path.addEventListener('input', () => {
    clearTimeout(timer);
    // A chosen suggestion needs no other one.
    if ([...options.options].some((option) => option.value === path.value)) return;
    timer = setTimeout(() => {
      void read();
    }, TYPING_MS);
  });
  // The history itself is asked for: a suggestion would come too late to help.
  element('history', HTMLFormElement).addEventListener('submit', () => {
    clearTimeout(timer);
  });
  repository.addEventListener('input', clear);
  return clear;
}
