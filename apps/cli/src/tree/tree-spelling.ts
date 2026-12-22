import { lstat, readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { CliError } from '../errors.js';
import { isMissing } from '../local-files.js';
import { foldTreePath, treePath } from './tree-paths.js';
import type { SourceEntry } from './tree-source.js';

async function identity(path: string) {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/**
 * Use the volume's own lookup, including per-directory case sensitivity. A folded name
 * alone never authorizes a rename. On a sensitive volume the new name really is missing.
 */
async function align(parent: string, name: string, candidates: readonly string[]) {
  const path = join(parent, name);
  const target = await identity(path);
  if (!target) return;
  for (const candidate of candidates) {
    const actual = join(parent, candidate);
    const previous = await identity(actual);
    if (previous && previous.dev === target.dev && previous.ino === target.ino) {
      await rename(actual, path);
      return;
    }
  }
  // An unrecognized alias (e.g. a DOS short name) must never be treated as an extra.
  throw new CliError('path_conflict', 6);
}

/** Align parents first, without traversing links. Read each directory at most once. */
export async function alignTree(
  root: string,
  entries: readonly SourceEntry[],
  signal: AbortSignal,
) {
  // Retain at most one suffix per entry. Do not materialize every absolute prefix of a
  // 100,000-entry archive just to discover that the destination directories are absent.
  const pending = [{ parent: root, paths: entries.map((entry) => treePath(entry.path)) }];
  while (pending.length) {
    signal.throwIfAborted();
    const current = pending.pop();
    if (!current) break;
    const { parent, paths } = current;
    const directory = await identity(parent);
    if (!directory?.isDirectory() || directory.isSymbolicLink()) continue;
    const items = await readdir(parent);
    const exact = new Set(items);
    const byKey = new Map<string, string[]>();
    for (const item of items) {
      const key = foldTreePath(item);
      const list = byKey.get(key) ?? [];
      list.push(item);
      byKey.set(key, list);
    }
    const children = new Map<string, string[]>();
    for (const path of paths) {
      const cut = path.indexOf('/');
      const name = cut < 0 ? path : path.slice(0, cut);
      const rest = children.get(name) ?? [];
      if (cut >= 0) rest.push(path.slice(cut + 1));
      children.set(name, rest);
    }
    for (const [name, rest] of children) {
      signal.throwIfAborted();
      if (!exact.has(name)) await align(parent, name, byKey.get(foldTreePath(name)) ?? []);
      if (rest.length) pending.push({ parent: join(parent, name), paths: rest });
    }
  }
}
