import { execFileSync } from 'node:child_process';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * The Windows installers (ADR 0099): ProAnima Setup, the studio's shared installer, from
 * proanima-brand/setup at the commit deploy/proanima-setup.json pins, with a product manifest
 * (deploy/native/setup.toml, deploy/client/setup.toml) built in and the payload packed into it;
 * and the Rust launcher (deploy/launcher) that the manifests start. The brand repository is
 * private: PROANIMA_BRAND, else ./proanima-brand (where CI checks it out), else the brand next
 * to the main checkout of this repository.
 */
export const pin = JSON.parse(await readFile('deploy/proanima-setup.json', 'utf8'));
const cacheDir = resolve('.cache/windows-setup');

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function git(args, options = {}) {
  return execFileSync('git', args, { encoding: 'utf8', windowsHide: true, ...options }).trim();
}

/** The brand checkout ProAnima Setup comes from. */
export async function brandCheckout() {
  // A worktree of this repository sits deeper than the main checkout; the brand is next to that.
  const main = dirname(resolve(git(['rev-parse', '--git-common-dir'])));
  for (const candidate of [
    process.env.PROANIMA_BRAND,
    'proanima-brand',
    join(main, '../proanima-brand'),
  ])
    if (candidate && (await exists(join(resolve(candidate), '.git')))) return resolve(candidate);
  throw Error(
    'ProAnima Setup needs proanima-brand: check it out next to this repository or set PROANIMA_BRAND',
  );
}

/** setup/ of the pinned commit, extracted once into .cache: the folder that holds setup/. */
export async function setupSource() {
  const out = join(cacheDir, `brand-${pin.commit.slice(0, 12)}`);
  if (await exists(join(out, '.complete'))) return out;
  const brand = await brandCheckout();
  const has = () => {
    try {
      // Not through git(): with stdio ignored there is no output to trim.
      execFileSync('git', ['-C', brand, 'cat-file', '-e', `${pin.commit}^{commit}`], {
        stdio: 'ignore',
        windowsHide: true,
      });
      return true;
    } catch {
      return false;
    }
  };
  if (!has()) git(['-C', brand, 'fetch', '--quiet', 'origin', pin.commit]);
  if (!has()) throw Error(`${brand} has no commit ${pin.commit} (brand ${pin.brand})`);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const archive = join(cacheDir, `brand-${pin.commit.slice(0, 12)}.tar`);
  // The subtree, not `<commit> setup`: with a path filter git archive also reads files beside
  // setup/, and the sparse, partial checkout in CI does not have them (nor a token to fetch them).
  git([
    '-C',
    brand,
    'archive',
    '--format=tar',
    '--prefix=setup/',
    '-o',
    archive,
    `${pin.commit}:setup`,
  ]);
  // Windows' own tar: Git's GNU tar would read "C:" in a path as a remote host.
  execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), [
    '-xf',
    archive,
    '-C',
    out,
  ]);
  await rm(archive, { force: true });
  await writeFile(join(out, '.complete'), `${pin.commit}\n`);
  return out;
}

function cargo(args, env) {
  execFileSync('cargo', args, {
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, ...env },
  });
}

/** The year of the copyright line: the commit's, so a rebuild of one commit is the same. */
function year() {
  return git(['log', '-1', '--format=%cs']).slice(0, 4);
}

/**
 * The installer: ProAnima Setup with `manifest` built in, the files under `payload` packed into
 * it, written to `out`. Each manifest builds in its own target folder.
 */
export async function buildInstaller(name, manifest, version, payload, out) {
  const source = await setupSource();
  const target = join(cacheDir, `setup-${name}`);
  cargo(
    [
      'build',
      '--release',
      '--locked',
      '--manifest-path',
      join(source, 'setup/Cargo.toml'),
      '--target-dir',
      target,
    ],
    {
      PROANIMA_SETUP_MANIFEST: resolve(manifest),
      PROANIMA_SETUP_VERSION: version,
      PROANIMA_SETUP_YEAR: year(),
    },
  );
  await rm(out, { force: true });
  // Packing needs no rights; the variable keeps Windows from asking for them anyway.
  execFileSync(join(target, 'release/proanima-setup.exe'), ['--pack', out, payload], {
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' },
  });
  await access(out);
}

/** The launcher in a mode (console: arkvory.exe, remote: arkvory-remote.exe), tests first. */
export async function buildLauncher(mode, version, out) {
  const manifest = resolve('deploy/launcher/Cargo.toml');
  const target = join(cacheDir, `launcher-${mode}`);
  const env = {
    ARKVORY_LAUNCHER: mode,
    ARKVORY_LAUNCHER_VERSION: version,
    ARKVORY_LAUNCHER_YEAR: year(),
  };
  cargo(['test', '--locked', '--manifest-path', manifest, '--target-dir', target], env);
  cargo(
    ['build', '--release', '--locked', '--manifest-path', manifest, '--target-dir', target],
    env,
  );
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, await readFile(join(target, 'release/arkvory-launcher.exe')));
}
