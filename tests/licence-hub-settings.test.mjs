import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  hubSettings,
  recordStatistics,
  saveHubSettings,
} from '../apps/deploy/dist/hub-settings.js';
import { licenseEnvironment } from '../apps/deploy/dist/runtime.js';
import { readLicenceConfiguration } from '../packages/infrastructure/dist/licence-environment.js';
import {
  DEFAULT_LICENCE_HUB,
  readLicenceHubSettings,
} from '../packages/infrastructure/dist/licence-hub.js';
import { removeTestDirectory } from './helpers.mjs';

// `config/hub.json` has one writer (apps/deploy: console, `configure`, installer flag, update
// checks) and two readers: the update client and the licence client of the worker (ADR 0078).

async function installation(t) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-licence-hub-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  return { root, env: licenseEnvironment(root) };
}

test('the licence client reads the hub settings the console and configure save', async (t) => {
  const { root, env } = await installation(t);
  const path = env.ARKVORY_HUB_FILE;
  // The statistics answer of an administrator (console, `configure`, installer flag).
  await recordStatistics(root, true);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).format, 2);
  assert.deepEqual(await readLicenceHubSettings(path), DEFAULT_LICENCE_HUB);
  // `configure --hub-url … --update-channel beta`, then `--hub-off`.
  const answered = await hubSettings(root);
  await saveHubSettings(root, { ...answered, url: 'https://hub.example', channel: 'beta' });
  assert.deepEqual(await readLicenceHubSettings(path), {
    url: 'https://hub.example',
    project: 'arkvory',
  });
  await saveHubSettings(root, { ...answered, url: null });
  assert.deepEqual(await readLicenceHubSettings(path), { url: null, project: 'arkvory' });
  // The worker reads the same file at startup on every native installation.
  const configuration = await readLicenceConfiguration(env);
  assert.deepEqual(configuration?.hub, { url: null, project: 'arkvory' });
});

test('a format 1 file reads the same before and after the deployment migrates it', async (t) => {
  const { root, env } = await installation(t);
  const path = env.ARKVORY_HUB_FILE;
  const old = { format: 1, url: 'https://hub.example/', project: 'arkvory', channel: 'stable' };
  await writeFile(path, JSON.stringify({ ...old, statistics: false }));
  const expected = { url: 'https://hub.example', project: 'arkvory' };
  assert.deepEqual(await readLicenceHubSettings(path), expected);
  await hubSettings(root);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).format, 2, 'migrated');
  assert.deepEqual(await readLicenceHubSettings(path), expected);
});

test('the licence client keeps refusing damaged hub settings', async (t) => {
  const { env } = await installation(t);
  const path = env.ARKVORY_HUB_FILE;
  assert.deepEqual(await readLicenceHubSettings(path), DEFAULT_LICENCE_HUB, 'no file yet');
  const good = {
    format: 2,
    url: 'https://hub.proanima.net',
    project: 'arkvory',
    channel: 'stable',
    'statistics.enabled': false,
    'statistics.asked': null,
    install_id: null,
  };
  const refused = [
    [[good], /Invalid hub settings/],
    [{ ...good, format: 3 }, /Invalid hub settings/],
    [{ ...good, format: '2' }, /Invalid hub settings/],
    [{ url: good.url, project: good.project }, /Invalid hub settings/],
    [{ ...good, project: 'A B' }, /Invalid hub project/],
    [{ ...good, project: undefined }, /Invalid hub project/],
    [{ ...good, url: 42 }, /Invalid hub address/],
    [{ ...good, url: 'http://hub.example' }, /https origin/],
    [{ ...good, format: 1, url: 'https://u:p@hub.example' }, /https origin/],
  ];
  for (const [value, message] of refused) {
    await writeFile(path, JSON.stringify(value));
    await assert.rejects(readLicenceHubSettings(path), message, JSON.stringify(value));
  }
});
