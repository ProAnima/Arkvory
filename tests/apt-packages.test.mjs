// CI installs system packages with a limit on everything that waits for the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { installPackages } from '../scripts/ci/apt-packages.mjs';

/** Answers the commands with the given exit codes, then with success. */
function runner(...statuses) {
  const commands = [];
  const waits = [];
  const said = [];
  return {
    commands,
    waits,
    said,
    run: (args) => {
      commands.push(args.join(' '));
      return statuses.shift() ?? 0;
    },
    wait: async (milliseconds) => void waits.push(milliseconds),
    log: (text) => void said.push(text),
  };
}
const step = (command) =>
  ['update', '--download-only', '--no-download'].find((word) => command.includes(` ${word}`));

test('lists and packages come under a limit; the installation works from what was downloaded', async () => {
  const system = runner();
  await installPackages(['rpm', 'postgresql'], system);
  assert.deepEqual(system.commands.map(step), ['update', '--download-only', '--no-download']);
  const [update, download, install] = system.commands;
  assert.match(update, /^timeout -k 10 120 apt-get /);
  assert.match(download, /^timeout -k 10 300 apt-get .* install -y rpm postgresql$/);
  // Stopping it half way would leave packages unpacked and not configured.
  assert.match(install, /^apt-get .*DPkg::Lock::Timeout=600 .* install -y rpm postgresql$/);
  assert.deepEqual(system.waits, []);
});

test('a mirror that hangs or refuses is asked again after a pause, three times at most', async () => {
  const system = runner(124, 100, 0, 137);
  await installPackages(['rpm'], system);
  assert.deepEqual(system.commands.map(step), [
    'update',
    'update',
    'update',
    '--download-only',
    '--download-only',
    '--no-download',
  ]);
  assert.equal(system.waits.length, 3);
  assert.match(system.said[0], /ran out of time, attempt 1 of 3/);
  assert.match(system.said[1], /ended with 100, attempt 2 of 3/);

  const silent = runner(124, 124, 124);
  await assert.rejects(installPackages(['rpm'], silent), /package lists ran out of time, 3 att/);
  assert.equal(silent.commands.length, 3);
  assert.equal(silent.waits.length, 2);
});

test('a failed installation is not repeated, and an option is not a package', async () => {
  const system = runner(0, 0, 100);
  await assert.rejects(installPackages(['rpm'], system), /Installing the packages ended with 100/);
  assert.equal(system.commands.length, 3);
  for (const packages of [[], ['-o=x'], ['rpm', '--allow-unauthenticated'], ['a b']]) {
    const refused = runner();
    await assert.rejects(installPackages(packages, refused), /^Error: Usage/);
    assert.deepEqual(refused.commands, []);
  }
});

test('no workflow calls apt-get on its own', async () => {
  const folder = new URL('../.github/workflows/', import.meta.url);
  const direct = [];
  for (const name of await readdir(folder))
    if (/\bapt(-get)?\s/.test(await readFile(new URL(name, folder), 'utf8'))) direct.push(name);
  assert.deepEqual(direct, []);
});
