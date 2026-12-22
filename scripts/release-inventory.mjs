import { lstat, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { releaseFiles, sha256, verifyReleaseFiles } from './release-files.mjs';
import { nativeFiles, verifyNativeFiles } from './native-files.mjs';
import { releaseKeys } from '../apps/deploy/dist/release-keys.js';
import { signRelease, verifyReleaseSignature } from '../apps/deploy/dist/release-signature.js';

const name = 'release-inventory.json';
export const inventoryFiles = [name, name + '.sig'];
const runtimeSignatures = ['latest.json', 'arkvory-release.json.sig'];
const catalog = [
  ...releaseFiles,
  'release-checksums.json',
  ...nativeFiles,
  ...runtimeSignatures,
].sort();

async function hashes(directory) {
  const files = {};
  for (const file of catalog) {
    const path = join(directory, file);
    const info = await lstat(path);
    if (!info.isFile() || info.size > 1024 ** 3) throw new Error('Invalid release asset: ' + file);
    files[file] = await sha256(path);
  }
  return files;
}

/** Release workstation only. Sign the actual bytes of every deliverable, including CLI and native. */
export async function signInventory(directory, version, commit, key, trusted = releaseKeys) {
  await verifyReleaseFiles(directory, version, commit, [...nativeFiles, ...runtimeSignatures]);
  await verifyNativeFiles(directory, version, commit);
  const bytes = Buffer.from(
    JSON.stringify({ format: 1, version, commit, files: await hashes(directory) }, null, 2) + '\n',
  );
  const signature = signRelease(bytes, key.privateKey, key.id, `file:${name}\tversion:${version}`);
  verifyReleaseSignature(bytes, signature, trusted);
  await writeFile(join(directory, name), bytes);
  await writeFile(join(directory, name + '.sig'), signature);
  await verifyInventory(directory, version, commit, trusted);
  return inventoryFiles.map((file) => join(directory, file));
}

export async function verifyInventory(directory, version, commit, trusted = releaseKeys) {
  const files = (await readdir(directory)).sort();
  if (JSON.stringify(files) !== JSON.stringify([...catalog, ...inventoryFiles].sort()))
    throw new Error('Unexpected or missing release assets');
  for (const file of inventoryFiles) {
    const info = await lstat(join(directory, file));
    if (!info.isFile() || info.size > 1024 ** 2) throw new Error('Invalid release inventory');
  }
  const bytes = await readFile(join(directory, name));
  verifyReleaseSignature(bytes, await readFile(join(directory, name + '.sig'), 'utf8'), trusted);
  const data = JSON.parse(bytes.toString('utf8'));
  if (
    data.format !== 1 ||
    data.version !== version ||
    data.commit !== commit ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    !/^[a-f0-9]{40}$/.test(commit)
  )
    throw new Error('Release inventory identity mismatch');
  const actual = await hashes(directory);
  if (JSON.stringify(data.files) !== JSON.stringify(actual))
    throw new Error('Signed release file checksum mismatch');
}
