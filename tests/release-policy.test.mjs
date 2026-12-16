import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { inspectReleaseWorkflow } from '../scripts/policy/release-workflow.mjs';
import { releaseFiles, sha256, verifyReleaseFiles } from '../scripts/release-files.mjs';

test('release workflow rejects privilege escalation, unchecked bytes and acceptance bypass', async () => {
  const original = await readFile('.github/workflows/release.yml', 'utf8');
  assert.deepEqual(inspectReleaseWorkflow(original), []);
  for (const mutate of [
    (w) => {
      delete w.jobs.native.environment;
    },
    (w) => {
      w.jobs.native.strategy.matrix.os = ['ubuntu-24.04', 'windows-2022'];
    },
    (w) => {
      delete w.jobs.native.steps.find((s) => s.run === 'npm run gate -- native-install').env
        .ARKVORY_SIGN_NATIVE;
    },
    (w) => {
      delete w.jobs.native.steps.find((s) => s.run === 'npm run gate -- native-install').env
        .ARKVORY_WINDOWS_CERT_SHA256;
    },
    (w) => {
      delete w.jobs.native.steps.find((s) => s.run === 'npm run gate -- native-install').env
        .ARKVORY_WINDOWS_TIMESTAMP_URL;
    },
    (w) => {
      w.jobs.native.steps.find((s) => s.run === 'npm run gate -- native-install').if = false;
    },
    (w) => {
      w.jobs.native.permissions = { contents: 'write' };
    },
    (w) => {
      w.jobs.publish.steps.find((s) => s.with?.pattern === 'native-*').with['run-id'] = 1;
    },
    (w) => {
      w.jobs.build.permissions = { contents: 'write' };
    },
    (w) => {
      w.jobs.publish.needs = ['build'];
    },
    (w) => {
      w.jobs.acceptance.strategy.matrix.os = ['ubuntu-24.04'];
    },
    (w) => {
      w.jobs.acceptance.env = {};
    },
    (w) => {
      w.jobs.publish.steps.push({ run: 'npm ci' });
    },
    (w) => {
      w.jobs.publish.steps.find((s) => s.uses?.startsWith('actions/download-artifact')).with[
        'run-id'
      ] = 123;
    },
    (w) => {
      w.jobs.build.steps.find((s) => s.run === 'npm run build').if = 'false';
    },
    (w) => {
      delete w.jobs.admission;
    },
    (w) => {
      delete w.jobs.build.needs;
    },
    (w) => {
      w.jobs.admission.steps.find((s) => s.run === 'node scripts/release-admission.mjs').if =
        'false';
    },
    (w) => {
      w.jobs.admission.permissions = { contents: 'write', actions: 'read' };
    },
    (w) => {
      w.jobs.admission.steps.unshift({ run: 'npm ci' });
    },
    (w) => {
      w.jobs.publish.needs = ['build', 'acceptance', 'native'];
    },
    (w) => {
      w.jobs.publish.if = 'always()';
    },
    (w) => {
      w.jobs.admission.if = 'always()';
    },
    (w) => {
      w.jobs.unchecked = { permissions: { contents: 'write' }, steps: [] };
    },
  ]) {
    const workflow = parse(original);
    mutate(workflow);
    assert.ok(inspectReleaseWorkflow(stringify(workflow)).length);
  }
});
test('release inventory binds all launchers and runtime bytes to the tested commit', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-release-policy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const name of releaseFiles) await writeFile(join(directory, name), 'test fixture');
  const manifest = {
    version: '1.2.3',
    commit: 'a'.repeat(40),
    archiveSha256: await sha256(join(directory, 'arkvory-runtime.zip')),
    setupSha256: await sha256(join(directory, 'arkvory-setup.mjs')),
  };
  await writeFile(join(directory, 'arkvory-release.json'), JSON.stringify(manifest));
  const files = {};
  for (const name of releaseFiles) files[name] = await sha256(join(directory, name));
  await writeFile(
    join(directory, 'release-checksums.json'),
    JSON.stringify({ format: 1, ...manifest, files }),
  );
  await verifyReleaseFiles(directory, manifest.version, manifest.commit);
  await assert.rejects(verifyReleaseFiles(directory, manifest.version, 'b'.repeat(40)), /identity/);
  await writeFile(join(directory, 'Arkvory-Windows.zip'), 'tampered launcher');
  await assert.rejects(
    verifyReleaseFiles(directory, manifest.version, manifest.commit),
    /Checksum/,
  );
  await writeFile(join(directory, 'unexpected.exe'), 'unreviewed');
  await assert.rejects(
    verifyReleaseFiles(directory, manifest.version, manifest.commit),
    /Unexpected/,
  );
});
