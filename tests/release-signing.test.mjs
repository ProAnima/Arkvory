import test from 'node:test';
import { publisher, shouldSignNative } from '../scripts/windows-publisher.mjs';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signRelease, verifyReleaseSignature } from '../apps/deploy/dist/release-signature.js';
import { releaseKeys } from '../apps/deploy/dist/release-keys.js';
import { signDirectory, signVerifiedDraft } from '../scripts/release-signing.mjs';
import { nativeFiles } from '../scripts/native-files.mjs';
import { releaseFiles } from '../scripts/release-files.mjs';
import { removeTestDirectory } from './helpers.mjs';
import { testKey } from './release-test-key.mjs';

test('a signature verifies only for the same bytes, comment and a built-in key', () => {
  const key = testKey();
  const bytes = Buffer.from('{"version":"1.2.3"}');
  const signature = signRelease(bytes, key.pem, key.id, 'timestamp:1\tfile:arkvory-release.json');
  verifyReleaseSignature(bytes, signature, key.trusted);
  assert.throws(
    () => verifyReleaseSignature(Buffer.from('{"version":"1.2.4"}'), signature, key.trusted),
    /not valid/,
  );
  const comment = signature.replace('file:arkvory-release.json', 'file:other.json');
  assert.throws(() => verifyReleaseSignature(bytes, comment, key.trusted), /not valid/);
  assert.throws(() => verifyReleaseSignature(bytes, signature, testKey().trusted), /unknown key/);
  // Another key presenting this key's id is still rejected by the signature itself.
  const impostor = testKey();
  const forged = signRelease(bytes, impostor.pem, key.id, 'timestamp:1');
  assert.throws(() => verifyReleaseSignature(bytes, forged, key.trusted), /not valid/);
  for (const broken of ['', 'untrusted comment: x\nAAAA\ntrusted comment: y\nAAAA'])
    assert.throws(() => verifyReleaseSignature(bytes, broken, key.trusted), /Invalid/);
});

test('the built-in keys are well formed', () => {
  assert.ok(releaseKeys.length >= 1);
  for (const key of releaseKeys) {
    assert.match(key.id, /^[0-9a-f]{16}$/);
    assert.equal(Buffer.from(key.publicKey, 'base64').length, 32);
  }
  assert.equal(new Set(releaseKeys.map((key) => key.id)).size, releaseKeys.length);
});

test('a signed release folder carries the signature and the hub manifest', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-signing-'));
  t.after(() => removeTestDirectory(directory));
  const key = testKey();
  const keyFile = join(directory, 'key.json');
  await writeFile(keyFile, JSON.stringify({ format: 1, id: key.id, privateKey: key.pem }));
  const manifest = Buffer.from(JSON.stringify({ version: '1.2.3', schema: 28 }));
  await writeFile(join(directory, 'arkvory-release.json'), manifest);
  await signDirectory(directory, keyFile, key.trusted);
  const signature = await readFile(join(directory, 'arkvory-release.json.sig'), 'utf8');
  verifyReleaseSignature(manifest, signature, key.trusted);
  const latest = JSON.parse(await readFile(join(directory, 'latest.json'), 'utf8'));
  assert.equal(latest.version, '1.2.3');
  assert.deepEqual(Object.keys(latest.platforms).sort(), ['linux-x86_64', 'windows-x86_64']);
  for (const platform of Object.values(latest.platforms)) {
    assert.equal(
      platform.url,
      'https://github.com/ProAnima/Arkvory/releases/download/v1.2.3/arkvory-release.json',
    );
    // Tauri's format: the base64 of the minisign signature file.
    assert.equal(Buffer.from(platform.signature, 'base64').toString(), signature);
  }
  // A key unknown to the released updaters must never produce a release.
  await assert.rejects(signDirectory(directory, keyFile), /unknown key/);
});

test('a draft is signed only when its manifest matches the version, the commit and the assets', async (t) => {
  const key = testKey();
  const commit = 'c'.repeat(40);
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  /** A draft as the release workflow uploads it; `change` alters the manifest before signing. */
  const draft = async (change = (manifest) => manifest) => {
    const directory = await mkdtemp(join(tmpdir(), 'arkvory-draft-'));
    t.after(() => removeTestDirectory(directory));
    const files = {};
    for (const name of releaseFiles.filter((file) => file !== 'arkvory-release.json'))
      files[name] = Buffer.from(`bytes of ${name}`);
    files['arkvory-release.json'] = Buffer.from(
      JSON.stringify(
        change({
          version: '1.2.3',
          commit,
          archiveSha256: sha(files['arkvory-runtime.zip']),
          setupSha256: sha(files['arkvory-setup.mjs']),
        }),
      ),
    );
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(directory, name), bytes);
    const inventory = Object.fromEntries(
      Object.entries(files).map(([name, bytes]) => [name, sha(bytes)]),
    );
    await writeFile(
      join(directory, 'release-checksums.json'),
      JSON.stringify({ format: 1, version: '1.2.3', commit, files: inventory }),
    );
    for (const platform of ['linux', 'win32']) {
      const names = nativeFiles.filter(
        (n) => !n.endsWith('.json') && n.endsWith('.exe') === (platform === 'win32'),
      );
      const checks = {};
      for (const name of names) {
        const bytes = Buffer.alloc(1024, name);
        await writeFile(join(directory, name), bytes);
        checks[name] = sha(bytes);
      }
      await writeFile(
        join(directory, `native-${platform}.json`),
        JSON.stringify({ version: '1.2.3', commit, files: checks }),
      );
    }
    return directory;
  };
  // The key file lives outside the draft: the draft must hold exactly the release assets.
  const keys = await mkdtemp(join(tmpdir(), 'arkvory-draft-key-'));
  t.after(() => removeTestDirectory(keys));
  const keyFile = join(keys, 'key.json');
  await writeFile(keyFile, JSON.stringify({ format: 1, id: key.id, privateKey: key.pem }));
  const sign = (directory, version = '1.2.3', at = commit) =>
    signVerifiedDraft(directory, version, at, keyFile, key.trusted);
  const unsigned = (directory) =>
    assert.rejects(access(join(directory, 'arkvory-release.json.sig')), { code: 'ENOENT' });

  const good = await draft();
  await sign(good);
  verifyReleaseSignature(
    await readFile(join(good, 'arkvory-release.json')),
    await readFile(join(good, 'arkvory-release.json.sig'), 'utf8'),
    key.trusted,
  );
  const { verifyInventory } = await import('../scripts/release-inventory.mjs');
  await verifyInventory(good, '1.2.3', commit, key.trusted);
  await assert.rejects(verifyInventory(good, '1.2.4', commit, key.trusted), /identity/);
  await assert.rejects(verifyInventory(good, '1.2.3', commit, testKey().trusted), /unknown key/);
  for (const name of [
    'arkvoryctl.mjs',
    'arkvory-remote.mjs',
    ...nativeFiles,
    'latest.json',
    'release-inventory.json',
  ]) {
    const path = join(good, name);
    const original = await readFile(path);
    await writeFile(path, Buffer.concat([original, Buffer.from('x')]));
    await assert.rejects(verifyInventory(good, '1.2.3', commit, key.trusted));
    await writeFile(path, original);
  }
  // A manifest replaced in the draft: another archive, another version, another commit.
  for (const change of [
    (manifest) => ({ ...manifest, archiveSha256: 'f'.repeat(64) }),
    (manifest) => ({ ...manifest, setupSha256: 'f'.repeat(64) }),
    (manifest) => ({ ...manifest, version: '9.9.9' }),
    (manifest) => ({ ...manifest, commit: 'd'.repeat(40) }),
  ]) {
    const directory = await draft(change);
    await assert.rejects(sign(directory), /Release manifest mismatch/);
    await unsigned(directory);
  }
  // The draft of another version or another commit than the one asked for.
  for (const [version, at] of [
    ['1.2.4', commit],
    ['1.2.3', 'e'.repeat(40)],
  ]) {
    const directory = await draft();
    await assert.rejects(sign(directory, version, at), /identity mismatch/);
    await unsigned(directory);
  }
  // An asset whose bytes differ from the inventory.
  const tampered = await draft();
  await writeFile(join(tampered, 'arkvory-runtime.zip'), 'other bytes');
  await assert.rejects(sign(tampered), /Checksum mismatch: arkvory-runtime\.zip/);
  await unsigned(tampered);
});
test('strict local artifact mode fails closed when the detached signature is missing', async (t) => {
  const { source } = await import('../apps/deploy/dist/staging.js');
  const dir = await mkdtemp(join(tmpdir(), 'arkvory-local-policy-'));
  t.after(() => removeTestDirectory(dir));
  const manifest = {
    format: 1,
    version: '1.2.3',
    commit: 'a'.repeat(40),
    schema: 52,
    archiveSha256: '2'.repeat(64),
    setupSha256: '3'.repeat(64),
  };
  await writeFile(join(dir, 'arkvory-release.json'), JSON.stringify(manifest));
  await assert.rejects(source(dir, null, dir, null, false, true), /signature required/i);
  assert.equal((await source(dir, null, dir)).release.version, '1.2.3');
  await writeFile(join(dir, 'arkvory-release.json.sig'), 'broken');
  for (const strict of [true, false])
    await assert.rejects(source(dir, null, dir, null, false, strict), /Invalid release signature/);
});

test('Windows publisher check rejects an unsigned installer before sealing a draft', async (t) => {
  if (process.platform !== 'win32') {
    assert.throws(() => publisher('verify', 'unused'), /Windows release workstation/);
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), 'arkvory-publisher-'));
  t.after(() => removeTestDirectory(dir));
  await writeFile(join(dir, 'Arkvory-Setup-x64.exe'), Buffer.alloc(1024));
  const previous = process.env.ARKVORY_WINDOWS_CERT_SHA256;
  process.env.ARKVORY_WINDOWS_CERT_SHA256 = '0'.repeat(64);
  try {
    assert.throws(
      () => publisher('verify', dir),
      /Invalid publisher signature on Arkvory-Setup-x64.exe/,
    );
  } finally {
    if (previous === undefined) delete process.env.ARKVORY_WINDOWS_CERT_SHA256;
    else process.env.ARKVORY_WINDOWS_CERT_SHA256 = previous;
  }
});

test('only an explicit release candidate may use the Windows publisher key', () => {
  const env = { ARKVORY_WINDOWS_CERT_SHA256: '0'.repeat(64) };
  assert.equal(shouldSignNative('fixture', 'output', env), false);
  env.ARKVORY_SIGN_NATIVE = '1';
  assert.throws(() => shouldSignNative('fixture', 'output', env), /explicitly selected/);
  env.ARKVORY_RELEASE_ARTIFACT = 'candidate';
  env.ARKVORY_NATIVE_ARTIFACT = 'output';
  assert.equal(shouldSignNative('candidate', 'output', env), true);
  assert.throws(() => shouldSignNative('fixture', 'output', env), /explicitly selected/);
  assert.throws(() => shouldSignNative('candidate', 'other', env), /explicitly selected/);
});
