import { createHash } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { readUpdateSnapshot, readUpdateRequest } from '@proanima/arkvory-contracts';
import type { UpdateRequest, UpdateSnapshot } from '@proanima/arkvory-contracts';
import { atomicJson, exists, jsonFile } from './files.js';
import { claim, missing, readClaimed, removeName } from './mailbox-claim.js';
import { report } from './output.js';
import { parseInstallation } from './model.js';
import { selectRelease } from './staging.js';
import { hubSettings, recordStatistics } from './hub-settings.js';
import type { HubSettings } from './hub-settings.js';
import { statisticsId } from './statistics-consent.js';
import type { HubView } from './update-monitor.js';
import { monitorUpdates } from './update-monitor.js';
import { checkJournal } from './journal.js';
import { update, save } from './operations.js';
import { reportOldRuntime } from './runtime-update.js';

/** Far above any request the API writes; the size of what is read stays bounded. */
const REQUEST_LIMIT = 16384;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const readAccepted = async (path: string) =>
  readUpdateRequest(JSON.parse(await readClaimed(path, REQUEST_LIMIT)));

/**
 * The request to run on this tick: null when there is none, 'dropped' when one was refused or
 * unreadable. A dropped request is removed, never retried: it is the inbox's writers' input, and
 * keeping it would stop every later tick. A readable request accepted on an earlier tick may have
 * started an update, so only an operator clears it (updates-reset).
 */
async function acceptRequest(root: string): Promise<UpdateRequest | null | 'dropped'> {
  const accepted = join(root, 'update-request.json');
  const held = await exists(accepted);
  try {
    if (!held && !(await claim(join(root, 'updates/inbox/request.json'), accepted))) return null;
    const request = await readAccepted(accepted);
    if (!held) return request;
  } catch (error) {
    await removeName(accepted);
    report('warning', `Dropped an unreadable update request: ${message(error)}`);
    return 'dropped';
  }
  throw new Error('Interrupted update request; inspect installation and use updates-reset');
}
const hubView = (hub: HubSettings): HubView => ({
  statistics: hub.statistics.enabled,
  statisticsAsked: hub.statistics.asked,
  statisticsInstallId: statisticsId(hub.statistics),
  channel: hub.channel,
  source: createHash('sha256')
    .update(JSON.stringify([hub.url, hub.project]))
    .digest('hex'),
});
/** The API owns only the inbox. Accepted commands and installation files remain privileged. */
export async function pollUpdates(root: string): Promise<void> {
  await checkJournal(root);
  const state = parseInstallation(await jsonFile(join(root, 'installation.json')));
  const path = join(root, 'updates/status/snapshot.json');
  const saved = readUpdateSnapshot(await jsonFile(path));
  const claimed = await acceptRequest(root);
  const request = claimed === 'dropped' ? null : claimed;
  // The console sees the refusal; the next successful check clears it.
  const previous: UpdateSnapshot =
    claimed === 'dropped' ? { ...saved, phase: 'failed', error: 'update_failed' } : saved;
  // The last saved snapshot, re-saved with a fresh heartbeat while an update waits for a backup.
  let last: UpdateSnapshot = previous;
  const beat = () => atomicJson(path, { ...last, heartbeatAt: new Date().toISOString() });
  const hub = await hubSettings(root);
  await monitorUpdates(
    state,
    previous,
    request,
    new Date().toISOString(),
    {
      save: async (snapshot) => {
        last = { ...snapshot };
        await atomicJson(path, snapshot);
      },
      // Use only the configured feed. GitHub is authoritative only with the hub disabled.
      resolve: async () =>
        (await selectRelease(root, null, state.current, AbortSignal.timeout(60000), true)).selected
          ?.release ?? state.current,
      configure: async (automatic) => {
        await save(root, { ...state, automatic });
      },
      statistics: async (enabled) => hubView(await recordStatistics(root, enabled)),
      apply: async (version, digest, schema, window) => {
        await update(root, new Map(), digest, beat, { version, schema, window });
        await reportOldRuntime(root);
        return parseInstallation(await jsonFile(join(root, 'installation.json')));
      },
    },
    hubView(hub),
  );
  if (request) await unlink(join(root, 'update-request.json'));
}
export async function resetUpdateRequest(root: string): Promise<void> {
  await checkJournal(root);
  await unlink(join(root, 'update-request.json')).catch((error: unknown) => {
    if (!missing(error)) throw error;
  });
}
