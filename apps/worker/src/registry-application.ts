import { getCACertificates } from 'node:tls';
import {
  createEgressPolicy,
  failureCause,
  moduleCatalogSource,
  parseAllowedNetworks,
  readMirrorSettings,
  readWebhookCertificates,
  readWebhookSettings,
  trustMirrorCertificates,
} from '@proanima/arkvory-infrastructure';
import type { MirrorSettings } from '@proanima/arkvory-infrastructure';
import type { ConfiguredApplication, LoopContext, WorkerApplication } from './application.js';
import { runMirrors } from './mirror-loop.js';
import { runTreeIndexing } from './tree-loop.js';
import { runWebhooks } from './webhook-loop.js';

/** Registry in the worker: mirrors, webhooks and the tables of contents of archives. */
export const registry: WorkerApplication = { configure };

/** The order matters: receivers must not trust the authorities of mirror sources. */
async function configure(
  environment: Readonly<Record<string, string | undefined>>,
): Promise<ConfiguredApplication> {
  const mirrors = await readMirrorSettings(environment['ARKVORY_MIRRORS_FILE']);
  // Receivers trust what this process trusted before the mirror authorities were added.
  const receiverAuthorities = getCACertificates('default');
  // Before the first request to a source: fetch reads the default authorities per connection.
  await trustMirrorCertificates(environment['ARKVORY_MIRRORS_CA_FILE']);
  // Webhooks (ADR 0069): invalid files stop startup here, not at the first delivery.
  const webhooks = await readWebhookSettings(environment['ARKVORY_WEBHOOKS_FILE']);
  const egress = createEgressPolicy(
    parseAllowedNetworks(environment['ARKVORY_WEBHOOKS_ALLOW_PRIVATE']),
  );
  const certificates = await readWebhookCertificates(
    environment['ARKVORY_WEBHOOKS_CA_FILE'],
    receiverAuthorities,
  );
  return {
    // Mirror copies create uploads here; every mirror copies beside the others.
    uploadWriters: mirrors.length,
    moduleCatalog: ({ catalog, blobs, pins }) => moduleCatalogSource(catalog, blobs, pins),
    exchange: (context) => [
      mirroring(context, mirrors),
      runWebhooks({
        catalog: context.catalog,
        webhooks,
        egress,
        certificates,
        stop: context.stop,
        diagnostics: context.diagnostics,
      }),
    ],
    upkeep: (context) => [indexing(context)],
  };
}

function mirroring(context: LoopContext, mirrors: readonly MirrorSettings[]): Promise<void> {
  return runMirrors({ ...context, mirrors }).catch((error: unknown) => {
    // Awaited only at shutdown: a rejection left until then would end the process early.
    context.diagnostics.write({
      level: 'error',
      component: 'mirror',
      code: 'mirror.step_failed',
      errorCode: 'mirror_failed',
      ...failureCause(error),
    });
  });
}

/** Tables of contents of published archives (ADR 0083, N8); reads go through the storage port. */
function indexing({ catalog, blobs, stop, diagnostics }: LoopContext): Promise<void> {
  return runTreeIndexing({ catalog, blobs, stop, diagnostics }).catch((error: unknown) => {
    // Awaited only at shutdown, like the mirrors.
    diagnostics.write({
      level: 'error',
      component: 'tree',
      code: 'tree.pass_failed',
      errorCode: 'internal',
      ...failureCause(error),
    });
  });
}
