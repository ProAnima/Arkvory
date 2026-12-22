import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, link, mkdir, rename, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { dependency } from '../../scripts/native-dependencies.mjs';
import { requireDisposableHost } from './disposable-host.mjs';
import { downloads, olderNode, olderVersion } from './older-node.mjs';

const windows = process.platform === 'win32';

/**
 * ADR 0101 on real services: an installation with the Node.js of an earlier installer gets the
 * shipped one from the package and from `arkvory runtime-update`, and keeps the previous one
 * when the services do not start on the new one. `reinstall` runs the same installer again.
 */
export async function exerciseNativeRuntime({ root, token, read, reinstall, temporary }) {
  requireDisposableHost('Node.js update of an installation');
  const executable = join(root, windows ? 'runtime/node.exe' : 'runtime/node');
  const elevated = (file, args) => (windows ? [file, args] : ['sudo', [file, ...args]]);
  const output = (file, args) =>
    execFileSync(...elevated(file, args), { encoding: 'utf8', windowsHide: true }).trim();
  /** A command of the installed release; its exit code and output, never an exception. */
  const arkvory = (script, args) => {
    const result = spawnSync(...elevated(executable, [script, ...args, '--root', root]), {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 600_000,
    });
    return { code: result.status, text: `${result.stdout}${result.stderr}` };
  };
  const manage = (...args) => arkvory(join(root, 'manage.mjs'), args);
  const version = () => output(executable, ['--version']).replace(/^v/, '');
  const journal = async () => JSON.parse(await read(join(root, 'journal.json')));
  /**
   * One request, no retries: an update that reported success left Arkvory ready. On a connection
   * of its own: the services restarted while a synchronous command blocked this process, so a
   * pooled connection of `fetch` may be one the old API closed without this process noticing.
   */
  const ready = async () => {
    const status = await new Promise((done, failed) => {
      const options = {
        agent: false,
        headers: { Authorization: `Bearer ${token.trim()}` },
        signal: AbortSignal.timeout(15000),
      };
      get('http://127.0.0.1:8080/health/ready', options, (response) => {
        response.resume();
        done(response.statusCode);
      }).on('error', failed);
    });
    assert.equal(status, 200);
  };
  /**
   * Linux: a process on a replaced file shows it as deleted, and needrestart would restart that
   * service after the package. Windows keeps no such trace.
   */
  const servicesRunInstalled = () => {
    if (windows) return;
    for (const role of ['database', 'api', 'worker', 'backup']) {
      const pid = output('systemctl', ['show', `arkvory-${role}`, '-p', 'MainPID', '--value']);
      assert.equal(output('readlink', [`/proc/${pid}/exe`]), executable, role);
    }
  };

  const shipped = version();
  const older = await olderNode(temporary);
  let aged = 0;
  /** Puts the older Node.js where the installer of an earlier release had put it. */
  const age = async () => {
    aged++;
    if (windows) {
      // Windows replaces a running executable only while it has a second name.
      await link(executable, join(root, `runtime/node-gate-${aged}.exe`));
      const next = join(root, 'runtime/node-gate-next.exe');
      await copyFile(older.executable, next);
      await rename(next, executable);
    } else {
      output('install', ['-m', '0755', older.executable, `${executable}.gate`]);
      output('mv', ['-f', `${executable}.gate`, executable]);
      output('systemctl', ['restart', 'arkvory-api', 'arkvory-worker']);
    }
    assert.equal(version(), olderVersion);
  };

  await age();
  assert.match(
    manage('status').text,
    new RegExp(`Node\\.js ${olderVersion} is older than ${shipped}`),
  );
  reinstall();
  assert.equal(version(), shipped, 'the installer brings its Node.js to an existing installation');
  const committed = await journal();
  assert.equal(committed.phase, 'committed');
  assert.deepEqual(
    { before: committed.runtime.before, after: committed.runtime.after },
    { before: olderVersion, after: shipped },
  );
  await ready();
  servicesRunInstalled();
  assert.doesNotMatch(manage('status').text, /is older than/);

  // The command for script installations and console updates, without internet access.
  await age();
  const refused = manage('runtime-update', '--archive', older.archive);
  assert.notEqual(refused.code, 0);
  assert.match(refused.text, /not the file this release pins/);
  assert.equal(version(), olderVersion);
  const archive = await dependency(windows ? 'nodeWindows' : 'nodeLinux', downloads);
  const updated = manage('runtime-update', '--archive', archive);
  assert.equal(updated.code, 0, updated.text);
  assert.equal(version(), shipped);
  await ready();
  servicesRunInstalled();

  await exerciseRollback({ arkvory, version, journal, shipped, temporary });
  await ready();
  servicesRunInstalled();
  console.log(
    `Node.js ${olderVersion} to ${shipped} by the installer and by runtime-update, rollback of one the services cannot run on passed`,
  );
}

/** A program that answers `--version` like a newer Node.js and ends at once on anything else. */
function brokenNode(path) {
  const source =
    'public static class Broken { public static int Main(string[] args) { if (args.Length != 1 || args[0] != "--version") return 1; System.Console.WriteLine("v24.999.0"); return 0; } }';
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'),
  );
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Add-Type -TypeDefinition $env:ARKVORY_GATE_SOURCE -OutputAssembly $env:ARKVORY_GATE_PROGRAM -OutputType ConsoleApplication',
    ],
    {
      env: { ...env, ARKVORY_GATE_SOURCE: source, ARKVORY_GATE_PROGRAM: path },
      windowsHide: true,
    },
  );
}

/** An installer whose Node.js answers `--version` but runs nothing: the services never start. */
async function exerciseRollback({ arkvory, version, journal, shipped, temporary }) {
  const payload = windows
    ? join(process.env.ProgramW6432 ?? process.env.ProgramFiles, 'Arkvory')
    : '/usr/lib/proanima-arkvory';
  const artifact = join(temporary, 'broken-installer');
  await mkdir(join(artifact, 'runtime'), { recursive: true });
  await copyFile(join(payload, 'arkvory-release.json'), join(artifact, 'arkvory-release.json'));
  if (windows) brokenNode(join(artifact, 'runtime/node.exe'));
  else
    await writeFile(
      join(artifact, 'node'),
      '#!/bin/sh\n[ "$1" = --version ] && { echo v24.999.0; exit 0; }\nexit 1\n',
      { mode: 0o755 },
    );
  const failed = arkvory(join(payload, 'arkvory-setup.mjs'), [
    'apply-installer',
    '--artifact',
    artifact,
  ]);
  assert.notEqual(failed.code, 0, failed.text);
  assert.match(failed.text, /Node\.js update failed; previous Node\.js restored/);
  assert.equal(version(), shipped);
  assert.equal((await journal()).phase, 'rolled-back');
}
