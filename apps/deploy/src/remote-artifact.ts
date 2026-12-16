import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeInventory } from './native-inventory.js';
import { metadataLimit, nativeInstallerLimit } from './release-http.js';
import type { ReleaseKey } from './release-signature.js';
import { RemoteError } from './remote-model.js';
import type { RemoteTarget } from './remote-model.js';
import { nativeAsset } from './remote-target.js';

/** Check the opened regular file and bound the read even if the file grows after stat. */
async function* bytes(path: string, limit: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const entry = await lstat(path);
  if (!entry.isFile() || entry.size > limit) throw new RemoteError('artifact');
  const file = await open(
    path,
    process.platform === 'win32'
      ? 'r'
      : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (!info.isFile() || info.dev !== entry.dev || info.ino !== entry.ino || info.size > limit)
      throw new RemoteError('artifact');
    let size = 0;
    // end is inclusive. Read at most one extra byte to detect growth.
    for await (const raw of file.createReadStream({ signal, autoClose: false, end: limit })) {
      const chunk: unknown = raw;
      if (!(chunk instanceof Uint8Array)) throw new RemoteError('artifact');
      size += chunk.length;
      if (size > limit) throw new RemoteError('artifact');
      yield chunk;
    }
    if (size !== info.size) throw new RemoteError('artifact');
  } finally {
    await file.close();
  }
}

async function metadata(path: string, signal: AbortSignal) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of bytes(path, metadataLimit, signal)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** The workflow owns the private stage and removes it on success, failure and cancellation. */
export async function localInstaller(
  directory: string,
  stage: string,
  target: RemoteTarget,
  signal: AbortSignal,
  keys: readonly ReleaseKey[],
) {
  const name = nativeAsset(target);
  const inventory = join(directory, 'release-inventory.json');
  const path = join(stage, name);
  try {
    const { version, hash } = nativeInventory(
      await metadata(inventory, signal),
      (await metadata(inventory + '.sig', signal)).toString('utf8'),
      keys,
      name,
    );
    // SFTP must never reopen a replaceable path in the operator's release directory.
    const digest = createHash('sha256');
    async function* installer() {
      for await (const chunk of bytes(join(directory, name), nativeInstallerLimit, signal)) {
        digest.update(chunk);
        yield chunk;
      }
    }
    await writeFile(path, installer(), { flag: 'wx', mode: 0o600, signal });
    if (digest.digest('hex') !== hash) throw new RemoteError('checksum');
    return { path, hash, version };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof RemoteError) throw error;
    throw new RemoteError('artifact');
  }
}
