import { randomUUID } from 'node:crypto';
import { chown, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicJson, atomicText, jsonFile } from './files.js';
import { record } from './model.js';
import { runtimeEnvironment } from './runtime.js';
import {
  answerStatistics,
  migrateStatistics,
  parseStatistics,
  statisticsFields,
} from './statistics-consent.js';
import type { StatisticsConsent } from './statistics-consent.js';

/** The ProAnimaStudio hub of this installation (ADR 0060); `url: null` turns it off. */
export interface HubSettings {
  readonly url: string | null;
  readonly project: string;
  readonly channel: 'stable' | 'beta';
  /** The administrator's answer about anonymous statistics (ADR 0092). */
  readonly statistics: StatisticsConsent;
}
/** A new installation sends nothing to the studio until an administrator answers (ADR 0092). */
export const defaultHub: HubSettings = {
  url: 'https://hub.proanima.net',
  project: 'arkvory',
  channel: 'stable',
  statistics: { enabled: false, asked: null, installId: null },
};
const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** https only; plain http on loopback for a hub under test. No credentials, query or fragment. */
export function hubUrl(value: string): string {
  const url = new URL(value);
  const plain = url.protocol === 'http:' && loopback.has(url.hostname);
  if (
    (url.protocol !== 'https:' && !plain) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('The hub address must be an https origin');
  return url.href.replace(/\/+$/, '');
}

/**
 * Format 2 keeps the shared keys of the brand standard (`statistics.enabled`,
 * `statistics.asked`, `install_id`). Format 1 had one `statistics` switch that was on by default;
 * it is read as an answer only when it was off (`migrateStatistics`), so `now` dates that refusal.
 * The worker's licence client reads the address and project of the same file on its own
 * (`readLicenceHubSettings` in infrastructure, ADR 0078): a new format must be accepted there too.
 */
export function parseHubSettings(value: unknown, now: string): HubSettings {
  const data = record(value);
  const { url, project, channel } = data;
  const format = data['format'];
  if (format !== 1 && format !== 2) throw new Error('Invalid hub settings');
  if (typeof project !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(project))
    throw new Error('Invalid hub project');
  if (channel !== 'stable' && channel !== 'beta') throw new Error('Invalid update channel');
  if (url !== null && typeof url !== 'string') throw new Error('Invalid hub address');
  const statistics =
    format === 1 ? migrateStatistics(data['statistics'], now) : parseStatistics(data);
  return { url: url === null ? null : hubUrl(url), project, channel, statistics };
}

const settingsPath = (root: string) => join(root, 'config', 'hub.json');

/**
 * Defaults until the operator changes them; a damaged file is an error, never a silent default.
 * A format 1 file is rewritten once, so a migrated refusal keeps the date it was first read; only
 * callers holding the installation lock may do that (`persist`), others just read.
 */
export async function hubSettings(root: string, persist = true): Promise<HubSettings> {
  let value: unknown;
  try {
    value = await jsonFile(settingsPath(root));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return defaultHub;
    throw error;
  }
  const settings = parseHubSettings(value, new Date().toISOString());
  if (persist && record(value)['format'] === 1) await saveHubSettings(root, settings);
  return settings;
}

export function saveHubSettings(root: string, settings: HubSettings): Promise<void> {
  const { statistics, ...rest } = settings;
  return atomicJson(settingsPath(root), { format: 2, ...rest, ...statisticsFields(statistics) });
}

/** Stores an administrator's answer (console, `configure`, installer flag) and returns it. */
export async function recordStatistics(root: string, enabled: boolean): Promise<HubSettings> {
  const current = await hubSettings(root);
  const statistics = answerStatistics(
    current.statistics,
    enabled,
    new Date().toISOString(),
    randomUUID,
  );
  const next = { ...current, statistics };
  await saveHubSettings(root, next);
  return next;
}

/**
 * The installation's random licence id (`config/install-id`), made once: paid-module activations
 * are bound to it (ADR 0078). It is never sent with update checks or statistics, which use their
 * own `install_id` that is replaced whenever statistics are turned off.
 */
export async function licenceInstallId(root: string): Promise<string> {
  const path = join(root, 'config', 'install-id');
  try {
    const id = (await readFile(path, 'utf8')).trim();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return id;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  const id = randomUUID();
  await atomicText(path, `${id}\n`, 0o644);
  return id;
}

/**
 * The API's copy of the hub address, for console feedback (ARKVORY_HUB_URL in runtime.json):
 * absent is the studio hub, empty is off. Owner and mode stay as they were; the services read
 * it on their next start.
 */
export async function writeRuntimeHub(root: string, url: string | null): Promise<void> {
  const path = join(root, 'config', 'runtime.json');
  const info = await stat(path);
  const env = runtimeEnvironment(await jsonFile(path));
  if (url === defaultHub.url) Reflect.deleteProperty(env, 'ARKVORY_HUB_URL');
  else env['ARKVORY_HUB_URL'] = url ?? '';
  await atomicText(path, `${JSON.stringify(env, null, 2)}\n`, info.mode & 0o777);
  if (process.platform !== 'win32') await chown(path, info.uid, info.gid);
}
