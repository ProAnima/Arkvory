import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const candidate = resolve(process.env.ARKVORY_NATIVE_ARTIFACT ?? 'test-results/native-candidate');

export const newer = (version, than) => {
  const [a, b] = [version, than].map((text) => text.split('.').map(Number));
  for (let index = 0; index < 3; index++)
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
  return false;
};

/**
 * The candidate's native packages when it is newer than the previous release: a release run, or
 * ARKVORY_CANDIDATE_VERSION of the native-package gate. Otherwise that gate packaged 0.0.1, which
 * the updater refuses as a downgrade: the same code is packaged again as the next minor version.
 */
export async function upgradeCandidate(previousVersion, work) {
  const listing = JSON.parse(
    await readFile(join(candidate, `native-${process.platform}.json`), 'utf8'),
  );
  if (newer(listing.version, previousVersion))
    return { version: listing.version, directory: candidate };
  const [major, minor] = previousVersion.split('.').map(Number);
  const version = `${String(major)}.${String(minor + 1)}.0`;
  const base = join(work, 'base');
  const directory = join(work, 'native');
  assert.ok(process.env.npm_execpath, 'Run through npm gate');
  const npm = [process.env.npm_execpath, 'run', 'release:package', '--', version, base];
  execFileSync(process.execPath, npm, { stdio: 'inherit' });
  execFileSync(process.execPath, ['scripts/package-native.mjs', base, directory], {
    stdio: 'inherit',
  });
  return { version, directory };
}
