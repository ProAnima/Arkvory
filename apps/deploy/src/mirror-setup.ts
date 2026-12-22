import { chown, mkdir, readFile, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { readCatalogChangePage } from '@proanima/arkvory-contracts';
import {
  CONTAINER_USER,
  atomicText,
  readSecretFile,
  replaceText,
  restoreFile,
  snapshotFile,
} from './files.js';
import type { FileOwner, FileSnapshot } from './files.js';
import type { Installation } from './model.js';
import { runtimeEnvironment } from './runtime.js';
import type { ServiceControl } from './tls-setup.js';
import { mergeCertificates, sourceCertificates, trustSourceCertificates } from './mirror-ca.js';

/** `arkvory configure --mirror …` (ADR 0058): one repository per call. */
export interface MirrorChange {
  readonly repository?: string;
  readonly upstream?: string;
  readonly sourceRepository?: string;
  readonly tokenFile?: string;
  /**
   * The key itself, already read and checked by the caller (the site agent reads it from the
   * mailbox without following links): no path is opened for it.
   */
  readonly secret?: string;
  /** Import mode: an ordinary repository taking over versions with these stages. */
  readonly stages?: readonly string[];
  /**
   * PEM with the authorities of mirror sources (corporate or self-signed); added to the stored
   * bundle, which serves every mirror of the installation (a certificate held already is kept once).
   */
  readonly caFile?: string;
  /**
   * Turns mirrored repositories into ordinary, writable ones: one name, a comma-separated list
   * or `all`, with one restart for all of them (a failover detaches every repository).
   */
  readonly detach?: string;
}
interface MirrorEntry {
  repository: string;
  upstream: string;
  sourceRepository: string;
  tokenFile: string;
  stages?: readonly string[];
}
/** Checks that the source answers this key with a change feed of the source repository. */
export type UpstreamProbe = (upstream: string, source: string, token: string) => Promise<void>;

export const mirrorsOverrideFile = 'config/compose.mirrors.yml';
const repositoryPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const containerDirectory = '/run/arkvory/mirrors';

/** The stage rule of the product (domain requireStage), repeated: deploy has no domain access. */
function stageList(value: readonly string[] | undefined): readonly string[] | undefined {
  if (value === undefined) return undefined;
  const valid = value.every((stage) => /^[a-z0-9][a-z0-9_.-]{0,31}$/.test(stage));
  if (!valid || value.length === 0 || value.length > 16 || new Set(value).size !== value.length)
    throw new Error('--mirror-stages lists 1 to 16 distinct stage names');
  return value;
}

function repository(value: string | undefined, option: string): string {
  if (!value || !repositoryPattern.test(value)) throw new Error(`Invalid --${option}`);
  return value;
}

/** Same rule as the worker: an HTTPS origin, plain HTTP only to this host. */
export function upstreamOrigin(value: string | undefined): string {
  let url: URL;
  try {
    url = new URL(value ?? '');
  } catch {
    throw new Error('--mirror-upstream must be an https:// origin');
  }
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname));
  if (!secure || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('--mirror-upstream must be an https:// origin without path or credentials');
  return url.origin;
}

/** What a refusal of the source means for the operator, with the next step. */
function refusal(status: number, path: string, source: string): string {
  if (status === 401)
    return 'The source does not accept this key: it is unknown there, revoked or not activated yet. Issue a read-only key on the source and pass its file again';
  if (status === 403)
    return `The key may not read ${source} on the source: grant it read access to that repository (artifacts, packages, stages, paths and content)`;
  if (status === 404 && path.includes('/repositories/'))
    return `The source has no repository ${source}; check --mirror-source`;
  return `The source refused ${path.split('?')[0] ?? path} (${String(status)})`;
}

/** The public API of the source with the read-only key; the key never appears in a message. */
export const fetchProbe: UpstreamProbe = async (upstream, source, secret) => {
  const call = async (path: string) => {
    let response: Response;
    try {
      response = await fetch(upstream + path, {
        headers: { authorization: `Bearer ${secret}` },
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new Error(`The source ${upstream} cannot be reached over verified TLS`, {
        cause: error,
      });
    }
    if (!response.ok) throw new Error(refusal(response.status, path, source));
    return response.json();
  };
  const capabilities = await call('/api/v1/capabilities');
  const features =
    typeof capabilities === 'object' && capabilities !== null && 'features' in capabilities
      ? capabilities.features
      : null;
  if (typeof features !== 'object' || features === null || !('mirrorFeed' in features))
    throw new Error('The source is a release without the mirror change feed; update it first');
  const page = readCatalogChangePage(await call(`/api/v1/repositories/${source}/changes?limit=1`));
  if (!page.epoch) throw new Error('The source has no change feed epoch. Update the source first.');
};

interface Layout {
  readonly directory: string;
  readonly mirrors: string;
  /** Authorities of the sources, trusted by the worker besides its defaults. */
  readonly ca: string;
  readonly runtime: string;
  /** Paths as the API and worker read them (Compose: inside the containers). */
  readonly seen: (name: string) => string;
}
function layout(root: string, state: Installation): Layout {
  const directory = join(root, 'config/mirrors');
  return {
    directory,
    mirrors: join(directory, 'mirrors.json'),
    ca: join(directory, 'ca.pem'),
    runtime: join(root, 'config/runtime.json'),
    seen: (name) =>
      state.mode === 'compose' ? `${containerDirectory}/${name}` : join(directory, name),
  };
}

/** The repositories attached as mirrors or imports now, from the installation's mirror file. */
export async function attachedMirrors(
  root: string,
  state: Installation,
): Promise<readonly string[]> {
  const file = await snapshotFile(layout(root, state).mirrors);
  return entries(file?.text ?? null).map((entry) => entry.repository);
}

function entries(text: string | null): MirrorEntry[] {
  if (text === null) return [];
  const document: unknown = JSON.parse(text);
  const list =
    typeof document === 'object' && document !== null && 'mirrors' in document
      ? document.mirrors
      : null;
  if (!Array.isArray(list)) throw new Error('config/mirrors/mirrors.json is not a mirrors file');
  const items: readonly unknown[] = list;
  return items.map((item) => {
    const row: Record<string, unknown> =
      typeof item === 'object' && item !== null ? Object.fromEntries(Object.entries(item)) : {};
    const { repository: name, upstream, sourceRepository, tokenFile } = row;
    if (
      typeof name !== 'string' ||
      typeof upstream !== 'string' ||
      typeof sourceRepository !== 'string' ||
      typeof tokenFile !== 'string'
    )
      throw new Error('config/mirrors/mirrors.json has an invalid entry');
    const raw: unknown = row['stages'];
    const listed: readonly unknown[] = Array.isArray(raw) ? raw : [];
    const stages = listed.filter((stage): stage is string => typeof stage === 'string');
    return {
      repository: name,
      upstream,
      sourceRepository,
      tokenFile,
      ...(stages.length > 0 ? { stages } : {}),
    };
  });
}

/** A token is a secret: in Compose only the container user reads it, never other host users. */
function writeToken(
  path: string,
  secret: string,
  state: Installation,
  owner: FileOwner,
  containerUser: number,
) {
  return state.mode === 'compose'
    ? write(path, secret + '\n', { uid: containerUser, gid: containerUser }, 0o600)
    : write(path, secret + '\n', owner, 0o640);
}

/**
 * Writes like runtime.json is owned: root:arkvory 0640 for systemd, readable by the container
 * user for Compose (the host config directory stays private), inherited ACLs on Windows.
 */
function write(path: string, value: string, owner: FileOwner, mode: number) {
  return atomicText(path, value, mode, owner);
}

function override(): string {
  const mount = `      - ./config/mirrors:${containerDirectory}:ro`;
  return [
    '# Generated by arkvory configure --mirror. Removed when the last mirror is detached.',
    'services:',
    '  api:',
    '    volumes:',
    mount,
    '  worker:',
    '    volumes:',
    mount,
    '',
  ].join('\n');
}

interface Snapshot {
  readonly runtime: string;
  readonly mirrors: FileSnapshot | null;
  readonly ca: FileSnapshot | null;
  readonly override: FileSnapshot | null;
}
interface TokenFile {
  readonly path: string;
  readonly before: FileSnapshot | null;
}

/** Each file returns with its text, mode and owner, so API and worker read it as before. */
async function restore(
  paths: Layout,
  tokens: readonly TokenFile[],
  overridePath: string,
  before: Snapshot,
) {
  await replaceText(paths.runtime, before.runtime);
  for (const [path, file] of [
    [paths.mirrors, before.mirrors],
    ...tokens.map((token) => [token.path, token.before] as const),
    [paths.ca, before.ca],
    [overridePath, before.override],
  ] as const)
    await restoreFile(path, file).catch(() => undefined);
}

/** The repositories a detach names: one, a list or `all`; each must be attached. */
function detachTargets(value: string, current: readonly MirrorEntry[]): readonly string[] {
  const names =
    value === 'all'
      ? current.map((entry) => entry.repository)
      : value.split(',').map((name) => repository(name.trim(), 'mirror-detach'));
  if (names.length === 0) throw new Error('No repository is attached as a mirror');
  for (const name of names)
    if (!current.some((entry) => entry.repository === name))
      throw new Error(`${name} is not a mirrored repository`);
  return [...new Set(names)];
}

/**
 * The mirror list with `target` attached, its key and the merged authorities. The source is
 * probed with the key first: nothing is written for a source that refuses it.
 */
async function attachment(
  change: MirrorChange,
  target: string,
  current: readonly MirrorEntry[],
  paths: ReturnType<typeof layout>,
  authorities: string | null,
  probe: UpstreamProbe,
): Promise<{ next: MirrorEntry[]; secret: string | null; bundle: string | null }> {
  const existing = current.find((entry) => entry.repository === target);
  // A new key for an attached repository needs only --mirror and --mirror-token-file: the
  // source, its repository and the mode come from the entry, and are never changed by omission.
  const upstream = upstreamOrigin(change.upstream ?? existing?.upstream);
  const sourceRepository = repository(
    change.sourceRepository ?? existing?.sourceRepository ?? target,
    'mirror-source',
  );
  if (
    existing &&
    (existing.upstream !== upstream || existing.sourceRepository !== sourceRepository)
  )
    throw new Error(`${target} mirrors another source; detach it first`);
  if (existing && existing.stages === undefined && change.stages !== undefined)
    throw new Error(
      `${target} is a read-only mirror; an import needs a repository of its own (detach this one first, or import into another repository)`,
    );
  // Artifact IDs are global: one source repository fills one repository here.
  const taken = current.find(
    (entry) =>
      entry.repository !== target &&
      entry.upstream === upstream &&
      entry.sourceRepository === sourceRepository,
  );
  if (taken)
    throw new Error(
      `${taken.repository} already takes ${sourceRepository} from this source; one source repository can fill one repository here`,
    );
  const stages = stageList(change.stages ?? existing?.stages);
  const secret =
    change.secret ??
    (await readSecretFile(
      change.tokenFile,
      'mirror-token-file',
      'The mirror key file is not a key',
    ));
  let bundle = authorities;
  if (change.caFile) bundle = mergeCertificates(bundle, await sourceCertificates(change.caFile));
  // The probe runs in this process: it trusts what the worker will trust, nothing more.
  if (bundle !== null) trustSourceCertificates(bundle);
  await probe(upstream, sourceRepository, secret);
  const entry: MirrorEntry = {
    repository: target,
    upstream,
    sourceRepository,
    tokenFile: paths.seen(`${target}.token`),
    ...(stages ? { stages } : {}),
  };
  return {
    next: [...current.filter((item) => item.repository !== target), entry],
    secret,
    bundle,
  };
}

/**
 * Attaches a mirrored repository (or replaces its key) or detaches one, then restarts API and
 * worker and requires readiness. The source is checked with the key before anything changes.
 * Any failure restores runtime.json, the mirrors file, the key and the Compose override and
 * restarts with them. Detaching keeps every artifact: the repository just becomes writable.
 */
export async function configureMirror(
  root: string,
  state: Installation,
  change: MirrorChange,
  services: ServiceControl,
  probe: UpstreamProbe = fetchProbe,
  /** The uid of the Compose containers; tests that do not run as root pass their own. */
  containerUser = CONTAINER_USER,
): Promise<{ kind: 'attached'; stages: readonly string[] | undefined } | { kind: 'detached' }> {
  const paths = layout(root, state);
  const before: Snapshot = {
    runtime: await readFile(paths.runtime, 'utf8'),
    mirrors: await snapshotFile(paths.mirrors),
    ca: await snapshotFile(paths.ca),
    override: await snapshotFile(join(root, mirrorsOverrideFile)),
  };
  const current = entries(before.mirrors?.text ?? null);
  const targets = change.detach
    ? detachTargets(change.detach, current)
    : [repository(change.repository, 'mirror')];
  const tokens: TokenFile[] = [];
  for (const name of targets) {
    const path = join(paths.directory, `${name}.token`);
    tokens.push({ path, before: await snapshotFile(path) });
  }
  let next: MirrorEntry[];
  let secret: string | null = null;
  let bundle = before.ca?.text ?? null;
  if (change.detach) next = current.filter((entry) => !targets.includes(entry.repository));
  else {
    const attached = await attachment(change, targets[0] ?? '', current, paths, bundle, probe);
    ({ next, secret, bundle } = attached);
  }
  const owner = await stat(paths.runtime);
  const mode = state.mode === 'compose' ? 0o644 : 0o640;
  const env = runtimeEnvironment(JSON.parse(before.runtime));
  // The authorities go with the last mirror; until then a detach keeps them for the others.
  if (next.length === 0) bundle = null;
  if (next.length > 0) env['ARKVORY_MIRRORS_FILE'] = paths.seen('mirrors.json');
  else delete env['ARKVORY_MIRRORS_FILE'];
  if (bundle !== null) env['ARKVORY_MIRRORS_CA_FILE'] = paths.seen('ca.pem');
  else delete env['ARKVORY_MIRRORS_CA_FILE'];
  try {
    await mkdir(paths.directory, {
      recursive: true,
      mode: state.mode === 'compose' ? 0o755 : 0o750,
    });
    if (process.platform !== 'win32') await chown(paths.directory, owner.uid, owner.gid);
    for (const { path } of tokens)
      if (secret !== null) await writeToken(path, secret, state, owner, containerUser);
      else await unlink(path).catch(() => undefined);
    if (next.length > 0)
      await write(paths.mirrors, JSON.stringify({ mirrors: next }, null, 2) + '\n', owner, mode);
    else await unlink(paths.mirrors).catch(() => undefined);
    if (bundle !== null) await write(paths.ca, bundle, owner, mode);
    else await unlink(paths.ca).catch(() => undefined);
    if (state.mode === 'compose') {
      if (next.length > 0) await atomicText(join(root, mirrorsOverrideFile), override(), 0o600);
      else await unlink(join(root, mirrorsOverrideFile)).catch(() => undefined);
    }
    await replaceText(paths.runtime, JSON.stringify(env, null, 2) + '\n');
    await services.stop();
    await services.start(state.current);
    await services.healthy();
    // Rotation may omit stages. Only the installed entry says which access mode is active.
    return change.detach
      ? { kind: 'detached' }
      : {
          kind: 'attached',
          stages: next.find((entry) => entry.repository === change.repository)?.stages,
        };
  } catch (error) {
    await restore(paths, tokens, join(root, mirrorsOverrideFile), before);
    await services.stop();
    await services.start(state.current);
    await services.healthy();
    throw new Error(
      `The mirror was not ${change.detach ? 'detached' : 'configured'}; the previous configuration is restored (${error instanceof Error ? error.message : 'restart failed'})`,
      { cause: error },
    );
  }
}
