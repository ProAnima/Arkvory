// The gate `commits` (ADR 0105): every refusal, on rules alone and on real repositories.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse, stringify } from 'yaml';
import { checkCommits } from '../scripts/check-commits.mjs';
import {
  LIST,
  describe as print,
  inspectCommits,
  inspectFrozen,
  inspectList,
  readList,
  statedReason,
  withoutAccepted,
} from '../scripts/policy/protected-files.mjs';
import { inspectWorkflow } from '../scripts/policy/workflow.mjs';
import { removeTestDirectory } from './helpers.mjs';

const actual = JSON.parse(await readFile(LIST, 'utf8'));
const id = (digit) => digit.repeat(40);
const commit = (paths, message = 'Change', status = 'M', parents = [id('0')]) => ({
  id: id('a'),
  parents,
  subject: message.split('\n')[0],
  message,
  changes: paths.map((path) => ({ path, status })),
});
const codes = (problems) => problems.map((problem) => problem.code);
const judge = (...parts) => codes(inspectCommits(actual, [commit(...parts)]));

test('the list of this repository is sound and protects itself', () => {
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8', windowsHide: true },
  )
    .split('\0')
    .filter(Boolean);
  assert.deepEqual(inspectList(actual, files), []);
  const without = (kind, path) => ({
    ...actual,
    [kind]: actual[kind].map((g) => ({ ...g, paths: g.paths.filter((p) => p !== path) })),
  });
  const text = (config, list = files) => inspectList(config, list).map(print).join('\n');
  assert.match(text(without('separate', 'config/**')), /config\/protected-files\.json belongs to/);
  assert.match(text(without('separate', 'scripts/policy/**')), /policy\/history\.mjs belongs to/);
  assert.match(
    text(
      actual,
      files.filter((f) => f !== 'LICENSE.md'),
    ),
    /LICENSE\.md matches no file/,
  );
  assert.match(
    text(
      actual,
      files.filter((f) => f !== 'tests/fixtures/migrations.json'),
    ),
    /migrations\.json matches no file/,
  );
  for (const change of [
    { since: '67d51047' },
    { separate: [{ name: 'gates', paths: [] }] },
    { explained: undefined },
    { neutral: [] },
    { frozen: 'tests/fixtures/migrations.json' },
    { accepted: [{ commit: id('b'), reason: 'No owner named' }] },
  ])
    assert.deepEqual(
      [...new Set(codes(inspectList({ ...actual, ...change }, files)))],
      ['list-invalid'],
    );
});

test('a path without a place in the list is product code', () => {
  const { classify } = readList(actual);
  for (const [path, kind] of [
    ['config/new-limit.json', 'separate'],
    ['scripts/policy/new-rule.mjs', 'separate'],
    ['.github/workflows/nightly.yml', 'separate'],
    ['packages/signing/src/minisign.ts', 'separate'],
    ['LICENSE.md', 'separate'],
    ['tests/fixtures/licence-vectors/keys.json', 'explained'],
    ['tests/contracts/storage-backend.mjs', 'explained'],
    ['README.md', 'neutral'],
    ['deploy/README.md', 'neutral'],
    ['tests/cleanup.test.mjs', 'neutral'],
    ['.github/dependabot.yml', 'neutral'],
    ['packages/signing/package.json', 'product'],
    ['products/media/src/main.ts', 'product'],
    ['scripts/package-native.mjs', 'product'],
    ['new-folder/file', 'product'],
  ])
    assert.equal(classify(path).kind, kind, path);
});

test('product code and its judge do not change in one commit', () => {
  for (const guard of [
    'config/architecture.json',
    'config/gates.json',
    LIST,
    'scripts/policy/source.mjs',
    'scripts/check-commits.mjs',
    '.dependency-cruiser.cjs',
    'eslint.config.mjs',
    'tsconfig.base.json',
    '.npmrc',
    '.github/workflows/check.yml',
    'scripts/release-admission.mjs',
    'packages/signing/src/trust.ts',
    'LICENSE.ru.md',
    'package.json#scripts',
  ]) {
    assert.deepEqual(judge([guard, 'apps/api/src/main.ts']), ['mixed-change'], guard);
    assert.deepEqual(judge([guard, 'docs/CI.md', 'tests/cleanup.test.mjs', 'wiki/index.md']), []);
  }
  // A new or deleted judge counts as well, and a stated reason does not unite the two.
  assert.deepEqual(judge(['config/new.json', 'deploy/Dockerfile'], 'x', 'A'), ['mixed-change']);
  assert.deepEqual(judge(['scripts/policy/source.mjs', 'packages/sdk/src/index.ts'], 'x', 'D'), [
    'mixed-change',
  ]);
  assert.deepEqual(
    judge(
      ['config/gates.json', 'apps/api/src/main.ts'],
      'x\n\nProtected-change: both belong together',
    ),
    ['mixed-change'],
  );
});

test('recorded behaviour changes with the code when the commit says why', () => {
  const paths = ['tests/fixtures/server-routes.json', 'apps/api/src/routes.ts'];
  const line = 'Protected-change: the list of builds has a new route';
  assert.deepEqual(judge(paths), ['unexplained-change']);
  assert.deepEqual(judge(paths, `Add a route\n\n${line}\n\nCo-Authored-By: Someone`), []);
  assert.deepEqual(judge([paths[0]], 'Only the record'), ['unexplained-change']);
  assert.deepEqual(judge([paths[0]], 'Removed record', 'D'), ['unexplained-change']);
  assert.deepEqual(judge(paths, 'A new record', 'A'), []);
  assert.equal(statedReason('Subject\n\nProtected-change: ok'), null);
  assert.equal(statedReason('Subject\n\nProtected-change:\nthe reason is on another line'), null);
  assert.equal(statedReason('Subject\n\nSee Protected-change: in the middle of a line'), null);
  assert.equal(statedReason(`Subject\r\n\r\n${line}\r\n`), 'the list of builds has a new route');
});

test('the commits Dependabot makes pass without an exception for the author', () => {
  assert.deepEqual(judge(['package.json', 'package-lock.json', 'apps/api/package.json']), []);
  assert.deepEqual(judge(['.github/workflows/check.yml', '.github/workflows/release.yml']), []);
  assert.deepEqual(judge(['deploy/Dockerfile', 'scripts/ci/linux.Dockerfile']), []);
  assert.deepEqual(judge(['deploy/launcher/Cargo.toml', 'deploy/launcher/Cargo.lock']), []);
});

test('a merge of three branches is refused, since Git cannot show its own changes', () => {
  assert.deepEqual(judge([], 'Octopus', 'M', [id('1'), id('2'), id('3')]), ['merge-unreadable']);
});

test('the owner accepts one named commit; an idle entry is a problem', () => {
  const problems = inspectCommits(actual, [commit(['config/gates.json', 'apps/api/src/main.ts'])]);
  const entry = (digit) => ({ commit: id(digit), owner: 'Ian Panaev', reason: 'Already in main' });
  assert.deepEqual(withoutAccepted(problems, [entry('a')]), []);
  assert.deepEqual(codes(withoutAccepted(problems, [entry('b')])), [
    'mixed-change',
    'accepted-unused',
  ]);
});

test('a released migration is neither changed nor removed; a new one is added', () => {
  const released = { from: 'v1.0.0', text: '{"migration 001":"a","migration 002":"b"}' };
  const says = (current) => inspectFrozen('record.json', released, current).map(print).join('\n');
  assert.equal(says('{"migration 001":"a","migration 002":"b","migration 003":"c"}'), '');
  assert.match(says('{"migration 001":"a","migration 002":"x"}'), /migration 002 changed/);
  assert.match(says('{"migration 001":"a"}'), /migration 002 removed/);
  assert.match(says(null), /migration 001 removed, migration 002 removed/);
});

test('a refusal names the rule, the commit, the files, the reason and the way out', () => {
  const many = Array.from({ length: 9 }, (_, index) => `apps/api/src/file-${index}.ts`);
  const [problem] = inspectCommits(actual, [commit(['config/gates.json', ...many], 'Speed up')]);
  assert.match(print(problem), /^mixed-change: aaaaaaaaaaaa Speed up\n/);
  assert.match(print(problem), /files: {3}config\/gates\.json\n/);
  assert.match(print(problem), /product: apps\/api\/src\/file-0\.ts.* and 3 more files\n/);
  assert.match(print(problem), /why: .*gates, their limits/);
  assert.match(print(problem), /fix: .*Make two commits/);
});

// Real repositories: a small list, one released commit and the changes of each test.

const smallList = (since) => ({
  since,
  separate: [
    {
      name: 'gates',
      what: 'gates',
      paths: [
        'config/**',
        'scripts/**',
        '.github/workflows/**',
        'tests/protected-files.test.mjs',
        'package.json#scripts',
      ],
    },
  ],
  explained: [{ name: 'snapshots', what: 'snapshots', paths: ['tests/fixtures/**'] }],
  frozen: ['tests/fixtures/migrations.json'],
  neutral: ['**/*.md', 'package.json'],
  accepted: [],
});

async function repository(t) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-commits-'));
  t.after(() => removeTestDirectory(root));
  const git = (...args) =>
    execFileSync(
      'git',
      [
        ...['user.name=Test', 'user.email=test@invalid', 'commit.gpgsign=false', 'gc.auto=0'],
        ...['core.hooksPath=/dev/null', 'core.autocrlf=false', 'merge.conflictStyle=merge'],
      ]
        .flatMap((setting) => ['-c', setting])
        .concat(args),
      { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
  const write = async (files) => {
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), typeof text === 'string' ? text : JSON.stringify(text));
    }
  };
  const save = async (message, files) => {
    await write(files);
    git('add', '--all');
    git('commit', '--quiet', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '--quiet', '--initial-branch=main');
  const start = await save('Release', {
    'config/gates.json': 'one\n',
    'scripts/check-commits.mjs': '',
    'scripts/gates.mjs': '',
    'scripts/policy/history.mjs': '',
    'scripts/policy/protected-files.mjs': '',
    'tests/protected-files.test.mjs': '',
    '.github/workflows/check.yml': '',
    'apps/api/main.ts': 'one\n',
    'package.json': { scripts: { gate: 'node scripts/gates.mjs' }, version: '1' },
  });
  git('tag', 'v1.0.0');
  await save('The rule', {
    [LIST]: smallList(start),
    'tests/fixtures/migrations.json': { 'migration 001': 'a' },
  });
  const check = async () => codes((await checkCommits(root)).problems);
  return { root, git, save, start, check };
}

test('commits are judged one by one, not as one push', async (t) => {
  const { save, check } = await repository(t);
  await save('Stricter gate', { 'config/gates.json': 'two\n' });
  await save('Faster server', { 'apps/api/main.ts': 'two\n' });
  assert.deepEqual(await check(), []);
  await save('Both', { 'config/gates.json': 'three\n', 'apps/api/main.ts': 'three\n' });
  assert.deepEqual(await check(), ['mixed-change']);
  // The next honest commit does not wash the mixed one away.
  await save('Docs', { 'README.md': 'text\n' });
  assert.deepEqual(await check(), ['mixed-change']);
});

test('what npm run gate means is part of the gates; versions in package.json are not', async (t) => {
  const { save, check } = await repository(t);
  const gate = { gate: 'node scripts/gates.mjs' };
  await save('Version', {
    'package.json': { scripts: gate, version: '2' },
    'apps/api/main.ts': 'two\n',
  });
  assert.deepEqual(await check(), []);
  await save('Quiet gate', {
    'package.json': { scripts: { gate: 'true' }, version: '2' },
    'apps/api/main.ts': 'three\n',
  });
  assert.deepEqual(await check(), ['mixed-change']);
});

test('a clean merge of honest branches passes; a merge that hides a change does not', async (t) => {
  const { git, save, check } = await repository(t);
  git('switch', '--quiet', '--create', 'gates');
  await save('Gate of the branch', { 'config/gates.json': 'branch\n' });
  git('switch', '--quiet', 'main');
  await save('Code of main', { 'apps/api/main.ts': 'main\n' });
  git('merge', '--quiet', '--no-ff', '-m', 'Merge the gates', 'gates');
  assert.deepEqual(await check(), []);
  git('switch', '--quiet', '--create', 'docs');
  await save('Docs of the branch', { 'README.md': 'branch\n' });
  git('switch', '--quiet', 'main');
  git('merge', '--quiet', '--no-ff', '--no-commit', 'docs');
  await save('Merge the docs', { 'config/gates.json': 'weak\n', 'apps/api/main.ts': 'weak\n' });
  assert.deepEqual(await check(), ['mixed-change']);
});

test('a merge resolves conflicts in one kind of files at a time', async (t) => {
  const { root, git, save, check } = await repository(t);
  git('switch', '--quiet', '--create', 'branch');
  await save('Gate of the branch', { 'config/gates.json': 'branch\n' });
  await save('Code of the branch', { 'apps/api/main.ts': 'branch\n' });
  git('switch', '--quiet', 'main');
  await save('Gate of main', { 'config/gates.json': 'main\n' });
  await save('Code of main', { 'apps/api/main.ts': 'main\n' });
  const resolve = async (files) => {
    assert.throws(() => git('merge', '--quiet', '--no-ff', '-m', 'Merge', 'branch'));
    return save('Merge the branch', files);
  };
  await resolve({ 'config/gates.json': 'both\n', 'apps/api/main.ts': 'both\n' });
  assert.deepEqual(await check(), ['mixed-change']);
  // The way out that the refusal names.
  git('reset', '--quiet', '--hard', 'HEAD~1');
  await save('Take the gate of the branch', { 'config/gates.json': 'branch\n' });
  await resolve({ 'apps/api/main.ts': 'both\n' });
  assert.deepEqual(await check(), []);
  assert.equal(await readFile(join(root, 'config/gates.json'), 'utf8'), 'branch\n');
});

test('released migrations are compared with the newest release that has the record', async (t) => {
  const { git, save, check } = await repository(t);
  const record = (entries, why = 'Protected-change: the next schema version') =>
    save(`Migration\n\n${why}`, { 'tests/fixtures/migrations.json': entries });
  // Before a release has the record, its first version is what installations ran.
  await record({ 'migration 001': 'x' });
  assert.deepEqual(await check(), ['released-changed']);
  await record({ 'migration 001': 'a', 'migration 002': 'draft' });
  await record({ 'migration 001': 'a', 'migration 002': 'b' });
  assert.deepEqual(await check(), []);
  git('tag', 'v1.9.0');
  git('tag', 'v1.10.0');
  await record({ 'migration 001': 'a', 'migration 002': 'c' });
  assert.deepEqual(await check(), ['released-changed']);
  // A release build compares with the release before it, not with itself.
  git('tag', 'v1.11.0');
  assert.deepEqual(await check(), ['released-changed']);
  git('tag', '--delete', 'v1.11.0');
  await record({ 'migration 001': 'a', 'migration 002': 'b', 'migration 003': 'd' });
  assert.deepEqual(await check(), []);
});

test('a missing or incomplete history is a refusal', async (t) => {
  const { root, git, save, start, check } = await repository(t);
  await save('Mixed', { 'config/gates.json': 'two\n', 'apps/api/main.ts': 'two\n' });
  const copy = async (...options) => {
    const target = await mkdtemp(join(tmpdir(), 'arkvory-commits-'));
    t.after(() => removeTestDirectory(target));
    git('clone', '--quiet', ...options, pathToFileURL(root).href, target);
    return target;
  };
  const codesOf = async (folder) => codes((await checkCommits(folder)).problems);
  const [shallow, tagless, unpacked] = await Promise.all([
    copy('--depth=1'),
    copy('--no-tags'),
    copy(),
  ]);
  assert.deepEqual(await codesOf(shallow), ['history-shallow']);
  assert.deepEqual(await codesOf(tagless), ['release-tags-missing']);
  await rm(join(unpacked, '.git'), { recursive: true, force: true });
  assert.deepEqual(await codesOf(unpacked), ['history-missing']);
  // Commits are there, but not what one of them changed.
  const tree = git('rev-parse', 'HEAD^{tree}');
  const lost = join(root, '.git/objects', tree.slice(0, 2), tree.slice(2));
  await rename(lost, `${lost}.lost`);
  assert.deepEqual(await check(), ['history-unreadable']);
  await rename(`${lost}.lost`, lost);
  // A start that is not in the clone, then a branch that does not contain the start.
  await writeFile(join(root, LIST), JSON.stringify(smallList(id('c'))));
  assert.deepEqual(await check(), ['history-missing']);
  git('restore', LIST);
  git('switch', '--quiet', '--orphan', 'other');
  await save('Unrelated', { [LIST]: smallList(start) });
  assert.deepEqual(await check(), ['history-unrelated']);
});

test('CI reads the whole history and starts the check without npm', async () => {
  const original = await readFile('.github/workflows/check.yml', 'utf8');
  const checkout = (job) => job.steps.find((s) => s.uses?.startsWith('actions/checkout@'));
  for (const [mutate, message] of [
    [(w) => delete checkout(w.jobs.check).with['fetch-depth'], /CI check must check out/],
    [(w) => (checkout(w.jobs.verdict).with['fetch-depth'] = 1), /CI verdict must check out/],
    [(w) => w.jobs.verdict.steps.pop(), /must judge the commits directly/],
    [(w) => delete w.jobs.verdict.steps.at(-1).if, /must judge the commits directly/],
  ]) {
    const workflow = parse(original);
    mutate(workflow);
    assert.match(inspectWorkflow(stringify(workflow)).join('\n'), message);
  }
});
