// What a command line of arkvoryctl leads to: the requests it sends or the refusal it ends with,
// what is checked before what, and what the process prints. `command-baseline` lists the commands
// and options; here are the lines two rules could take, and the order of the checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { help } from '../apps/cli/dist/help.js';
import { assertBaseline } from './baseline.mjs';
import { arkvoryctl, inParallel } from './cli-process.mjs';
import { runMain } from './command-probe.mjs';
import { removeTestDirectory } from './helpers.mjs';

const names = ['HOME', 'USERPROFILE', 'ARKVORY_CLI_HOME', 'ARKVORY_BASE_URL', 'ARKVORY_TOKEN'];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const annotations = { labels: ['x'], metadata: { k: 'v' }, collections: ['c'] };
const ID = '00000000-0000-4000-8000-000000000001';
const attachment = { name: 'sbom', kind: 'sbom', artifactId: ID, description: '' };
const files = {
  'a.bin': 'abc',
  'annotations.json': JSON.stringify(annotations),
  'attachments.json': JSON.stringify([attachment]),
  'rules.json': '[]',
};

/**
 * `main.js` in this process, without a network: every request is a 404. Returns a function that
 * runs one line with `--json` in a new directory and a new home, and gives the exit code, the
 * error code, the requests and the files left in the directory as one string.
 */
async function lines(t) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-cli-lines-'));
  const kept = [process.cwd(), globalThis.fetch, names.map((name) => [name, process.env[name]])];
  let asked;
  t.after(async () => {
    process.chdir(kept[0]);
    globalThis.fetch = kept[1];
    for (const [name, value] of kept[2])
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    await removeTestDirectory(root);
  });
  globalThis.fetch = (url, { method = 'GET', body } = {}) => {
    const { pathname, search } = new URL(url);
    const line = `${method} ${pathname.replace('/api/v1/', '')}${search}`;
    asked.push(body === undefined ? line : `${line} ${body}`);
    return Promise.resolve(Response.json({}, { status: 404 }));
  };
  let number = 0;
  return async (line, { env = {}, home = {} } = {}) => {
    const directory = join(root, String(number++));
    await mkdir(join(directory, 'home', 'modules'), { recursive: true });
    for (const [name, content] of Object.entries(files))
      await writeFile(join(directory, name), content);
    for (const [name, content] of Object.entries(home))
      await writeFile(join(directory, 'home', name), content);
    const homes = names.slice(0, 3).map((name) => [name, join(directory, 'home')]);
    Object.assign(process.env, Object.fromEntries(homes), {
      ARKVORY_BASE_URL: 'https://arkvory.test',
      ARKVORY_TOKEN: 'probe-token',
      ...env,
    });
    process.chdir(directory);
    asked = [];
    const last = JSON.parse((await runMain('cli', [...line.split(' '), '--json'])).at(-1));
    const { exitCode = 0, code = 'done' } = last.error ?? {};
    const left = (await readdir(directory)).filter((name) => name !== 'home' && !(name in files));
    const kept = left.length === 0 ? [] : [`leaves ${left.sort().join(' ')}`];
    return [`${String(exitCode)} ${code}`, ...asked, ...kept].join('; ');
  };
}

const upload = (labels = [], metadata = {}) =>
  `POST repositories/releases/uploads ${JSON.stringify({
    name: 'a.bin',
    size: '3',
    sha256: sha256('abc'),
    labels,
    metadata,
  })}`;
const artifact = 'repositories/releases/artifacts/ID';
/** A line, the exit code and the error it ends with, and what it asked the server before. */
const outcomes = {
  // `resolve`, `download` and `publish` stand apart from the other subcommands of `packages`.
  packages: '2 missing_argument',
  'packages other': '2 unexpected_argument',
  'packages other app': '2 unknown_command',
  'packages resolve': '2 unexpected_argument',
  'packages resolve app --range ^1 --order promoted':
    '4 http_error; GET repositories/releases/packages/resolve?name=app&range=%5E1&order=promoted',
  'packages resolve app --order other': '2 invalid_order',
  'packages resolve app --label x': '2 option_not_supported',
  'packages download app': '2 unexpected_argument',
  'packages download app out --exact 1.0.0 --stage qa':
    '4 http_error; GET repositories/releases/packages/resolve?name=app&version=1.0.0&stage=qa',
  'packages publish': '2 unexpected_argument',
  'packages publish a.bin': `4 http_error; ${upload()}; leaves a.bin.arkvory-upload.json`,
  'packages publish a.bin --label y': `4 http_error; ${upload(['y'])}; leaves a.bin.arkvory-upload.json`,
  // The labels of the file replace the one of the option.
  'packages publish a.bin --label y --file annotations.json --state s.json': `4 http_error; ${upload(['x'], { k: 'v' })}; leaves s.json`,
  'packages publish a.bin --stage qa': '2 option_not_supported',
  'packages register ID': `4 http_error; POST ${artifact}/package`,
  'packages list --group g --name n --after c':
    '4 http_error; GET repositories/releases/packages?group=g&name=n&after=c',
  'packages list app': '2 unexpected_argument',
  // The commands of the promotions.
  'promote ID': '2 missing_to',
  'promote ID --to prod': `4 http_error; POST ${artifact}/promote {"target":"prod","mode":"copy","stages":[]}`,
  'promote ID --to prod --move --stage a,,b --comment hi': `4 http_error; POST ${artifact}/promote {"target":"prod","mode":"move","stages":["a","b"],"comment":"hi"}`,
  stages: '2 missing_argument',
  'stages other': '2 unknown_command',
  'stages list ID': `4 http_error; GET ${artifact}/stages`,
  'stages add ID qa --comment hi': `4 http_error; PUT ${artifact}/stages/qa {"comment":"hi"}`,
  'stages remove ID qa': `4 http_error; DELETE ${artifact}/stages/qa`,
  'stages artifacts --stage qa --after c':
    '4 http_error; GET repositories/releases/stages?stage=qa&after=c',
  promotions: '2 unknown_command',
  'promotions other': '2 unknown_command',
  'promotions history ID --after c': `4 http_error; GET ${artifact}/promotions?after=c`,
  'promotions journal': '4 http_error; GET repositories/releases/promotions',
  // The number of words is checked before the subcommand here, and after it there.
  uploads: '2 unexpected_argument',
  'uploads other': '2 unexpected_argument',
  'uploads other ID': '2 unknown_command',
  'uploads status ID': '4 http_error; GET repositories/releases/uploads/ID',
  'uploads cancel ID': '4 http_error; DELETE repositories/releases/uploads/ID',
  annotations: '2 missing_argument',
  'annotations other': '2 unexpected_argument',
  'annotations other ID': '2 unknown_command',
  'annotations get ID': `4 http_error; GET ${artifact}/annotations`,
  'annotations get ID --file annotations.json': '2 option_not_supported',
  'annotations set ID': '2 missing_file',
  'annotations set ID --file annotations.json': '2 missing_revision',
  'annotations set ID --file rules.json --revision 3': '7 local_or_protocol_error',
  'annotations set ID --file annotations.json --revision 3': `4 http_error; PUT ${artifact}/annotations ${JSON.stringify({ expectedRevision: 3, value: annotations })}`,
  'attachments other ID': '2 unknown_command',
  'attachments get ID': `4 http_error; GET ${artifact}/attachments`,
  'attachments history ID': `4 http_error; GET ${artifact}/attachments/history`,
  'attachments set ID --file annotations.json --revision 3': '7 local_or_protocol_error',
  'attachments set ID --file attachments.json --revision 3': `4 http_error; PUT ${artifact}/attachments ${JSON.stringify({ expectedRevision: 3, items: [attachment] })}`,
  storage: '2 missing_argument',
  'storage other': '2 unknown_command',
  'storage usage': '4 http_error; GET repositories/releases/storage/usage',
  'storage policy': '4 http_error; GET repositories/releases/storage/policy',
  'storage policy --file rules.json': '2 option_not_supported',
  'storage placement --revision 3': '4 http_error; GET repositories/releases/storage/placement',
  'storage placement --file rules.json': '2 missing_revision',
  'storage placement --file rules.json --revision 3':
    '4 http_error; PUT repositories/releases/storage/placement {"expectedRevision":3,"rules":[]}',
  // `--all` makes another command of `search`, with options of its own.
  search: '4 http_error; GET repositories/releases/search',
  'search --query q --label l --collection c --after n':
    '4 http_error; GET repositories/releases/search?label=l&collection=c&after=n&q=q',
  'search --metadata-key k': '2 metadata_pair_required',
  'search --metadata-key k --metadata-value v':
    '4 http_error; GET repositories/releases/search?metadataKey=k&metadataValue=v',
  'search --stage qa': '2 option_not_supported',
  'search --all': '4 http_error; GET search',
  'search --all --query q --repositories a,b --label x,y --stage s --after c --limit 7':
    '4 http_error; GET search?q=q&repositories=a%2Cb&labels=x%2Cy&stage=s&after=c&limit=7',
  'search --all --repositories A': '2 invalid_repository',
  'search --all --collection c': '2 option_not_supported',
  'search --all --limit 0': '2 invalid_limit',
  'list --after c': '4 http_error; GET repositories/releases/artifacts?after=c',
  'list --repository other': '4 http_error; GET repositories/other/artifacts',
  'list --label x': '2 option_not_supported',
  'list extra': '2 unexpected_argument',
  inspect: '2 unexpected_argument',
  'inspect ID': `4 http_error; GET ${artifact}`,
  'link ID': `4 http_error; POST ${artifact}/links {"ttlSeconds":3600}`,
  'link ID --ttl 59': '2 invalid_ttl',
  'repositories --after c': '4 http_error; GET repositories?after=c',
  // The transfers.
  upload: '2 unexpected_argument',
  'upload a.bin': `4 http_error; ${upload()}; leaves a.bin.arkvory-upload.json`,
  'upload a.bin --label y': `4 http_error; ${upload(['y'])}; leaves a.bin.arkvory-upload.json`,
  'upload a.bin --label y --file annotations.json --state s.json': `4 http_error; ${upload(['x'], { k: 'v' })}; leaves s.json`,
  'upload a.bin --state a.bin': '2 invalid_state_path',
  'upload missing.bin': '7 file_not_found',
  'put a.bin': '2 unexpected_argument',
  'put a.bin builds/a.bin': `4 http_error; GET repositories/releases/asset?path=builds%2Fa.bin; ${upload()}; leaves a.bin.arkvory-upload.json`,
  'put a.bin b --label y': `4 http_error; GET repositories/releases/asset?path=b; ${upload(['y'])}; leaves a.bin.arkvory-upload.json`,
  'put a.bin b --label y --file annotations.json --state s.json': `4 http_error; GET repositories/releases/asset?path=b; ${upload(['x'], { k: 'v' })}; leaves s.json`,
  'get builds/a.bin out': '4 http_error; GET repositories/releases/asset?path=builds%2Fa.bin',
  'get builds/a.bin out --label x': '2 option_not_supported',
  'download ID out': `4 http_error; GET ${artifact}; leaves out.arkvory-download.json out.arkvory-part`,
  'download ID a.bin': '6 destination_exists',
  'download ID out extra': '2 unexpected_argument',
  tree: '2 missing_argument',
  'tree other': '2 unexpected_argument',
  'tree other ID out': '2 unknown_command',
  'tree other ID missing/out': '2 directory_not_found',
  'tree verify ID out': `4 http_error; GET ${artifact}/tree`,
  'tree pull ID out': `4 http_error; GET ${artifact}; leaves .out.arkvory-tree.zip.arkvory-download.json .out.arkvory-tree.zip.arkvory-part`,
  'tree push missing': '2 directory_not_found',
  // The commands that belong to no application.
  'operations --after c': '4 http_error; GET operations?repository=releases&after=c',
  doctor: '4 http_error; GET capabilities',
  'doctor extra': '2 unexpected_argument',
  'backup other': '2 unknown_command',
  'backup status extra': '2 unexpected_argument',
  'events other': '2 unknown_command',
  'events tail --types a.*,b': '4 http_error; GET events?limit=100&types=a.*%2Cb',
  'mcp extra': '2 unexpected_argument',
  other: '2 unknown_command',
  // A name every object has is no command.
  constructor: '2 unknown_command',
  'list doctor': '2 unexpected_argument',
};

/** Whether this Node says that a file to upload is missing: the one of the release does. */
async function namesMissingFile() {
  try {
    await openAsBlob(join(tmpdir(), 'arkvory-no-such-file'));
  } catch (error) {
    return error.code === 'ENOENT';
  }
  throw new Error('A missing file was opened');
}

test('which rule takes a line, what it asks and what it refuses', async (t) => {
  const run = await lines(t);
  const actual = {};
  for (const line of Object.keys(outcomes)) actual[line] = await run(line);
  // An older Node 24, older than package.json asks for, gives openAsBlob an error without a cause.
  const older = (await namesMissingFile())
    ? {}
    : { 'upload missing.bin': '7 local_or_protocol_error' };
  assert.deepEqual(actual, { ...outcomes, ...older });
});

test('settings are checked in one order, all before the first request', async (t) => {
  const run = await lines(t);
  // Everything is wrong at first; every step repairs one more thing.
  const ladder = [
    ['invalid_transfer', { option: '--transfer other' }],
    ['invalid_configuration', { home: ['profiles.json', '{"format":2}'] }],
    ['invalid_module_set', { home: ['modules/installed.json', '{'] }],
    ['invalid_server_url', { env: ['ARKVORY_BASE_URL', 'ftp://arkvory.test'] }],
    ['invalid_repository', { option: '--repository OTHER' }],
    ['credential_required', { env: ['ARKVORY_TOKEN', ''] }],
    ['invalid_timeout', { option: '--timeout 0' }],
    ['invalid_retries', { option: '--retries many' }],
    ['invalid_class', { option: '--class other' }],
    ['invalid_not_before', { option: '--not-before other' }],
  ];
  const climb = async (command) => {
    const codes = [];
    for (let repaired = 0; repaired <= ladder.length; repaired++) {
      const wrong = ladder.slice(repaired).map(([, how]) => how);
      const of = (kind) => wrong.flatMap((how) => (how[kind] ? [how[kind]] : []));
      const line = [command, ...of('option')].join(' ');
      const given = { env: Object.fromEntries(of('env')), home: Object.fromEntries(of('home')) };
      codes.push((await run(line, given)).replace(/^\d /, ''));
    }
    return codes;
  };
  const all = ladder.map(([code]) => code);
  // Only a command that moves content looks at the client modules; with one more thing right
  // the others stop at the server address again.
  const without = all.map((code) => (code === 'invalid_module_set' ? 'invalid_server_url' : code));
  for (const command of ['download', 'tree push', 'packages publish', 'packages download'])
    assert.deepEqual(await climb(command), [...all, 'unexpected_argument'], command);
  for (const command of ['list extra', 'packages register', 'stages list', 'doctor extra'])
    assert.deepEqual(await climb(command), [...without, 'unexpected_argument'], command);
  // A word that is no command stops before any of this; so does a command without a connection.
  assert.deepEqual([...new Set(await climb('other'))], ['unknown_command']);
  assert.deepEqual([...new Set(await climb('skill other'))], ['unknown_command']);
});

test('only commands that move content read the client modules, and not with --transfer core', async (t) => {
  const run = await lines(t);
  const home = { 'modules/installed.json': '{' };
  const first = [...new Set(Object.keys(outcomes).map((line) => line.split(' --')[0]))];
  const reading = async (option) => {
    const found = [];
    for (const line of first)
      if ((await run(line + option, { home })) === '7 invalid_module_set') found.push(line);
    return found;
  };
  const moving = /^(upload|download|put|get|tree|packages (publish|download))( |$)/;
  assert.deepEqual(
    await reading(''),
    first.filter((line) => moving.test(line)),
  );
  assert.deepEqual(await reading(' --transfer core'), []);
});

const content = Buffer.from('abc');
const stored = {
  id: ID,
  repository: 'releases',
  status: 'available',
  createdAt: '2026-12-24T00:00:00Z',
  expiresAt: '2026-12-25T00:00:00Z',
  descriptor: { name: 'a.bin', size: '3', sha256: sha256(content), labels: [], metadata: {} },
};
const tree = {
  status: 'ready',
  reason: null,
  archiveSha256: sha256('archive'),
  entries: 1,
  items: [
    {
      ordinal: 0,
      path: 'a.bin',
      size: '3',
      sha256: sha256(content),
      method: 'stored',
      dataOffset: '35',
      dataLength: '3',
    },
  ],
  next: null,
};
const resolved = {
  group: '',
  name: 'app',
  version: '1.0.0',
  artifactId: ID,
  sha256: sha256(content),
  size: '3',
  publishedAt: '2026-12-24T00:00:00Z',
  stagedAt: null,
  stages: [],
};
const held = `repositories/releases/artifacts/${ID}`;
/** The answers of a server that holds one artifact with the bytes `abc`. */
function holding(line) {
  if (line === `GET ${held}`) return { json: stored };
  if (line === `GET ${held}/tree`) return { json: tree };
  if (line.startsWith('GET repositories/releases/packages/resolve')) return { json: resolved };
  if (line === `GET ${held}/content`)
    return {
      status: 206,
      bytes: content,
      headers: {
        'content-length': '3',
        'content-range': 'bytes 0-2/3',
        etag: `"sha256:${sha256(content)}"`,
      },
    };
  if (line === 'GET repositories/releases/artifacts?after=refused')
    return {
      status: 409,
      json: { code: 'conflict', message: 'Changed meanwhile', requestId: 'r-1' },
    };
  return line === 'GET repositories/releases/artifacts'
    ? { json: { items: [stored], next: null } }
    : undefined;
}

test('results go to stdout, refusals to stderr, each with its exit code', async (t) => {
  const { run } = await arkvoryctl(t, holding);
  const page = { items: [stored], next: null };
  const cases = [
    [
      'list',
      (o) => assert.deepEqual([o.code, o.stdout], [0, `${JSON.stringify(page, null, 2)}\n`]),
    ],
    ['list --json', (o) => assert.deepEqual([o.code, o.stdout], [0, `${JSON.stringify(page)}\n`])],
    [
      // A command that tells of a difference prints it as its result, with a code of its own.
      `tree verify ${ID} here --json`,
      (o) => {
        const { artifact, ok, missing } = JSON.parse(o.stdout);
        assert.deepEqual([artifact, ok, missing], [ID, false, ['a.bin']]);
        assert.deepEqual([o.code, o.stdout.split('\n').length], [5, 2]);
      },
    ],
    [
      `tree verify ${ID} here`,
      (o) =>
        assert.deepEqual(
          [o.code, JSON.parse(o.stdout).ok, /\n {2}"/.test(o.stdout)],
          [5, false, true],
        ),
    ],
  ];
  const refused = [
    ['list --after refused', 6, 'Arkvory: http_error HTTP 409 conflict: Changed meanwhile. '],
    ['list extra', 2, 'Arkvory: unexpected_argument. '],
    ['list extra --lang ru', 2, 'Arkvory: unexpected_argument. '],
    ['other --json', 2, '{"error":{"code":"unknown_command","exitCode":2}}\n'],
  ];
  for (const [line, exit, start] of refused)
    cases.push([
      line,
      (o) => {
        assert.deepEqual([o.code, o.stdout, o.stderr.slice(0, start.length)], [exit, '', start]);
        if (!line.includes('--json'))
          assert.equal(/[а-я]/.test(o.stderr), line.includes('--lang ru'), o.stderr);
      },
    ]);
  await inParallel(cases, async ([line, check]) => {
    const outcome = await run(line.split(' '));
    check(outcome);
    if (outcome.stdout) assert.equal(outcome.stderr, '', line);
  });
});

test('an upload, a put and a publication each end with a request of their own', async (t) => {
  const asset = { path: 'b', revision: 1, artifactId: ID };
  // The server already has the bytes, so no part is sent.
  const { run } = await arkvoryctl(t, (line) => {
    if (/^(POST|GET) repositories\/releases\/uploads[ /]/.test(line)) return { json: stored };
    if (line.startsWith('PUT repositories/releases/asset ')) return { json: asset };
    return line === `POST ${held}/package` ? { json: resolved } : undefined;
  });
  const sent = [upload(), `GET repositories/releases/uploads/${ID}`];
  const placed = JSON.stringify({ path: 'b', artifactId: ID, expectedRevision: 0 });
  const lines = [
    ['upload a.bin', sent],
    ['packages publish a.bin', [...sent, `POST ${held}/package`]],
    [
      'put a.bin b',
      [
        'GET repositories/releases/asset?path=b',
        ...sent,
        `PUT repositories/releases/asset ${placed}`,
      ],
    ],
  ];
  await inParallel(lines, async ([line, expected]) => {
    const { code, stderr, asked } = await run(line.split(' '), { files: { 'a.bin': content } });
    assert.deepEqual([code, stderr, asked], [0, '', expected], line);
  });
});

test('a transfer tells a terminal how far it is, and nobody else', async (t) => {
  const { run } = await arkvoryctl(t, holding);
  const terminal = { preload: 'process.stderr.isTTY = true;' };
  const told = async (line, options) => {
    const { code, stderr, directory } = await run(line.split(' '), options);
    assert.equal(code, 0, stderr);
    assert.deepEqual(await readFile(join(directory, 'out')), content);
    return stderr;
  };
  const lines = [
    [`download ${ID} out`, terminal, 'Transferred: 3 / 3 B\n'],
    [`download ${ID} out --lang ru`, terminal, 'Передано: 3 / 3 B\n'],
    ['packages download app out', terminal, 'Transferred: 3 / 3 B\n'],
    [`download ${ID} out --json`, terminal, ''],
    [`download ${ID} out`, undefined, ''],
  ];
  assert.deepEqual(
    await inParallel(lines, ([line, options]) => told(line, options)),
    lines.map(([, , expected]) => expected),
  );
});

test('SIGINT and SIGTERM end a waiting command with 130', async (t) => {
  // Nothing is ever answered. The signal comes from inside, right after the first request:
  // Windows cannot send one to another process.
  const { run } = await arkvoryctl(t, () => null);
  const interrupted = (signal) => ({
    preload: `
      const { fetch } = globalThis;
      globalThis.fetch = (...request) => {
        setImmediate(() => process.emit('${signal}', '${signal}'));
        return fetch(...request);
      };`,
  });
  const waiting = ['list', 'download ID out', 'tree verify ID out', 'packages resolve app'];
  const lines = [...waiting, 'backup status', 'events tail --follow', 'doctor'];
  await inParallel(
    ['SIGINT', 'SIGTERM'].flatMap((signal) => lines.map((line) => [signal, line])),
    async ([signal, line]) => {
      const { code, stdout, stderr } = await run(
        [...line.split(' '), '--json'],
        interrupted(signal),
      );
      assert.deepEqual(
        [code, stdout, stderr],
        [130, '', '{"error":{"code":"interrupted","exitCode":130}}\n'],
        `${signal} ${line}`,
      );
    },
  );
});

test('--timeout ends a command the server does not answer', async (t) => {
  const { run } = await arkvoryctl(t, () => null);
  const lines = [
    ...['list', 'inspect ID', 'packages resolve app', 'download ID out'],
    ...['doctor', 'operations', 'backup status'],
  ];
  await inParallel(lines, async (line) => {
    const { code, stderr } = await run([...line.split(' '), '--timeout', '200', '--json']);
    const refused = '{"error":{"code":"request_timeout","exitCode":4}}\n';
    assert.deepEqual([code, stderr], [4, refused], line);
  });
});

test('the version and the help need no profile, key or server, and load only the client', async (t) => {
  const { run } = await arkvoryctl(t);
  const packages = `
    import { registerHooks } from 'node:module';
    const loaded = new Set();
    registerHooks({
      load(url, context, next) {
        const [, own] = /\\/((?:apps|packages|products)\\/[^/]+)\\/dist\\//.exec(url) ?? [];
        if (own) loaded.add(own);
        return next(url, context);
      },
    });
    process.on('exit', () => process.stderr.write([...loaded].sort().join('\\n')));`;
  const options = {
    env: {
      ARKVORY_BASE_URL: 'ftp://arkvory.test',
      ARKVORY_TOKEN: '',
      ARKVORY_CLI_VERSION: '1.2.3',
    },
    home: { 'profiles.json': '{', 'modules/installed.json': '{' },
    preload: packages,
  };
  const lines = [
    '--version',
    'list --version',
    '--help --lang en',
    'list --help --lang ru',
    'mcp --help',
  ];
  const outcomes = await inParallel([...lines, '--help --json'], (line) =>
    run(line.split(' '), options),
  );
  const printed = outcomes.map(({ stdout }) => stdout);
  const version = '{"version":"1.2.3","api":"v1"}\n';
  const [en, ru] = [help('en'), help('ru')];
  assert.deepEqual(printed, [
    ...[version, version],
    ...[en, ru, en].map((text) => `${text}\n`),
    `${JSON.stringify({ help: en })}\n`,
  ]);
  for (const { code, asked, stderr } of outcomes) {
    assert.deepEqual([code, asked], [0, []]);
    // The packages of the server are not among them.
    assert.deepEqual(stderr.split('\n'), [
      'apps/cli',
      ...['contracts', 'extension-api', 'resolution', 'sdk', 'signing'].map(
        (name) => `packages/${name}`,
      ),
    ]);
  }
});

test('the help in both languages', async () => {
  const pages = ['en', 'ru'].flatMap((language) =>
    help(language)
      .split('\n')
      .map((line, index) => [`${language} ${String(index + 1).padStart(3, '0')}`, line]),
  );
  await assertBaseline('help-arkvoryctl', Object.fromEntries(pages), 'tests/cli-commands.test.mjs');
});
