import { copyFile, lstat, mkdir, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { extractArchive } from './archive.js';
import { atomicJson, exists, inside, jsonFile } from './files.js';
import { checkJournal } from './journal.js';
import { switchUnderJournal } from './journalled-switch.js';
import { newer, parseInstallation, record, version } from './model.js';
import type { Installation } from './model.js';
import {
  managedRuntime,
  nodeVersion,
  registeredRuntime,
  releasePins,
  runtimeArchive,
  runtimePlatform,
  UnmanagedRuntime,
} from './node-runtime.js';
import type { RuntimeArchive, RuntimeProbe } from './node-runtime.js';
import { report } from './output.js';
import { command } from './process.js';
import { ReleaseHttp, runtimeArchiveLimit } from './release-http.js';
import {
  discardWorkspace,
  fileSha256,
  openWorkspace,
  RuntimeFiles,
  runtimeWorkspace,
} from './runtime-files.js';
import { Services } from './services.js';

/** Where the new Node.js comes from: the files of a package, or a pinned archive. */
export interface RuntimeSource {
  readonly version: string;
  /** Path of a verified executable; it may be made inside `workspace`. */
  executable(workspace: string): Promise<string>;
}
/** The part of `Services` a switch needs. Compose has no services on the host to stop. */
export type RuntimeServices = Pick<
  Services,
  'stop' | 'restartSupport' | 'start' | 'healthy' | 'confirmBackup'
>;
export interface RuntimeTarget {
  /** The installation root with links resolved, and the executable inside its `runtime`. */
  readonly root: string;
  readonly executable: string;
  readonly state: Installation;
  readonly services: RuntimeServices;
  readonly probe: RuntimeProbe;
}

const hostOnly: RuntimeServices = {
  stop: () => Promise.resolve(),
  restartSupport: () => Promise.resolve(),
  start: () => Promise.resolve(),
  healthy: () => Promise.resolve(),
  confirmBackup: () => Promise.resolve(),
};
const servicesOf = (root: string, state: Installation): RuntimeServices =>
  state.mode === 'compose' ? hostOnly : new Services(root, state);

const major = (value: string): string => value.split('.')[0] ?? '';

/**
 * Puts the Node.js of `source` in place of the installed one when it is newer (ADR 0101): the
 * copy is verified and run before anything stops, then the switch runs under the journal like a
 * release update. False when the installed version is the same or newer.
 */
export async function switchRuntime(
  installed: RuntimeTarget,
  source: RuntimeSource,
): Promise<boolean> {
  const { root, executable, state, services, probe } = installed;
  await checkJournal(root);
  const before = await probe(executable);
  const after = source.version;
  if (!newer(after, before)) {
    report('info', `Node.js ${before} is current`);
    await discardWorkspace(root);
    return false;
  }
  if (major(after) !== major(before))
    throw new Error(`Node.js ${before} cannot be replaced with another major version, ${after}`);
  const workspace = await openWorkspace(root);
  const files = new RuntimeFiles(workspace, executable, { before, after }, probe);
  try {
    await files.prepare(await source.executable(workspace));
  } catch (error) {
    await discardWorkspace(root);
    throw error;
  }
  report('info', `Updating Node.js ${before} to ${after}`);
  const runtime = { path: relative(root, executable).split(sep).join('/'), before, after };
  try {
    await switchUnderJournal(
      {
        stop: () => services.stop(),
        activate: () => files.activate(),
        restore: () => files.restore(),
        start: async (which) => {
          await files.verify(which === 'next' ? 'after' : 'before');
          await services.restartSupport();
          await services.start(state.current);
          await services.healthy();
        },
        // The release stays: `recover` tells this record from an update by `runtime`.
        journal: (phase) =>
          atomicJson(join(root, 'journal.json'), {
            phase,
            previous: state.current,
            next: state.current,
            runtime,
          }),
      },
      { action: 'Node.js update', previous: 'previous Node.js' },
    );
  } finally {
    // Kept while the journal is unsettled: the previous executable is then the way back.
    await discardReplacedRuntime(root).catch(() => undefined);
  }
  report('info', `Node.js updated to ${after}`);
  await services.confirmBackup(state.current);
  return true;
}

/** `recover` of an interrupted Node.js update: the previous executable returns. */
export async function recoverRuntime(
  root: string,
  state: Installation,
  journal: Record<string, unknown>,
  services: RuntimeServices = servicesOf(root, state),
  probe: RuntimeProbe = nodeVersion,
): Promise<void> {
  const change = record(journal['runtime']);
  if (typeof change['path'] !== 'string') throw new Error('Invalid Node.js path in journal.json');
  const versions = { before: version(change['before']), after: version(change['after']) };
  const executable = inside(join(root, 'runtime'), relative('runtime', change['path']));
  const files = new RuntimeFiles(runtimeWorkspace(root), executable, versions, probe);
  await services.stop();
  await files.restore();
  await files.verify('before');
  await services.restartSupport();
  await services.start(state.current);
  await services.healthy();
  await atomicJson(join(root, 'journal.json'), { ...journal, phase: 'recovered' });
  await services.confirmBackup(state.current);
}

async function targetOf(root: string): Promise<RuntimeTarget> {
  const state = parseInstallation(await jsonFile(join(root, 'installation.json')));
  const found = await managedRuntime(root, state.mode);
  return { ...found, state, services: servicesOf(root, state), probe: nodeVersion };
}

/**
 * The installer's step after the release: DEB, RPM and Windows Setup carry a Node.js, verified
 * with the package. Services on a Node.js that Arkvory did not install are left alone.
 */
export async function applyPackagedRuntime(root: string, artifact: string): Promise<void> {
  const executable = join(artifact, process.platform === 'win32' ? 'runtime/node.exe' : 'node');
  if (!(await exists(executable))) {
    report('warning', 'This installer carries no Node.js; the installed one stays');
    return;
  }
  let target: RuntimeTarget;
  try {
    target = await targetOf(root);
  } catch (error) {
    if (!(error instanceof UnmanagedRuntime)) throw error;
    report('warning', error.message);
    return;
  }
  await switchRuntime(target, {
    version: await nodeVersion(executable),
    executable: () => Promise.resolve(executable),
  });
}

/** `arkvory runtime-update`: the Node.js pinned by the installed release, on demand. */
export async function updateRuntime(root: string, archive: string | undefined): Promise<void> {
  if (archive !== undefined && !isAbsolute(archive))
    throw new Error('--archive must be an absolute path');
  const target = await targetOf(root);
  const pins = await releasePins(root, target.state.current);
  if (!pins)
    throw new Error(
      `Release ${target.state.current.version} names no Node.js version; update Arkvory first`,
    );
  await switchRuntime(
    target,
    pinnedSource(pins.version, runtimeArchive(pins, runtimePlatform()), archive),
  );
}

/** The executable of a pinned nodejs.org archive, downloaded or brought by the operator. */
export function pinnedSource(
  release: string,
  pinned: RuntimeArchive,
  archive?: string,
): RuntimeSource {
  return {
    version: release,
    executable: async (workspace) => {
      const file = join(workspace, 'archive');
      if (archive === undefined) await download(pinned, file);
      else await take(archive, file, pinned);
      const unpacked = join(workspace, 'unpacked');
      if (pinned.zip) await extractArchive(file, unpacked, (name) => name === pinned.member);
      else {
        await mkdir(unpacked, { mode: 0o700 });
        // The same tar and xz that install.sh needs; only the executable leaves the archive.
        const only = ['--no-same-owner', '-C', unpacked, pinned.member];
        await command('tar', ['-xJf', file, ...only]);
      }
      await unlink(file);
      return join(unpacked, pinned.member);
    },
  };
}

async function download(pinned: RuntimeArchive, file: string): Promise<void> {
  report('info', `Downloading ${pinned.url}`);
  try {
    // No credentials: nodejs.org is not a release source and gets none of their tokens.
    await new ReleaseHttp(() => ({})).download(pinned.url, file, pinned.sha256);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    throw new Error(
      `Cannot download ${pinned.url}: ${reason}. Without internet access, bring this file and pass it with --archive`,
      { cause: error },
    );
  }
}

/** Hashes its own copy: the operator's file may change between a check and its use. */
async function take(archive: string, file: string, pinned: RuntimeArchive): Promise<void> {
  const info = await lstat(archive);
  if (!info.isFile() || info.size > runtimeArchiveLimit)
    throw new Error('--archive must be a regular file of at most 512 MiB');
  await copyFile(archive, file, constants.COPYFILE_EXCL);
  if ((await fileSha256(file)) !== pinned.sha256)
    throw new Error(`${archive} is not the file this release pins: ${pinned.url}`);
}

/**
 * Removes the replaced executable. On Windows the process of the switch still runs on it, so
 * the updater's next tick removes it, or a later one while the database service runs on it.
 */
export async function discardReplacedRuntime(root: string): Promise<void> {
  await checkJournal(root);
  await discardWorkspace(root);
}

/** A warning, never a failure: the installation runs an older Node.js than its release ships. */
export async function reportOldRuntime(root: string): Promise<void> {
  try {
    const state = parseInstallation(await jsonFile(join(root, 'installation.json')));
    const pins = await releasePins(root, state.current);
    if (!pins) return;
    const installed = await nodeVersion(await registeredRuntime(root, state.mode));
    if (!newer(pins.version, installed)) return;
    const advice = await managedRuntime(root, state.mode).then(
      () => `run arkvory runtime-update --root ${root}`,
      (error: unknown) => (error instanceof Error ? error.message : 'check its installation'),
    );
    report(
      'warning',
      `Node.js ${installed} is older than ${pins.version}, which this release ships; ${advice}`,
    );
  } catch {
    // Not readable without administrator rights, or not registered: `status` still answers.
  }
}
