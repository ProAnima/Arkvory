import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/**
 * Installs system packages on a disposable CI runner. A mirror that accepts a connection and then
 * says nothing once held `apt-get update` until the time of the whole job was over, so everything
 * that uses the network has a limit and is tried again. The installation itself has neither: it
 * works from the downloaded files, and a package manager stopped half way leaves a broken system.
 */
const ATTEMPTS = 3;
const PAUSE_MS = 10_000;
const network = [
  '-o',
  'Acquire::Retries=2',
  '-o',
  'Acquire::http::Timeout=20',
  '-o',
  'Acquire::https::Timeout=20',
];
const lock = ['-o', 'DPkg::Lock::Timeout=600'];
const packageName = /^[a-z0-9][a-z0-9+.-]+$/;

const limited = (seconds, args) => ['timeout', '-k', '10', String(seconds), 'apt-get', ...args];

const system = {
  run: (args) => {
    const result = spawnSync('sudo', args, { stdio: 'inherit' });
    if (result.error) throw result.error;
    // A command that did not listen to TERM is killed, and then it has no exit code.
    return result.status ?? 137;
  },
  wait: (milliseconds) => delay(milliseconds),
  log: (text) => {
    console.log(text);
  },
};

async function repeated(what, args, { run, wait, log }) {
  for (let attempt = 1; ; attempt += 1) {
    const status = run(args);
    if (status === 0) return;
    const reason = status === 124 || status === 137 ? 'ran out of time' : `ended with ${status}`;
    if (attempt === ATTEMPTS) throw new Error(`${what} ${reason}, ${ATTEMPTS} attempts made`);
    log(`${what} ${reason}, attempt ${attempt} of ${ATTEMPTS}; trying again`);
    await wait(PAUSE_MS);
  }
}

export async function installPackages(packages, environment = system) {
  if (!packages.length || !packages.every((name) => packageName.test(name)))
    throw new Error('Usage: apt-packages.mjs <package> [<package>...]');
  await repeated('Reading the package lists', limited(120, [...network, 'update']), environment);
  const install = ['install', '-y', ...packages];
  await repeated(
    'Downloading the packages',
    limited(300, [...network, ...lock, '--download-only', ...install]),
    environment,
  );
  const status = environment.run(['apt-get', ...lock, '--no-download', ...install]);
  if (status !== 0) throw new Error(`Installing the packages ended with ${status}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await installPackages(process.argv.slice(2));
