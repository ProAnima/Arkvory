import { execFileSync } from 'node:child_process';
import { readFile, writeFile, access, mkdtemp, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { verifyNativeFiles } from '../../scripts/native-files.mjs';
import { exerciseRpm } from './native-rpm.mjs';
import { exerciseWindowsUpgrade } from './windows-upgrade.mjs';
import { exerciseClient } from './client-install.mjs';
import { exerciseRemoteAccess } from './remote-access.mjs';
import { exerciseUpdateControl } from './update-control.mjs';
import { exerciseNativeHang, exerciseNativeRecovery } from './native-recovery.mjs';
import { exerciseNativeRuntime } from './native-runtime.mjs';
import { requireDisposableHost } from './disposable-host.mjs';
import { committedPoint, exerciseInstalledBackup, removeGateVault } from './native-backup.mjs';
import { vaultReported, waitForAgent } from './backup-acceptance.mjs';
import { excludedRanges } from '../../apps/deploy/dist/port-reservation.js';

/** apt-daily on a fresh runner holds the dpkg lock for minutes: wait for it instead of failing. */
const APT = ['-o', 'DPkg::Lock::Timeout=600'];

// This gate uses production service names only on disposable CI machines, never a developer workstation.
requireDisposableHost('Native installation acceptance');
const windows = process.platform === 'win32';
const output = resolve(process.env.ARKVORY_NATIVE_ARTIFACT ?? 'test-results/native-candidate');
const manifest = JSON.parse(
  await readFile(join(output, `native-${process.platform}.json`), 'utf8'),
);
await verifyNativeFiles(
  output,
  manifest.version,
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  [process.platform],
);
const root = windows ? join(process.env.ProgramData, 'ProAnima/Arkvory') : '/opt/proanima-arkvory';
await exerciseClient(output, manifest.version);
await assert.rejects(
  access(join(root, 'installation.json')),
  /ENOENT/,
  'Never overwrite an installed Arkvory',
);
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'),
);
const run = (file, args) =>
  execFileSync(file, args, { env, stdio: 'inherit', windowsHide: true, timeout: 300000 });
const read = async (path) => {
  if (!windows) return execFileSync('sudo', ['cat', path], { encoding: 'utf8' });
  const bytes = await readFile(path);
  // Windows PowerShell 5 redirects to UTF-16; decode before redacting diagnostics.
  return bytes[0] === 0xff && bytes[1] === 0xfe
    ? bytes.subarray(2).toString('utf16le')
    : bytes.toString('utf8');
};
// Outside the installation root and outside the systemd sandbox's private trees.
const vault = windows
  ? join(process.env.ProgramData, `arkvory-vault-gate-${process.pid}`)
  : `/srv/arkvory-vault-gate-${process.pid}`;
let backupPoint = null;
let databasePort = null;
const exclusionMarker = join(root, 'database/port-exclusion');
/** The single-port exclusions an administrator (here: the installer) added. */
const excludedPorts = () =>
  excludedRanges(
    execFileSync('netsh.exe', ['int', 'ipv4', 'show', 'excludedportrange', 'protocol=tcp'], {
      encoding: 'utf8',
      windowsHide: true,
    }),
  )
    .filter((range) => range.administered && range.start === range.end)
    .map((range) => range.start);
const temporary = await mkdtemp(join(tmpdir(), 'arkvory-owner-gate-'));
const password = randomBytes(24).toString('hex');
const ownerFile = join(temporary, 'owner.json');
await writeFile(ownerFile, JSON.stringify({ name: 'native-owner', password }), { mode: 0o600 });
const setupLog = join(tmpdir(), 'arkvory-setup.log');
const started = Date.now();
try {
  if (windows) {
    run('icacls.exe', [ownerFile, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F']);
    // ADR 0099: ProAnima Setup takes the owner file only in a silent install (--owner-file).
    run(join(output, 'Arkvory-Setup-x64.exe'), ['--silent', '--owner-file', ownerFile]);
  } else run('sudo', ['apt-get', ...APT, 'install', '-y', join(output, 'Arkvory-amd64.deb')]);
  const token = await read(join(root, 'config/bootstrap-token.txt'));
  const response = await fetch('http://127.0.0.1:8080/health/ready', {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  assert.equal((await fetch('http://127.0.0.1:8080/console/')).status, 200);
  console.log(`Initial native readiness in ${Math.round((Date.now() - started) / 1000)} seconds`);
  await exerciseUpdateControl(token, async () => {
    if (windows)
      run('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Start-ScheduledTask -TaskName ProAnimaArkvoryUpdate',
      ]);
    else run('sudo', ['systemctl', 'start', 'arkvory-update.service']);
  });
  // Subsequent installer-conflict tests own the lock deliberately; keep the periodic job idle.
  if (windows)
    run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Disable-ScheduledTask -TaskName ProAnimaArkvoryUpdate | Out-Null',
    ]);
  else run('sudo', ['systemctl', 'stop', 'arkvory-update.timer']);
  backupPoint = await exerciseInstalledBackup(root, vault, token, run);
  await exerciseNativeRecovery(root, token, read);
  await exerciseNativeHang(token);
  if (windows) {
    const login = await fetch('http://127.0.0.1:8080/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'native-owner', password }),
    });
    assert.equal(login.status, 200);
    const session = await login.json();
    const identity = await fetch('http://127.0.0.1:8080/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    assert.equal(identity.status, 200);
    assert.deepEqual((await identity.json()).grants, [
      { repository: 'releases', permissions: ['read', 'write'] },
    ]);
    await assert.rejects(access(ownerFile), /ENOENT/, 'Consumed password file must be deleted');
  }
  const configuration = JSON.parse(await read(join(root, 'config/runtime.json')));
  await exerciseRemoteAccess();
  // The managed database listens on loopback at the port chosen during installation: on Windows
  // below the range the system reserves at boot, elsewhere 54329 when it is free.
  const database = new URL(configuration.ARKVORY_DATABASE_URL);
  assert.equal(database.hostname, '127.0.0.1');
  assert.equal(database.pathname, '/arkvory');
  const port = Number(database.port);
  assert.ok(
    windows ? port >= 45329 && port < 45349 : port === 54329 || (port >= 45329 && port < 45349),
    database.port,
  );
  if (windows) {
    // Excluded persistently by the installer, so a range Hyper-V or WinNAT reserves at a later
    // boot cannot take it; the database answering below proves it still binds the port.
    databasePort = port;
    assert.ok(excludedPorts().includes(port), 'The database port must be excluded');
    assert.equal(await read(exclusionMarker), String(port));
  }
  const pg = windows ? join(root, 'runtime/postgres/bin/psql.exe') : 'psql';
  const restricted = execFileSync(
    pg,
    ['-X', '-At', '-c', 'SELECT rolsuper FROM pg_roles WHERE rolname=current_user'],
    {
      env: {
        ...env,
        PGHOST: '127.0.0.1',
        PGPORT: database.port,
        PGUSER: 'arkvory',
        PGDATABASE: 'arkvory',
        PGPASSWORD: new URL(configuration.ARKVORY_DATABASE_URL).password,
      },
      encoding: 'utf8',
      windowsHide: true,
    },
  );
  assert.equal(restricted.trim(), 'f');
  const before = await read(join(root, 'config/runtime.json'));
  const ownerBefore = await read(join(root, 'database/owner-password'));
  // Re-running the same installer is repair, not credential/data replacement.
  const reinstall = () => {
    if (windows) run(join(output, 'Arkvory-Setup-x64.exe'), ['--silent']);
    else
      run('sudo', [
        'apt-get',
        ...APT,
        'install',
        '--reinstall',
        '-y',
        join(output, 'Arkvory-amd64.deb'),
      ]);
  };
  reinstall();
  assert.equal(await read(join(root, 'config/runtime.json')), before);
  assert.equal(await read(join(root, 'database/owner-password')), ownerBefore);
  // Repair keeps the configured vault and the agent comes back with it.
  const agentReports = (when) =>
    waitForAgent(
      token.trim(),
      (status) => vaultReported(status) && status.vault.id === backupPoint.vaultId,
      `The backup agent must report its vault after ${when}`,
    );
  await agentReports('repair');
  await exerciseNativeRuntime({ root, token, read, reinstall, temporary });
  await agentReports('a Node.js update');
  if (windows) {
    // Simulate a concurrent updater: the EXE must return failure without stopping healthy services.
    const lock = join(root, 'operation.lock');
    await writeFile(lock, 'native acceptance conflict', { flag: 'wx' });
    try {
      assert.throws(
        () => run(join(output, 'Arkvory-Setup-x64.exe'), ['--silent']),
        (error) => error.status === 1,
      );
    } finally {
      await unlink(lock);
    }
    assert.equal(
      (
        await fetch('http://127.0.0.1:8080/health/ready', {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
      200,
    );
  }
  console.log(
    `Native lifecycle checks completed in ${Math.round((Date.now() - started) / 1000)} seconds`,
  );
} catch (error) {
  if (windows) {
    try {
      // The manifest's log: every step's command line and output, never the owner code.
      console.error((await readFile(setupLog, 'utf8')).slice(-12000));
    } catch (failure) {
      if (failure.code !== 'ENOENT') console.error('Cannot read setup diagnostic');
    }
    for (const name of [
      'bootstrap.log',
      'database/arkvory-database.err.log',
      'database/arkvory-database.wrapper.log',
      'logs/arkvory-backup.out.log',
      'logs/arkvory-backup.err.log',
    ]) {
      try {
        console.error(
          (await read(join(root, name)))
            .slice(-16000)
            .replace(/postgres(?:ql)?:\/\/\S+/g, '[database URL]')
            .replace(/\b[a-f0-9]{40,}\b/gi, '[secret]'),
        );
      } catch (failure) {
        if (failure.code !== 'ENOENT') console.error('Cannot read installer diagnostic');
      }
    }
  } else
    execFileSync(
      'sudo',
      [
        'journalctl',
        '-u',
        'arkvory-database',
        '-u',
        'arkvory-api',
        '-u',
        'arkvory-backup',
        '-n',
        '120',
        '--no-pager',
      ],
      { stdio: 'inherit' },
    );
  throw error;
} finally {
  if (windows) {
    const uninstaller = join(
      process.env.ProgramW6432 ?? process.env.ProgramFiles,
      'Arkvory/uninstall.exe',
    );
    try {
      await access(uninstaller);
      run(uninstaller, ['--uninstall', '--silent']);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  } else run('sudo', ['apt-get', ...APT, 'remove', '-y', 'proanima-arkvory']);
}
await read(join(root, 'database/cluster/PG_VERSION'));
if (databasePort !== null) {
  assert.ok(!excludedPorts().includes(databasePort), 'Uninstall must release the port exclusion');
  await assert.rejects(access(exclusionMarker), /ENOENT/);
}
await read(join(root, 'config/runtime.json'));
// Uninstall leaves the vault and its points untouched.
await committedPoint(vault, backupPoint.pointId);
await removeGateVault(vault);
if (windows) await exerciseWindowsUpgrade();
else await exerciseRpm(output);
console.log(
  'Native installer, restricted database role, owner login and data-preserving uninstall passed',
);
