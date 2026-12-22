import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { extractArchive } from '../../apps/deploy/dist/archive.js';
import { pinnedDownload } from '../../scripts/native-dependencies.mjs';

/**
 * The Node.js that Arkvory shipped until November 2026 (scripts/native-dependencies.mjs before
 * commit 20978f62): the state of an installation whose runtime no update has replaced yet.
 */
export const olderVersion = '24.21.0';
const archives = {
  'win-x64': [
    `https://nodejs.org/dist/v${olderVersion}/node-v${olderVersion}-win-x64.zip`,
    '158f7685b44de51f6c0df1d153526cbcd3e1bc739a8dfc607721cef75de9e541',
  ],
  'linux-x64': [
    `https://nodejs.org/dist/v${olderVersion}/node-v${olderVersion}-linux-x64.tar.xz`,
    'fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6',
  ],
};
export const downloads = resolve('.cache/native-downloads');

/** `executable` of the older version, unpacked into `directory`, and its verified archive. */
export async function olderNode(directory) {
  const windows = process.platform === 'win32';
  const platform = windows ? 'win-x64' : 'linux-x64';
  const archive = await pinnedDownload('nodeOlder', archives[platform], downloads);
  const unpacked = join(directory, 'older-node');
  const name = `node-v${olderVersion}-${platform}`;
  const member = windows ? `${name}/node.exe` : `${name}/bin/node`;
  if (windows) await extractArchive(archive, unpacked, (entry) => entry === member);
  else {
    await mkdir(unpacked);
    execFileSync('tar', ['-xJf', archive, '-C', unpacked, member], { stdio: 'inherit' });
  }
  return { archive, executable: join(unpacked, member) };
}
