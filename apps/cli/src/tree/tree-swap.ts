import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, rename, rm, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { CliError } from '../errors.js';
import { exists, readJson, saveJson, syncDirectory } from '../local-files.js';

function slot(root: string) {
  return join(dirname(root), `.${basename(root)}.arkvory-swap`);
}

async function assertDirectory(path: string) {
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new CliError('path_conflict', 6);
}

/** Only under the pull lock. Never recursively remove a tree left by another process. */
export async function recoverTree(root: string) {
  const swap = slot(root);
  if (!(await exists(swap))) return;
  await assertDirectory(swap);
  const marker = join(swap, 'owner.json');
  const owner = await readJson(marker).catch(() => null);
  if (
    !owner ||
    typeof owner !== 'object' ||
    !('format' in owner) ||
    owner.format !== 'arkvory-tree-v1' ||
    !('root' in owner) ||
    owner.root !== root ||
    (await readdir(swap)).some((name) => name !== 'previous' && name !== 'owner.json')
  )
    throw new CliError('path_conflict', 6);
  const old = join(swap, 'previous');
  if (await exists(old)) {
    await assertDirectory(old);
    // After promotion preserve the previous version beside the installation for inspection.
    const dest = (await exists(root))
      ? join(dirname(root), `.${basename(root)}.arkvory-old-${randomUUID()}`)
      : root;
    await rename(old, dest);
    await syncDirectory(dirname(root));
  }
  await unlink(marker);
  await rmdir(swap);
  await syncDirectory(dirname(root));
}

/** The fallback stays addressable across both renames, including a process exit in between. */
export async function promoteTree(staging: string, root: string) {
  if (!(await exists(root))) {
    await rename(staging, root);
    await syncDirectory(dirname(root));
    return;
  }
  await assertDirectory(root);
  const swap = slot(root);
  await mkdir(swap, { mode: 0o700 });
  const marker = join(swap, 'owner.json');
  await saveJson(marker, { format: 'arkvory-tree-v1', root });
  await syncDirectory(dirname(root));
  const old = join(swap, 'previous');
  try {
    await rename(root, old);
    await syncDirectory(swap);
    await syncDirectory(dirname(root));
    await rename(staging, root);
    await syncDirectory(dirname(root));
  } catch (error) {
    await recoverTree(root);
    throw error;
  }
  await rm(old, { recursive: true, force: true });
  await unlink(marker);
  await rmdir(swap);
  await syncDirectory(dirname(root));
}
