import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { readOptional } from './files.js';
import { record, version } from './model.js';
import type { Installation, Release } from './model.js';
import { commandOutput } from './process.js';

/** The Node.js builds a release pins, by the platform names of nodejs.org. */
const platforms = ['linux-x64', 'linux-arm64', 'win-x64'] as const;
export type RuntimePlatform = (typeof platforms)[number];
export interface RuntimePins {
  readonly version: string;
  readonly sha256: Readonly<Record<RuntimePlatform, string>>;
}

/**
 * `deploy/node-runtime.json` of a release. The file is part of the release archive, which the
 * signed manifest names by SHA-256, so these hashes are as trusted as the release itself.
 */
export function parseRuntimePins(value: unknown): RuntimePins {
  const data = record(value);
  if (data['format'] !== 1) throw new Error('Unsupported Node.js runtime format');
  const hashes = record(data['sha256']);
  const digest = (platform: RuntimePlatform): string => {
    const hash = hashes[platform];
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))
      throw new Error(`Invalid Node.js digest for ${platform}`);
    return hash;
  };
  return {
    version: version(data['version']),
    sha256: {
      'linux-x64': digest('linux-x64'),
      'linux-arm64': digest('linux-arm64'),
      'win-x64': digest('win-x64'),
    },
  };
}

/** Null for a release made before the file existed (0.8.0 and earlier). */
export async function releasePins(root: string, release: Release): Promise<RuntimePins | null> {
  const text = await readOptional(
    join(root, 'releases', release.version, 'deploy/node-runtime.json'),
  );
  return text === null ? null : parseRuntimePins(JSON.parse(text));
}

export function runtimePlatform(
  platform: string = process.platform,
  arch: string = process.arch,
): RuntimePlatform {
  const name = `${platform === 'win32' ? 'win' : platform}-${arch}`;
  const known = platforms.find((item) => item === name);
  if (!known) throw new Error(`This release ships no Node.js for ${name}`);
  return known;
}

export interface RuntimeArchive {
  readonly url: string;
  readonly sha256: string;
  readonly zip: boolean;
  /** The executable inside the archive; nothing else of it is used. */
  readonly member: string;
}
export function runtimeArchive(pins: RuntimePins, platform: RuntimePlatform): RuntimeArchive {
  const name = `node-v${pins.version}-${platform}`;
  const zip = platform === 'win-x64';
  return {
    url: `https://nodejs.org/dist/v${pins.version}/${name}${zip ? '.zip' : '.tar.xz'}`,
    sha256: pins.sha256[platform],
    zip,
    member: zip ? `${name}/node.exe` : `${name}/bin/node`,
  };
}

/** The version a Node.js executable reports; running it also proves that it works on this host. */
export type RuntimeProbe = (executable: string) => Promise<string>;
export const nodeVersion: RuntimeProbe = async (executable) => {
  const output = await commandOutput(executable, ['--version'], undefined, undefined, {
    timeoutMs: 60_000,
  });
  return version(output.trim().replace(/^v/, ''));
};

/** Arkvory runs on a Node.js it did not install, a distribution package for example. */
export class UnmanagedRuntime extends Error {
  constructor(readonly path: string) {
    super(
      `Arkvory runs on Node.js from ${path}, outside its runtime directory; update it with the tool that installed it`,
    );
    this.name = 'UnmanagedRuntime';
  }
}

const apiUnit = '/etc/systemd/system/arkvory-api.service';
const xmlEntities: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

/**
 * The Node.js that the API service is registered with. Not `process.execPath`: an operator may
 * run the command with another Node.js, and replacing that one would leave the services as they
 * are. Compose has no services on the host, only the updater, which runs this process.
 */
export async function registeredRuntime(
  root: string,
  mode: Installation['mode'],
  unit = apiUnit,
): Promise<string> {
  if (mode === 'compose') return process.execPath;
  const found =
    mode === 'systemd'
      ? /^ExecStart="([^"]+)" /m.exec(await readFile(unit, 'utf8'))?.[1]
      : /<executable>([^<]+)<\/executable>/
          .exec(await readFile(join(root, 'service/arkvory-api.xml'), 'utf8'))?.[1]
          ?.replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => xmlEntities[entity] ?? entity);
  if (!found) throw new Error('Cannot read the Node.js path of the Arkvory API service');
  return found;
}

/**
 * The executable to replace, with every link resolved. It must stay inside `<root>/runtime`: a
 * link there that leads elsewhere means the file is not Arkvory's to replace.
 */
export async function managedRuntime(
  root: string,
  mode: Installation['mode'],
  unit = apiUnit,
): Promise<{ readonly root: string; readonly executable: string }> {
  const registered = await registeredRuntime(root, mode, unit);
  const base = await realpath(root);
  const executable = await realpath(registered);
  const path = relative(join(base, 'runtime'), executable);
  if (!path || path.startsWith('..') || isAbsolute(path)) throw new UnmanagedRuntime(registered);
  return { root: base, executable };
}
