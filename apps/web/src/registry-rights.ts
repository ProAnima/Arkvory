import type { ApiSurface } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';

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
