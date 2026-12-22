import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { RemoteSsh, discoverHost } from '../../apps/deploy/dist/remote-ssh.js';
import {
  inspectTarget,
  makeRemoteStage,
  nativeAsset,
  removeRemoteStage,
} from '../../apps/deploy/dist/remote-target.js';
import { openTunnel } from '../../apps/deploy/dist/remote-tunnel.js';
import { account, blobBytes, distributions, startHost } from './openssh-host.mjs';

/**
 * The SSH adapter of Remote Setup against the OpenSSH server of real distributions. Every other
 * test of the adapter talks to `ssh2.Server`, the same library on both ends, which cannot show
 * that the library and OpenSSH disagree. Failures name codes and sizes, never credentials.
 */
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const megabyte = 1024 ** 2;

function input(host, listener, credentials = { password: host.password }) {
  return {
    host: '127.0.0.1',
    port: host.ports[listener],
    username: account,
    password: '',
    privateKey: '',
    passphrase: '',
    platform: 'linux',
    githubToken: '',
    ...credentials,
  };
}

/** A session that the end of the test closes, whatever happens in between. */
async function session(t, options, fingerprint) {
  const ssh = new RemoteSsh();
  t.after(() => ssh.close());
  await ssh.connect(options, fingerprint);
  return ssh;
}

async function refused(options, fingerprint) {
  const ssh = new RemoteSsh();
  try {
    await assert.rejects(ssh.connect(options, fingerprint), { code: 'ssh' });
  } finally {
    ssh.close();
  }
}

async function trust(t, host) {
  const own = await host.run(
    'for key in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$key"; done',
  );
  const known = own.split('\n').map((line) => line.split(' ')[1]);
  let fingerprint = '';
  await t.test('the discovered fingerprint is a host key of the server', async () => {
    fingerprint = await discoverHost(input(host, 'defaults'));
    assert.ok(known.includes(fingerprint), `${fingerprint} is not one of ${known.join(', ')}`);
  });
  await t.test('a host with another key receives no user name and no credentials', async () => {
    await refused(input(host, 'defaults'), 'SHA256:' + 'A'.repeat(43));
    // Neither discovery nor the refused connection may reach authentication.
    assert.doesNotMatch(await host.log('defaults'), /userauth-request|arkvory-host-check/);
  });
  // OpenSSH 9.8 and later locks a source out after 15 points of penalties: 1 for a connection
  // without authentication, 5 for a failed one. The refusals of this listener stay below that.
  await t.test('a wrong password is refused', () =>
    refused(input(host, 'defaults', { password: randomBytes(18).toString('hex') }), fingerprint),
  );
  await t.test('a key outside authorized_keys is refused', () =>
    refused(
      input(host, 'defaults', { privateKey: host.privateKeys.stranger, passphrase: '' }),
      fingerprint,
    ),
  );
  return fingerprint;
}

async function signIn(t, host, fingerprint) {
  const whoami = async (t, options) => {
    const ssh = await session(t, options, fingerprint);
    assert.equal(await ssh.exec('id -un'), options.username);
    ssh.close();
  };
  await t.test('password', async (t) => {
    await whoami(t, input(host, 'defaults'));
    // The log does show authentication, so its absence in `trust` means something.
    assert.match(await host.log('defaults'), new RegExp(`userauth-request for user ${account} `));
  });
  for (const name of ['ed25519', 'rsa', 'ed25519-sealed', 'rsa-sealed'])
    await t.test(`key ${name}`, (t) => {
      const passphrase = name.endsWith('-sealed') ? host.passphrase : '';
      return whoami(t, input(host, 'defaults', { privateKey: host.privateKeys[name], passphrase }));
    });
  await t.test('an encrypted key does not open with another passphrase', async () => {
    const ssh = new RemoteSsh();
    const options = input(host, 'defaults', {
      privateKey: host.privateKeys['rsa-sealed'],
      passphrase: 'another',
    });
    await assert.rejects(ssh.connect(options, fingerprint), /passphrase/);
    ssh.close();
  });
}

async function commands(t, host, ssh, fingerprint) {
  await t.test('inspectTarget: sudo user and root, new and installed', async (t) => {
    const target = { platform: 'linux', packaging: host.distribution.packaging };
    assert.deepEqual(await inspectTarget(ssh, 'linux'), { ...target, installed: false });
    await host.run('mkdir -p /opt/proanima-arkvory; touch /opt/proanima-arkvory/installation.json');
    const root = await session(
      t,
      { ...input(host, 'defaults', { privateKey: host.privateKeys.ed25519 }), username: 'root' },
      fingerprint,
    );
    assert.deepEqual(await inspectTarget(root, 'linux'), { ...target, installed: true });
  });
  await t.test('standard input: 5 MB of multibyte text, and an exact echo', async () => {
    const text = 'Пароль-驗證'.repeat(260_000);
    assert.equal((await ssh.exec('sha256sum', text)).split(' ')[0], sha256(text));
    assert.equal(await ssh.exec('cat', 'Ключ 驗證 €'), 'Ключ 驗證 €');
  });
  await t.test('a non-zero exit code and a signal are failures', async () => {
    await assert.rejects(ssh.exec('exit 3'), { code: 'command' });
    await assert.rejects(ssh.exec('kill -9 $$'), { code: 'command' });
  });
  await t.test('output: 64 KiB pass, one more byte fails, stderr is dropped', async () => {
    const print = (bytes) => `head -c ${bytes} /dev/zero | tr '\\0' x`;
    assert.equal(await ssh.exec(print(65_536)), 'x'.repeat(65_536));
    await assert.rejects(ssh.exec(print(65_537)), { code: 'command' });
    await assert.rejects(ssh.exec(print(5 * megabyte)), { code: 'command' });
    assert.equal(await ssh.exec(`${print(5 * megabyte)} >&2; echo done`), 'done');
  });
}

/** Uploads through the stage Remote Setup makes and checks the file from the server's side. */
async function transfer(t, host, ssh, bytes) {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-openssh-'));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  const [file, other] = [join(directory, 'installer'), join(directory, 'other')];
  const data = randomBytes(bytes);
  await Promise.all([writeFile(file, data), writeFile(other, 'other content')]);
  const target = {
    platform: 'linux',
    packaging: host.distribution.packaging,
    installed: false,
  };
  const stage = await makeRemoteStage(ssh, target);
  const path = `${stage}/${nativeAsset(target)}`;
  const uploaded = async () => {
    assert.equal(await ssh.exec(`stat -c '%a %U %s' ${path}`), `600 ${account} ${bytes}`);
    assert.equal((await ssh.exec(`sha256sum ${path}`)).split(' ')[0], sha256(data));
  };
  await ssh.upload(file, path);
  await uploaded();
  // An existing file is never replaced, and the refusal does not cost the connection.
  await assert.rejects(ssh.upload(other, path), { code: 'transfer' });
  await uploaded();
  await removeRemoteStage(ssh, target, stage);
  await assert.rejects(ssh.exec(`test -e ${stage}`), { code: 'command' });
}

async function download(t, host, ssh) {
  const tunnel = await openTunnel(ssh);
  t.after(tunnel.close);
  const response = await fetch(tunnel.url + '/blob', { signal: AbortSignal.timeout(60_000) });
  const data = Buffer.from(await response.arrayBuffer());
  assert.equal(data.length, blobBytes);
  assert.equal(sha256(data), (await host.run('sha256sum /srv/www/blob')).split(' ')[0]);
}

/** A raw connection through the tunnel; `closed` settles when the tunnel or the server ends it. */
async function dial(t, url) {
  const socket = connect(Number(new URL(url).port), '127.0.0.1');
  t.after(() => socket.destroy());
  socket.on('error', () => undefined);
  const closed = new Promise((resolve) => socket.once('close', resolve));
  await once(socket, 'connect');
  return { socket, closed };
}

async function hold(t, url) {
  const connection = await dial(t, url);
  connection.socket.write('GET /small HTTP/1.1\r\nHost: arkvory\r\n\r\n');
  const [data] = await once(connection.socket, 'data', { signal: AbortSignal.timeout(15_000) });
  assert.match(String(data), /^HTTP\/1\.1 200 /);
  return connection;
}

async function tunnels(t, host, ssh) {
  await t.test('tunnel: a large download from 127.0.0.1:8080', (t) => download(t, host, ssh));
  await t.test('tunnel: 200 requests and aborted downloads leave the session alive', async (t) => {
    const tunnel = await openTunnel(ssh);
    t.after(tunnel.close);
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        const abort = new AbortController();
        const response = await fetch(tunnel.url + '/blob', { signal: abort.signal });
        await response.body.getReader().read();
        abort.abort();
      }),
    );
    // Sixteen at a time: the tunnel refuses more than 32 connections on purpose (next test).
    for (let round = 0; round < 13; round++)
      await Promise.all(
        Array.from({ length: 16 }, async () => {
          const response = await fetch(tunnel.url + '/small', {
            signal: AbortSignal.timeout(15_000),
          });
          assert.equal((await response.text()).trim(), 'ok');
        }),
      );
    assert.equal(await ssh.exec('echo alive'), 'alive');
  });
  await t.test('tunnel: 32 connections work at once, the next one is closed', async (t) => {
    const tunnel = await openTunnel(ssh);
    t.after(tunnel.close);
    await Promise.all(Array.from({ length: 32 }, () => hold(t, tunnel.url)));
    const extra = await dial(t, tunnel.url);
    await extra.closed;
    assert.equal(extra.socket.bytesRead, 0);
  });
}

async function variants(t, host) {
  const exercise = async (t, listener) => {
    const options = input(host, listener);
    const ssh = await session(t, options, await discoverHost(options));
    await transfer(t, host, ssh, 16 * megabyte);
    await download(t, host, ssh);
    ssh.close();
    return host.log(listener);
  };
  await t.test('a server with chacha20-poly1305@openssh.com only', async (t) => {
    const ciphers = (await exercise(t, 'chacha')).match(/kex: \S+ cipher: \S+/g);
    assert.ok(ciphers.length > 0);
    assert.ok(ciphers.every((line) => line.endsWith(' chacha20-poly1305@openssh.com')));
  });
  await t.test('a server that changes keys after every megabyte', async (t) => {
    const changes = (await exercise(t, 'rekey')).match(/SSH2_MSG_NEWKEYS received/g).length;
    t.diagnostic(`${changes} key exchanges`);
    assert.ok(changes > 20, `only ${changes} key exchanges`);
  });
  if (!host.distribution.postQuantum) return;
  await t.test('a server with mlkem768x25519-sha256 only', async (t) => {
    await exercise(t, 'mlkem');
  });
}

async function disconnects(t, host, fingerprint) {
  await t.test('a command over its time limit closes the session', async (t) => {
    const ssh = await session(t, input(host, 'defaults'), fingerprint);
    await assert.rejects(ssh.exec('sleep 30', '', 300), { code: 'timeout' });
    assert.equal(ssh.active, false);
    await assert.rejects(ssh.exec('true'), { code: 'disconnected' });
  });
  // $PPID of a command is the sshd process that owns the connection.
  await t.test('the server drops the connection: command and tunnel', async (t) => {
    const ssh = await session(t, input(host, 'defaults'), fingerprint);
    const tunnel = await openTunnel(ssh);
    t.after(tunnel.close);
    const held = await hold(t, tunnel.url);
    await assert.rejects(ssh.exec('kill -9 $PPID; sleep 30', '', 15_000), {
      code: 'disconnected',
    });
    await held.closed;
    assert.equal(ssh.active, false);
    const late = await dial(t, tunnel.url);
    await late.closed;
    assert.equal(late.socket.bytesRead, 0);
  });
}

async function interruptedUpload(t, host, fingerprint) {
  const ssh = await session(t, input(host, 'defaults'), fingerprint);
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-openssh-'));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  // Far more than the connection moves before it is cut; the file holds no real data.
  const file = join(directory, 'large');
  const handle = await open(file, 'w');
  await handle.truncate(1024 * megabyte);
  await handle.close();
  const owner = await ssh.exec('echo $PPID');
  const path = `/var/tmp/arkvory-${randomBytes(8).toString('hex')}`;
  // ssh2 1.17 left the upload pending for ever here, past its time limit and close().
  await Promise.all([
    assert.rejects(ssh.upload(file, path), { code: 'transfer' }),
    host.run(`until test -s ${path}; do sleep 0.05; done; kill -9 ${owner}`),
  ]);
  assert.equal(ssh.active, false);
}

async function acceptance(t, distribution) {
  const host = await startHost(distribution, (cleanup) => t.after(cleanup));
  t.diagnostic(await host.run('/usr/sbin/sshd -V 2>&1'));
  const fingerprint = await trust(t, host);
  await signIn(t, host, fingerprint);
  const ssh = await session(t, input(host, 'defaults'), fingerprint);
  await commands(t, host, ssh, fingerprint);
  await t.test('upload: mode 600, exact bytes, no overwrite', (t) =>
    transfer(t, host, ssh, 32 * megabyte),
  );
  await tunnels(t, host, ssh);
  await variants(t, host);
  await disconnects(t, host, fingerprint);
  await t.test('the server drops the connection: upload', { timeout: 30_000 }, (t) =>
    interruptedUpload(t, host, fingerprint),
  );
  const negotiated = (await host.log('defaults')).match(
    /kex: (algorithm|client->server cipher): \S+/g,
  );
  t.diagnostic([...new Set(negotiated)].join('; '));
}

test('Remote Setup over real OpenSSH', { concurrency: true, timeout: 12 * 60_000 }, async (t) => {
  await Promise.all(
    distributions.map((distribution) =>
      t.test(distribution.name, (t) => acceptance(t, distribution)),
    ),
  );
});
