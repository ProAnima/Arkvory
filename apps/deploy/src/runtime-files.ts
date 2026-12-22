import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import {
  chmod,
  copyFile,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  unlink,
} from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { exists, syncDirectory } from './files.js';
import type { RuntimeProbe } from './node-runtime.js';

const code = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined;

export async function fileSha256(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** On the volume of the executable: a rename and a hard link need that. */
export const runtimeWorkspace = (root: string): string => join(root, 'runtime', 'update');

/**
 * Removes what earlier switches left. Only while the journal is settled: before that the
 * previous executable in it is the way back. Windows keeps a file that a process still runs
 * (the database service until its next start); a later call removes it.
 */
export async function discardWorkspace(root: string): Promise<void> {
  const directory = runtimeWorkspace(root);
  const info = await lstat(directory).catch((error: unknown) => {
    if (code(error) === 'ENOENT') return null;
    throw error;
  });
  if (!info) return;
  if (!info.isDirectory()) throw new Error(`${directory} must be a directory, not a link or file`);
  for (const name of await readdir(directory))
    await rm(join(directory, name), { recursive: true, force: true }).catch(() => undefined);
  await rmdir(directory).catch(() => undefined);
}

/** An empty workspace, apart from files that Windows still runs. */
export async function openWorkspace(root: string): Promise<string> {
  await discardWorkspace(root);
  const directory = runtimeWorkspace(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  return directory;
}

async function sameFile(left: string, right: string): Promise<boolean> {
  const [a, b] = await Promise.all(
    [left, right].map((path) =>
      stat(path, { bigint: true }).catch((error: unknown) => {
        if (code(error) === 'ENOENT') return null;
        throw error;
      }),
    ),
  );
  return !!a && !!b && a.dev === b.dev && a.ino === b.ino;
}

/** One atomic step. On Windows an antivirus scan may hold a new executable for a moment. */
async function replace(source: string, target: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(source, target);
      break;
    } catch (error) {
      const held = ['EPERM', 'EACCES', 'EBUSY'].includes(String(code(error)));
      if (process.platform !== 'win32' || !held || attempt === 10) throw error;
      await delay(500);
    }
  }
  await syncDirectory(dirname(target));
}

export interface RuntimeVersions {
  readonly before: string;
  readonly after: string;
}

/**
 * Replaces one Node.js executable at its own path, so services, the updater and an operator's
 * schedule keep their registration. The program that does it runs on that very file.
 *
 * Both systems replace a running executable by renaming another one over it, Windows only while
 * the running file has a second name. `prepare` therefore links the current file as `previous`
 * before anything stops: a volume without hard links is refused there, and no moment is left
 * without a working Node.js at the path.
 */
export class RuntimeFiles {
  private readonly next: string;
  private readonly previous: string;
  private readonly failed: string;

  constructor(
    workspace: string,
    private readonly executable: string,
    private readonly versions: RuntimeVersions,
    private readonly probe: RuntimeProbe,
  ) {
    const suffix = extname(executable);
    this.next = join(workspace, `next${suffix}`);
    this.previous = join(workspace, `previous-${versions.before}${suffix}`);
    this.failed = join(workspace, `failed-${versions.after}${suffix}`);
  }

  /** Copies `source` beside the runtime and runs it once; nothing in use changes. */
  async prepare(source: string): Promise<void> {
    if (!(await lstat(source)).isFile()) throw new Error('Node.js must be a regular file');
    await copyFile(source, this.next, constants.COPYFILE_EXCL);
    await chmod(this.next, 0o755);
    const file = await open(this.next, 'r+');
    try {
      await file.sync();
    } finally {
      await file.close();
    }
    if ((await fileSha256(this.next)) !== (await fileSha256(source)))
      throw new Error('The copy of Node.js differs from its source');
    await this.expect(this.next, this.versions.after);
    await link(this.executable, this.previous);
  }

  async activate(): Promise<void> {
    await replace(this.next, this.executable);
  }

  /** Repeatable, and correct before `activate` as well: `recover` cannot know how far it got. */
  async restore(): Promise<void> {
    if (!(await exists(this.previous))) return;
    if (await sameFile(this.previous, this.executable)) return;
    // `recover` may run on the executable it replaces: a second name for it, as in `prepare`.
    await unlink(this.failed).catch(() => undefined);
    await link(this.executable, this.failed).catch(() => undefined);
    await replace(this.previous, this.executable);
    await unlink(this.failed).catch(() => undefined);
  }

  /** The executable in place runs and has the version the services are about to start on. */
  async verify(version: keyof RuntimeVersions): Promise<void> {
    await this.expect(this.executable, this.versions[version]);
  }

  private async expect(executable: string, expected: string): Promise<void> {
    const actual = await this.probe(executable);
    if (actual !== expected)
      throw new Error(`${executable} is Node.js ${actual}, expected ${expected}`);
  }
}
