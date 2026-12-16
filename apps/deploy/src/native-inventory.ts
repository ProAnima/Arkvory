import { record, version } from './model.js';
import { verifyReleaseSignature } from './release-signature.js';
import type { ReleaseKey } from './release-signature.js';

/** The hash used before executing a remote installer must itself be authenticated. */
export function nativeInventory(
  bytes: Buffer,
  signature: string,
  keys: readonly ReleaseKey[],
  name: string,
) {
  verifyReleaseSignature(bytes, signature, keys);
  const manifest = record(JSON.parse(bytes.toString('utf8')));
  const hash = record(manifest['files'])[name];
  const selected = version(String(manifest['version']));
  if (
    manifest['format'] !== 1 ||
    typeof hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    typeof manifest['commit'] !== 'string' ||
    !/^[a-f0-9]{40}$/.test(manifest['commit'])
  )
    throw new Error('Native release identity mismatch');
  return { version: selected, hash };
}
