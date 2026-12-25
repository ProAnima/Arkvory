import type { ApiSurface } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { onViewOpen } from './shell.js';

/**
 * The operations of one surface the credential may call in the repository, read to their end. They
 * decide only what the page offers: the server checks the rights again with every request.
 */
export async function repositoryOperations(
  client: ArkvoryClient,
  repository: string,
  surface: ApiSurface,
  signal?: AbortSignal,
): Promise<ReadonlySet<string>> {
  const operations = new Set<string>();
  let after: string | null = null;
  do {
    const query = { repository, surface, limit: 100, ...(after ? { after } : {}) };
    const page = await client.operations(query, signal);
    for (const { operationId } of page.items) operations.add(operationId);
    after = page.next;
  } while (after);
  return operations;
}

/** What the console offers for an upload follows the right to it; until it is known, all of it. */
export function showUploadRight(allowed: boolean) {
  document.documentElement.dataset['upload'] = allowed ? 'allowed' : 'refused';
}

/**
 * The right belongs to one repository, so another one forgets it. The lists read it with their
 * rows; the pages without a list ask for it when they open.
 */
export function installUploadRight(
  client: ArkvoryClient,
  repository: HTMLInputElement,
  token: HTMLInputElement,
) {
  const { dataset } = document.documentElement;
  let pending: AbortController | undefined;
  const forget = () => {
    pending?.abort();
    delete dataset['upload'];
  };
  const read = async () => {
    if (!token.value || !repository.value || dataset['upload']) return;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const { signal } = controller;
    try {
      const operations = await repositoryOperations(client, repository.value, 'transfers', signal);
      if (!signal.aborted) showUploadRight(operations.has('createUpload'));
    } catch {
      // Not known: the page offers the upload and the server answers for the right.
    }
  };
  for (const input of [repository, token]) input.addEventListener('input', forget);
  onViewOpen('upload', () => void read());
  onViewOpen('history', () => void read());
}
