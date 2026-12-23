import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pinnedDownload } from '../../scripts/native-dependencies.mjs';
import { requireDisposableHost } from './disposable-host.mjs';
import { downloads } from './older-node.mjs';
import { upgradeCandidate } from './upgrade-candidate.mjs';

/*
 * The windows-upgrade gate, from the last release with the Inno Setup installers (ADR 0099): its
 * server and CLI are installed from the published files, get content, and the candidate's
 * ProAnima Setup is run over them as an operator would. Linux: upgrade-stand.mjs. Pinned, not "latest": people update from 0.8.0 to any later
 * release, and later releases no longer have an Inno Setup copy to take over.
 */
const previous = {
  version: '0.8.0',
  node: '24.22.3',
  server: [
    'https://github.com/ProAnima/Arkvory/releases/download/v0.8.0/Arkvory-Setup-x64.exe',
    'f6bf25e6ce5dbced2e1aca6d14d467cd590e3bbc2c80dcb376cb6a5c7918e02a',
  ],
  client: [
    'https://github.com/ProAnima/Arkvory/releases/download/v0.8.0/Arkvory-CLI-Setup-x64.exe',
    'f63d2a5bd66c4838c04f3630f1f43a3cc63ff75cdddf315bc01e1900e3ff099e',
  ],
};
/** Files of the 0.8.0 packages that later ones do not have ([cleanup] in the manifests). */
const left = {
  server: ['wizard.png', 'arkvory.ico', 'arkvory-cli.ico'],
  client: ['remote-setup.ps1', 'arkvory-cli.ico', 'arkvory-remote.ico'],
};
const innoSilent = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
const uninstallKeys = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';

const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'),
);
const run = (file, args, options = {}) =>
  execFileSync(file, args, {
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 600_000,
    ...options,
  });
/** The exit code of an installer; its own log says why. */
const setup = (file, args) =>
  spawnSync(file, args, { env, stdio: 'inherit', windowsHide: true, timeout: 900_000 }).status;
const started = Date.now();
/** Installers and services say little: a cancelled run shows here how far it got. */
const step = (text) =>
  console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${text}`);
const ps = (script) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]).trim();
const missing = (path) => assert.rejects(access(path), /ENOENT/, `${path} must be gone`);

/** An entry of "Installed apps", or null. */
const installedApp = (hive, name) =>
  JSON.parse(
    ps(
      `$key = '${hive}:\\${uninstallKeys}\\${name}'; if (Test-Path -LiteralPath $key) { Get-ItemProperty -LiteralPath $key | Select-Object DisplayName,DisplayVersion,InstallLocation,UninstallString | ConvertTo-Json -Compress } else { 'null' }`,
    ),
  );
const samePath = (left, right) =>
  assert.equal(left.replace(/[\\/]+$/, '').toLowerCase(), right.toLowerCase());
/** The uninstaller removes itself and its folder right after it exits. */
async function folderGone(path) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await access(path);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    await delay(1000);
  }
  const left = ps(
    `Get-ChildItem -LiteralPath '${path}' -Recurse -Force | Select-Object -First 40 -ExpandProperty FullName`,
  );
  assert.fail(`The uninstall left ${path}:\n${left}`);
}

async function upgradeClient(release, work) {
  const entry = '{7E91994D-B6CA-4DBA-9756-C074A1A83441}_is1';
  const folder = join(process.env.LOCALAPPDATA, 'Programs\\ProAnima\\Arkvory CLI');
  const cliEnv = {
    ...env,
    ARKVORY_CLI_HOME: join(work, 'profile'),
    ARKVORY_CLIENT_SHIM: join(folder, 'arkvoryctl.cmd'),
  };
  const cli = (args) =>
    run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `& $env:ARKVORY_CLIENT_SHIM ${args}`],
      { env: cliEnv },
    );
  const inPath = () =>
    ps("[Environment]::GetEnvironmentVariable('Path','User')")
      .split(';')
      .filter((part) => part.trim().toLowerCase() === folder.toLowerCase()).length;

  const installer = await pinnedDownload('previousClient', previous.client, downloads);
  step(`CLI: installing ${previous.version}`);
  assert.equal(setup(installer, innoSilent), 0);
  assert.equal(JSON.parse(cli('--version')).version, previous.version);
  assert.equal(installedApp('HKCU', entry).DisplayVersion, previous.version);
  cli('profile add upgraded --server https://arkvory.example');

  step(`CLI: updating to ${release.version}`);
  assert.equal(setup(join(release.directory, 'Arkvory-CLI-Setup-x64.exe'), ['--silent']), 0);
  assert.equal(JSON.parse(cli('--version')).version, release.version);
  assert.equal(JSON.parse(cli('profile list --json')).active, 'upgraded');
  assert.equal(inPath(), 1, 'the folder stays in PATH once');
  assert.equal(installedApp('HKCU', entry), null, 'one entry in Installed apps');
  const app = installedApp('HKCU', 'Arkvory CLI');
  assert.equal(app.DisplayVersion, release.version);
  samePath(app.InstallLocation, folder);
  for (const name of ['unins000.exe', 'unins000.dat', ...left.client])
    await missing(join(folder, name));

  step('CLI: uninstalling');
  setup(join(folder, 'uninstall.exe'), ['--uninstall', '--silent']);
  await folderGone(folder);
  assert.equal(inPath(), 0);
  assert.equal(installedApp('HKCU', 'Arkvory CLI'), null);
}

/** Digests of what the update may not change: a failed comparison prints them, never secrets. */
async function identity(root) {
  const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
  const runtime = JSON.parse(await readFile(join(root, 'config/runtime.json'), 'utf8'));
  return {
    database: digest(runtime.ARKVORY_DATABASE_URL),
    owner: digest(await readFile(join(root, 'database/owner-password'))),
    token: digest(await readFile(join(root, 'config/bootstrap-token.txt'))),
  };
}

/** The installed server as this check looks at it. */
function installedServer(root) {
  const node = join(root, 'runtime/node.exe');
  const on = {
    url: 'http://127.0.0.1:8080',
    tokenFile: join(root, 'config/bootstrap-token.txt'),
  };
  return {
    probe: (command, args = {}) =>
      JSON.parse(
        run(process.execPath, [
          'tests/deployment/stand-probe.mjs',
          command,
          JSON.stringify({ ...on, ...args }),
        ]),
      ),
    manage: (...args) => run(node, [join(root, 'manage.mjs'), ...args, '--root', root]),
    node: () => run(node, ['--version']).trim().replace(/^v/, ''),
    version: async () =>
      JSON.parse(await readFile(join(root, 'installation.json'), 'utf8')).current.version,
    /** apply.ps1 redirects with Windows PowerShell 5: UTF-16. */
    log: async () => {
      const bytes = await readFile(join(root, 'bootstrap.log'));
      return bytes.toString(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8');
    },
    /** The updater's tick takes the operation lock: idle while installers run. */
    idle: () => ps('Disable-ScheduledTask -TaskName ProAnimaArkvoryUpdate | Out-Null'),
    /** Name, state and start mode of every service of the installation. */
    services: () =>
      JSON.parse(
        ps(
          "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Service -Filter \"Name LIKE 'Arkvory%'\" | Sort-Object Name | ForEach-Object { $_.Name + ' ' + $_.State + ' ' + $_.StartMode })",
        ),
      ),
    login: async (name, password) => {
      const response = await fetch(`${on.url}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', connection: 'close' },
        body: JSON.stringify({ name, password }),
      });
      await response.body?.cancel();
      return response.status;
    },
  };
}

async function upgradeServer(release, work) {
  const entry = '{CF8CBDDB-177C-493F-A223-C433AA84EFB6}_is1';
  const root = join(process.env.ProgramData, 'ProAnima\\Arkvory');
  const programs = join(process.env.ProgramW6432 ?? process.env.ProgramFiles, 'ProAnima\\Arkvory');
  const menu = join(process.env.ProgramData, 'Microsoft\\Windows\\Start Menu\\Programs');
  const vault = join(process.env.ProgramData, `arkvory-vault-upgrade-${process.pid}`);
  const running = ['api', 'backup', 'database', 'worker'].map(
    (role) => `Arkvory${role} Running Auto`,
  );
  const server = installedServer(root);
  const candidate = join(release.directory, 'Arkvory-Setup-x64.exe');
  assert.deepEqual(server.services(), [], 'no Arkvory services before this check');
  await missing(root);
  const owner = { name: 'upgrade-owner', password: randomBytes(24).toString('hex') };
  const ownerFile = join(work, 'owner.json');
  await writeFile(ownerFile, JSON.stringify(owner));
  run('icacls.exe', [ownerFile, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F']);
  try {
    const installer = await pinnedDownload('previousServer', previous.server, downloads);
    step(`server: installing ${previous.version}`);
    assert.equal(setup(installer, [...innoSilent, `/OWNERFILE=${ownerFile}`]), 0);
    server.idle();
    server.probe('ready');
    assert.equal(await server.version(), previous.version);
    assert.equal(server.node(), previous.node);
    samePath(installedApp('HKLM', entry).InstallLocation, programs);
    const kept = [
      server.probe('publish', { name: 'before-upgrade.bin', size: 6 * 1024 * 1024 }),
      server.probe('publish', { name: 'small.bin', size: 1024 }),
    ];
    const contentKept = () => {
      for (const { id, sha256 } of kept)
        assert.equal(server.probe('content', { id }).sha256, sha256);
    };
    const before = await identity(root);

    step(`server: updating to ${release.version} without a backup vault`);
    // The schema changes after 0.8.0: without a vault the installer refuses before any change.
    assert.equal(setup(candidate, ['--silent']), 1);
    assert.match(await server.log(), /No backup vault is configured/);
    assert.equal(await server.version(), previous.version);
    assert.equal(server.node(), previous.node);
    server.probe('ready');
    contentKept();
    assert.equal(await server.login(owner.name, owner.password), 200);

    step('server: connecting a vault and taking the first backup');
    await mkdir(vault);
    const options = ['--backup-vault', vault, '--init-vault', '--vault-no-encryption'];
    server.manage('configure', ...options);
    server.probe('backup-capture');
    server.idle();
    step(`server: updating to ${release.version}`);
    assert.equal(setup(candidate, ['--silent']), 0);
    step('server: checking the updated installation');
    server.idle();
    assert.match(await server.log(), /with a database migration/);
    assert.equal(await server.version(), release.version);
    const shipped = run(join(programs, 'runtime/node.exe'), ['--version']).trim();
    assert.equal(`v${server.node()}`, shipped, 'the installer brings its Node.js (ADR 0101)');
    server.probe('ready');
    assert.deepEqual(server.services(), running);
    contentKept();
    assert.deepEqual(await identity(root), before);
    assert.equal(await server.login(owner.name, owner.password), 200);
    const image = server.probe('image', { image: 'team/web', tag: '1.0' });
    assert.equal(
      server.probe('manifest', { image: 'team/web', reference: '1.0' }).digest,
      image.digest,
    );
    assert.deepEqual(server.probe('protocols'), { raw: true, lfs: true, npm: '1.0.0' });

    assert.equal(installedApp('HKLM', entry), null, 'one entry in Installed apps');
    const app = installedApp('HKLM', 'Arkvory');
    assert.equal(app.DisplayVersion, release.version);
    samePath(app.InstallLocation, programs);
    await access(join(menu, 'Arkvory.lnk'));
    await missing(join(menu, 'ProAnima Arkvory'));
    for (const name of ['unins000.exe', 'unins000.dat', ...left.server])
      await missing(join(programs, name));

    step('server: uninstalling');
    assert.equal(setup(join(programs, 'uninstall.exe'), ['--uninstall', '--silent']), 0);
    await folderGone(programs);
    assert.deepEqual(server.services(), []);
    assert.equal(installedApp('HKLM', 'Arkvory'), null);
    await access(join(root, 'database/cluster/PG_VERSION'));
    await access(join(vault, 'points'));
  } catch (error) {
    await diagnose(root, server);
    throw error;
  }
  await rm(vault, { recursive: true, force: true, maxRetries: 3 });
}

/** Logs of the failed step, without connection strings and keys. */
async function diagnose(root, server) {
  const texts = [];
  for (const read of [
    server.log,
    () => readFile(join(tmpdir(), 'arkvory-setup.log'), 'utf8'),
    () => readFile(join(root, 'journal.json'), 'utf8'),
  ])
    texts.push(await read().catch((error) => String(error)));
  try {
    texts.push(JSON.stringify(server.services()));
  } catch (error) {
    texts.push(String(error));
  }
  for (const text of texts)
    console.error(
      text
        .slice(-12000)
        .replace(/postgres(?:ql)?:\/\/\S+/g, '[database URL]')
        .replace(/\b[a-f0-9]{40,}\b/gi, '[secret]'),
    );
}

if (process.platform !== 'win32') throw new Error('The Inno Setup installers were for Windows');
requireDisposableHost('Upgrade from the Inno Setup installers');
const work = await mkdtemp(join(tmpdir(), 'arkvory-windows-upgrade-'));
const release = await upgradeCandidate(previous.version, work);
await upgradeClient(release, work);
await upgradeServer(release, work);
await rm(work, { recursive: true, force: true, maxRetries: 3 });
step(
  `Windows upgrade ${previous.version} to ${release.version}: refusal without a vault, migration behind a verified backup, Node.js, content, owner and clean uninstall passed`,
);
