import type { UpdateSnapshot, UpdateRequest } from '@proanima/arkvory-contracts';
import type { Installation, Release } from './model.js';
import { newer } from './model.js';
import { isUnconfirmedTermination } from './process.js';
import { BackupRequired } from './backup-guard.js';

export interface UpdateMonitorPort {
  save(snapshot: UpdateSnapshot): Promise<void>;
  resolve(): Promise<Release>;
  configure(automatic: boolean): Promise<void>;
  /** Stores an administrator's answer about statistics and returns what the hub settings hold. */
  statistics(enabled: boolean): Promise<HubView>;
  apply(version: string, sha256: string, schema: number, window?: string): Promise<Installation>;
}
export function initialUpdateSnapshot(state: Installation, now: string): UpdateSnapshot {
  return {
    revision: 0,
    currentVersion: state.current.version,
    currentSchema: state.current.schema,
    automatic: state.automatic,
    hourUTC: 3,
    pin: state.pin,
    heartbeatAt: now,
    checkedAt: null,
    latest: null,
    phase: 'idle',
    error: null,
    lastAttemptDay: null,
    lastRequestId: null,
  };
}
/** The hub settings the console shows and changes (ADR 0060, ADR 0092). */
export interface HubView {
  readonly statistics: boolean;
  /** When an administrator answered the statistics question; null until someone did. */
  readonly statisticsAsked: string | null;
  /** The number statistics are sent with; null while they are off. */
  readonly statisticsInstallId?: string | null;
  readonly source?: string;
  readonly channel: 'stable' | 'beta';
}
/** Called under the installation lock. Persist intent before any operation that can stop services. */
export async function monitorUpdates(
  state: Installation,
  previous: UpdateSnapshot,
  request: UpdateRequest | null,
  now: string,
  port: UpdateMonitorPort,
  hub?: HubView,
): Promise<UpdateSnapshot> {
  const snapshot = synchronize(previous, state, now, hub);
  const save = () => port.save(snapshot);
  if (request && request.id === snapshot.lastRequestId) {
    await save();
    return snapshot;
  }
  if (request) {
    if (request.expectedRevision !== snapshot.revision) {
      snapshot.error = 'conflict';
      snapshot.phase = 'failed';
      snapshot.lastRequestId = request.id;
      await save();
      return snapshot;
    }
    snapshot.revision++;
  }
  await execute(snapshot, request, now, port);
  if (request) snapshot.lastRequestId = request.id;
  await save();
  return snapshot;
}
function synchronize(
  previous: UpdateSnapshot,
  state: Installation,
  now: string,
  hub: HubView | undefined,
): UpdateSnapshot {
  const snapshot = { ...previous, heartbeatAt: now };
  if (
    snapshot.currentVersion !== state.current.version ||
    snapshot.currentSchema !== state.current.schema ||
    snapshot.pin !== state.pin ||
    (hub &&
      (snapshot.latest || snapshot.channel !== undefined || snapshot.source !== undefined) &&
      (hub.channel !== snapshot.channel || hub.source !== snapshot.source))
  ) {
    snapshot.latest = null;
    snapshot.checkedAt = null;
  }
  if (
    hub &&
    (snapshot.statistics !== hub.statistics ||
      snapshot.statisticsAsked !== hub.statisticsAsked ||
      snapshot.channel !== hub.channel ||
      snapshot.source !== hub.source)
  ) {
    // A change made on the host (configure) invalidates a console form that showed the old
    // value. Filling in fields a snapshot did not know yet (new installation, update from an
    // older updater) changes nothing a console showed: a queued request must still apply.
    if (
      snapshot.statistics !== undefined &&
      snapshot.statisticsAsked !== undefined &&
      snapshot.channel !== undefined
    )
      snapshot.revision++;
  }
  // The install number has no say above: it only changes together with an answer, and an updater
  // that reports it for the first time changes nothing a console showed.
  if (hub) showHub(snapshot, hub);
  if (
    snapshot.currentVersion !== state.current.version ||
    snapshot.currentSchema !== state.current.schema ||
    snapshot.automatic !== state.automatic ||
    snapshot.pin !== state.pin
  ) {
    snapshot.revision++;
    snapshot.currentVersion = state.current.version;
    snapshot.currentSchema = state.current.schema;
    snapshot.automatic = state.automatic;
    snapshot.pin = state.pin;
  }
  return snapshot;
}
function showHub(snapshot: UpdateSnapshot, hub: HubView) {
  snapshot.statistics = hub.statistics;
  snapshot.statisticsAsked = hub.statisticsAsked;
  if (hub.statisticsInstallId === undefined) delete snapshot.statisticsInstallId;
  else snapshot.statisticsInstallId = hub.statisticsInstallId;
  if (hub.source === undefined) delete snapshot.source;
  else snapshot.source = hub.source;
  snapshot.channel = hub.channel;
}
/**
 * The statistics question of ADR 0092. `configure.statistics` comes from consoles that showed a
 * switch on the updates page, pre-checked while it was on by default, or echoed the snapshot:
 * on there is no answer, and off counts only as turning statistics off.
 */
async function answer(snapshot: UpdateSnapshot, request: UpdateRequest, port: UpdateMonitorPort) {
  const enabled =
    request.kind === 'statistics'
      ? request.enabled
      : request.kind === 'configure' && request.statistics === false && snapshot.statistics
        ? false
        : undefined;
  if (enabled !== undefined) showHub(snapshot, await port.statistics(enabled));
}
async function execute(
  snapshot: UpdateSnapshot,
  request: UpdateRequest | null,
  now: string,
  port: UpdateMonitorPort,
) {
  const due =
    snapshot.checkedAt === null || Date.parse(now) - Date.parse(snapshot.checkedAt) >= 6 * 3600000;
  try {
    if (request?.kind === 'statistics') {
      await answer(snapshot, request, port);
      if (snapshot.error === 'conflict' || snapshot.error === 'update_failed') {
        snapshot.error = null;
        snapshot.phase = 'idle';
      }
    } else if (request?.kind === 'configure') {
      await port.configure(request.automatic);
      await answer(snapshot, request, port);
      snapshot.automatic = request.automatic;
      snapshot.hourUTC = request.hourUTC;
      if (snapshot.error === 'conflict' || snapshot.error === 'update_failed') {
        snapshot.error = null;
        snapshot.phase = 'idle';
      }
    } else if (request?.kind === 'apply') {
      const candidate = snapshot.latest;
      if (
        !candidate ||
        candidate.version !== request.version ||
        candidate.sha256 !== request.sha256 ||
        snapshot.pin !== null
      )
        throw new Error('Release selection changed');
      if (await refresh(snapshot, now, port)) {
        if (!sameCandidate(candidate, snapshot.latest))
          throw new Error('Release selection changed');
        await applyRelease(snapshot, now, port);
      }
    } else {
      const candidate = snapshot.latest;
      if (request?.kind === 'check' || due) await refresh(snapshot, now, port);
      const date = new Date(now),
        day = now.slice(0, 10);
      if (
        !request &&
        snapshot.error === null &&
        snapshot.automatic &&
        snapshot.pin === null &&
        date.getUTCHours() === snapshot.hourUTC &&
        snapshot.lastAttemptDay !== day &&
        snapshot.latest &&
        newer(snapshot.latest.version, snapshot.currentVersion)
      ) {
        if (!due && !(await refresh(snapshot, now, port))) return;
        // A replaced offer must wait for another check. Never install it on this tick.
        if (candidate && !sameCandidate(candidate, snapshot.latest)) {
          snapshot.lastAttemptDay = day;
          return;
        }
        await applyRelease(snapshot, now, port, now.slice(0, 13));
      }
    }
  } catch (error) {
    snapshot.phase = 'failed';
    // A schema change without a verified backup was refused before anything changed.
    snapshot.error = isUnconfirmedTermination(error)
      ? 'recovery_required'
      : error instanceof BackupRequired
        ? 'maintenance_required'
        : 'update_failed';
    if (isUnconfirmedTermination(error)) {
      await port.save(snapshot).catch(() => undefined);
      throw error;
    }
  }
}
function sameCandidate(a: NonNullable<UpdateSnapshot['latest']>, b: UpdateSnapshot['latest']) {
  return b !== null && a.version === b.version && a.schema === b.schema && a.sha256 === b.sha256;
}

async function refresh(snapshot: UpdateSnapshot, now: string, port: UpdateMonitorPort) {
  snapshot.phase = 'checking';
  snapshot.latest = null;
  await port.save(snapshot);
  snapshot.checkedAt = now;
  try {
    const release = await port.resolve();
    snapshot.latest = {
      version: release.version,
      schema: release.schema,
      sha256: release.archiveSha256,
    };
    snapshot.error = null;
    snapshot.phase = 'idle';
    return true;
  } catch {
    snapshot.error = 'check_failed';
    snapshot.phase = 'failed';
    return false;
  }
}

async function applyRelease(
  snapshot: UpdateSnapshot,
  now: string,
  port: UpdateMonitorPort,
  window?: string,
) {
  const latest = snapshot.latest;
  if (!latest || !newer(latest.version, snapshot.currentVersion))
    throw new Error('No newer release');
  snapshot.phase = 'updating';
  snapshot.error = null;
  snapshot.lastAttemptDay = now.slice(0, 10);
  await port.save(snapshot);
  const installed = await port.apply(latest.version, latest.sha256, latest.schema, window);
  snapshot.currentVersion = installed.current.version;
  snapshot.currentSchema = installed.current.schema;
  snapshot.latest = null;
  snapshot.checkedAt = null;
  snapshot.phase = 'idle';
}
