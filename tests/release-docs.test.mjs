import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { copyReleaseDocs } from '../scripts/release-docs.mjs';

test('a release carries the documents without the interview mockups', async (context) => {
  await access('docs/discovery/media.html');
  const staging = await mkdtemp(join(tmpdir(), 'arkvory-release-docs-'));
  context.after(() => rm(staging, { recursive: true, force: true }));
  await copyReleaseDocs(staging);
  const expected = (await readdir('docs')).filter((name) => name !== 'discovery').sort();
  assert.deepEqual((await readdir(join(staging, 'docs'))).sort(), expected);
});

test('the packager copies documents only through the release filter', async () => {
  const packager = await readFile('scripts/package-release.mjs', 'utf8');
  assert.match(packager, /await copyReleaseDocs\(staging\);/);
  assert.doesNotMatch(packager, /cp\(\s*'docs'/);
});
