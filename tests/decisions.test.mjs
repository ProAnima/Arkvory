// The headers of the ADRs, the refusals of the `policy` gate and the generated list of decisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FOLDER,
  LIST,
  checkDecisions,
  inspectDecisions,
  readDecisions,
  renderDecisions,
  repositoryPaths,
  splitHeader,
} from '../scripts/policy/decisions.mjs';
import { internalPage } from '../scripts/wiki/internal.mjs';
import { removeTestDirectory } from './helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const exists = (path) => ['apps/api', 'packages/sdk'].includes(path);

const fields = (number, changes = {}) => ({
  id: `'${number}'`,
  status: 'accepted',
  date: '2027-01-15',
  owner: 'Ian Panaev',
  affects: '[apps/api]',
  supersedes: '[]',
  implemented: 'full',
  ...changes,
});
/** A decision as a file; a field changed to null is left out. */
const adr = (number, changes, title = `${number}. Решение ${number}`) => ({
  file: `${number}-some-choice.md`,
  text: [
    '---',
    ...Object.entries(fields(number, changes)).flatMap(([field, value]) =>
      value === null ? [] : [`${field}: ${value}`],
    ),
    '---',
    '',
    `# ${title}`,
    '',
    'Статус: принято.',
    '',
  ].join('\n'),
});
const problemsOf = (...documents) => inspectDecisions(documents, exists).problems;
/** Exactly one refusal, which names the file at fault and says what is wrong. */
const refused = (documents, file, message) => {
  const problems = problemsOf(...documents);
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0].startsWith(`${FOLDER}/${file}`), problems[0]);
  assert.match(problems[0], message);
};

test('a complete header passes; one that is absent, broken or short of a field does not', () => {
  assert.deepEqual(problemsOf(adr('0201'), adr('0202', { implemented: 'none' })), []);
  const bare = { file: '0201-some-choice.md', text: '# 0201. Решение\n\nСтатус: принято.\n' };
  refused([bare], '0201', /no header/);
  // Fields written below the title are prose, not a header.
  refused([{ ...bare, text: `# 0201. Решение\n\n${adr('0201').text}` }], '0201', /no header/);
  refused([{ ...bare, text: '---\nid: [\n---\n\n# X\n' }], '0201', /not valid YAML/);
  refused([{ ...bare, text: '---\n- 1\n---\n\n# X\n' }], '0201', /must consist of fields/);
  for (const field of Object.keys(fields('0201')))
    refused([adr('0201', { [field]: null })], '0201', new RegExp(`no field ${field}$`));
  refused([adr('0201', { supersede: '[]' })], '0201', /unknown field supersede$/);
  refused([adr('0201', {}, '')], '0201', /no title/);
});

test('a status outside the vocabulary is refused, the old spellings included', () => {
  for (const status of ['принято', 'Accepted', 'draft', 'unknown', '[accepted]', "''"])
    refused([adr('0201', { status })], '0201', /status must be one of proposed, accepted, super/);
});

test('values of the other fields are checked', () => {
  for (const [changes, message] of [
    [{ date: '15.01.2027' }, /date must be a day/],
    [{ date: '2027-02-30' }, /date must be a day/],
    [{ owner: "' '" }, /owner must be a name/],
    [{ implemented: 'yes' }, /implemented must be one of full, partial, none/],
    [{ affects: 'apps/api' }, /affects must list paths/],
    [{ affects: '[]' }, /affects may be empty only when implemented is none/],
    [{ affects: '[apps/api, apps/gone]' }, /affects names a missing path: apps\/gone/],
    [{ affects: '[apps/api, apps/api]' }, /affects repeats apps\/api/],
    [{ supersedes: "'0200'" }, /supersedes must list decision numbers/],
    [{ supersedes: '[200]' }, /supersedes must list decision numbers/],
    [{ supersedes: "[{ id: '0200' }]" }, /supersedes must list decision numbers/],
    [{ superseded_by: "[{ id: '0202', part: x }]" }, /superseded_by must list decision numbers/],
  ])
    refused([adr('0201', changes)], '0201', message);
  assert.deepEqual(problemsOf(adr('0201', { affects: '[]', implemented: 'none' })), []);
});

test('unknown is allowed only where the decision is older than the header', () => {
  for (const field of ['date', 'owner', 'affects', 'implemented']) {
    assert.deepEqual(problemsOf(adr('0103', { [field]: 'unknown' })), []);
    refused([adr('0104', { [field]: 'unknown' })], '0104', new RegExp(`${field} is unknown`));
  }
});

test('a number is used once and is the number of the file', () => {
  const twin = { ...adr('0201'), file: '0201-another-choice.md' };
  refused([adr('0201'), twin], '0201-another-choice.md', /number 0201 is taken by 0201-some/);
  refused([{ ...adr('0201'), file: '0202-some-choice.md' }], '0202', /id must be '0202'/);
  // YAML reads an unquoted 0201 as a number and drops the zero.
  refused([adr('0201', { id: '0201' })], '0201', /id must be '0201'/);
  for (const file of ['201-choice.md', '0201_choice.md', 'notes.md'])
    refused([{ ...adr('0201'), file }], file, /is named NNNN-short-name\.md/);
});

test('a broken link of a replacement is refused', () => {
  refused([adr('0202', { supersedes: "['0999']" })], '0202', /supersedes 0999, which does not ex/);
  refused([adr('0202', { superseded_by: "['0999']" })], '0202', /superseded_by 0999, which does/);
  refused([adr('0202', { supersedes: "['0202']" })], '0202', /0202, which is not an earlier/);
  refused(
    [adr('0201'), adr('0202', { supersedes: "['0201', { id: '0201', part: сроки }]" })],
    '0202',
    /supersedes repeats 0201/,
  );
});

test('a one-sided replacement is refused from either side, whole or partial', () => {
  for (const link of ["'0201'", "{ id: '0201', part: сроки }"])
    refused(
      [adr('0201'), adr('0202', { supersedes: `[${link}]` })],
      '0202',
      /0201-some-choice\.md does not name '0202' in superseded_by/,
    );
  refused(
    [adr('0201', { status: 'superseded', superseded_by: "['0202']" }), adr('0202')],
    '0201',
    /0202-some-choice\.md does not name '0201' in supersedes/,
  );
});

test('the status of a replaced decision agrees with its replacement', () => {
  const old = (changes) => adr('0201', { superseded_by: "['0202']", ...changes });
  const whole = (changes) => adr('0202', { supersedes: "['0201']", ...changes });
  const part = (changes) => adr('0202', { supersedes: "[{ id: '0201', part: x }]", ...changes });
  assert.deepEqual(problemsOf(old({ status: 'superseded' }), whole()), []);
  refused([old(), whole()], '0202', /as a whole, but 0201-some-choice\.md is accepted/);
  // A replaced part leaves the rest in force; a proposal leaves everything in force.
  assert.deepEqual(problemsOf(old(), part()), []);
  assert.deepEqual(problemsOf(old(), whole({ status: 'proposed' })), []);
  const proposal = [old({ status: 'superseded' }), whole({ status: 'proposed' })];
  refused(proposal, '0201', /superseded_by names no accepted decision/);
  refused([adr('0201', { status: 'superseded' })], '0201', /superseded_by names no accepted/);
});

test('the list says what is in force, what replaced the rest and which code is concerned', () => {
  const { decisions, problems } = inspectDecisions(
    [
      adr('0101', { status: 'superseded', superseded_by: "['0104']" }),
      adr('0102', { superseded_by: "['0104', '0106']", affects: '[packages/sdk]' }),
      adr('0103', { owner: 'unknown' }, 'ADR 0103: старое решение'),
      adr('0104', { supersedes: "['0101', { id: '0102', part: сроки }]", implemented: 'partial' }),
      adr('0105', { status: 'proposed', affects: '[apps/api, packages/sdk]' }),
      adr('0106', { status: 'proposed', implemented: 'none', supersedes: "['0102']" }),
    ],
    exists,
  );
  assert.deepEqual(problems, []);
  const list = renderDecisions(decisions);
  const section = (title) => list.split(`## ${title}\n`)[1].split('\n## ')[0];
  const items = (title) => section(title).match(/^- .*$/gm);
  const link = (number) => `[${number}](${number}-some-choice.md)`;
  assert.deepEqual(items('По частям кода'), [
    '- `apps/api`: 0103, 0104; не приняты 0105',
    '- `packages/sdk`: 0102; не приняты 0105',
  ]);
  assert.deepEqual(items('Действуют'), [
    `- ${link('0102')} Решение 0102 — частично заменено: 0104 (сроки); предложена замена: 0106`,
    `- ${link('0103')} Старое решение`,
    `- ${link('0104')} Решение 0104 — в коде частично`,
  ]);
  assert.deepEqual(items('В коде, но не приняты'), [`- ${link('0105')} Решение 0105`]);
  assert.deepEqual(items('Только предложены'), [`- ${link('0106')} Решение 0106`]);
  assert.deepEqual(items('Заменены'), [`- ${link('0101')} Решение 0101 — заменено: 0104`]);
  assert.deepEqual(items('Неизвестные поля'), ['- `owner`: 0103']);
});

test('the repository passes; a spoiled ADR or a stale list in a copy of it does not', async (t) => {
  const copy = await mkdtemp(join(tmpdir(), 'arkvory-decisions-'));
  t.after(() => removeTestDirectory(copy));
  await mkdir(join(copy, 'docs'));
  await cp(join(root, FOLDER), join(copy, FOLDER), { recursive: true });
  const paths = repositoryPaths(root);
  const check = () => checkDecisions(copy, paths);
  assert.deepEqual(await check(), []);
  const replaced = join(copy, FOLDER, '0010-common-package-download.md');
  const original = await readFile(replaced, 'utf8');
  const spoil = async (from, to) => {
    assert.ok(original.includes(from));
    await writeFile(replaced, original.replace(from, to));
    return (await check()).join('\n');
  };
  assert.match(await spoil('status: superseded', 'status: Заменено'), /0010.*status must be/);
  assert.match(await spoil(/^---[\s\S]*?\n---\n/.exec(original)[0], ''), /0010.*no header/);
  assert.match(await spoil('status: superseded', 'status: accepted'), /0045.*as a whole/);
  // A valid change that is not in the list yet: only the list is at fault.
  assert.equal(
    await spoil('# ADR 0010: ', '# ADR 0010: прежнее '),
    `${FOLDER}/${LIST}: out of date; run npm run adr`,
  );
  await writeFile(join(copy, FOLDER, LIST), (await readDecisions(copy, paths)).list);
  assert.deepEqual(await check(), []);
  await rm(join(copy, FOLDER, LIST));
  assert.match((await check()).join('\n'), /DECISIONS\.md: out of date/);
});

test('paths are compared as Linux does and stay inside the repository', () => {
  const paths = repositoryPaths(root);
  for (const path of ['apps/api', 'docs/adr', 'AGENTS.md']) assert.ok(paths(path), path);
  for (const path of [
    'apps/API',
    'agents.md',
    'apps/api/',
    '/apps',
    'apps/../apps/api',
    '.',
    '',
    'AGENTS.md/x',
  ])
    assert.ok(!paths(path), path);
});

test('the template gives a valid decision once its placeholders are filled in', async () => {
  const template = await readFile(join(root, FOLDER, '0000-template.md'), 'utf8');
  const text = template.replaceAll('NNNN', '0201').replaceAll('YYYY-MM-DD', '2027-01-15');
  assert.deepEqual(problemsOf({ file: '0201-some-choice.md', text }), []);
});

test('the site shows a decision without its header, which would become a heading there', () => {
  const { text } = adr('0201');
  assert.equal(splitHeader(text).header.split('\n')[0], "id: '0201'");
  const source = `${FOLDER}/0201-some-choice.md`;
  const page = internalPage(source, text, new Map([[source, 'internal/adr/0201-some-choice.md']]));
  assert.equal(
    page,
    '---\ntitle: "0201. Решение 0201"\n---\n\n# 0201. Решение 0201\n\nСтатус: принято.\n',
  );
  // A document without a header is copied whole, and a rule inside the text is not a header.
  assert.deepEqual(splitHeader('# A\n\n---\n\nb\n'), { header: null, body: '# A\n\n---\n\nb\n' });
});
