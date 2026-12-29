import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  answerStatisticsCommand,
  askStatistics,
  numberTerminal,
  recordStatisticsOption,
  settleStatisticsOption,
} from '../apps/deploy/dist/statistics-setup.js';
import { hubSettings, recordStatistics } from '../apps/deploy/dist/hub-settings.js';
import { answerStatistics, statisticsId } from '../apps/deploy/dist/statistics-consent.js';
import { removeTestDirectory } from './helpers.mjs';

/** A terminal that answers from a list; null when the list is used up (end of input). */
function terminal(answers) {
  const shown = [];
  return {
    shown,
    asked: () => shown.filter((line) => line === 'Answer 1 or 2: ').length,
    write: (text) => shown.push(text),
    question: async (prompt) => {
      shown.push(prompt);
      return answers.length ? answers.shift() : null;
    },
  };
}
async function installation(t) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-statistics-'));
  t.after(() => removeTestDirectory(root));
  await mkdir(join(root, 'config'));
  return root;
}

test('the question has two equal answers and no default', async () => {
  const yes = terminal(['', 'yes', ' 1 ']);
  assert.equal(await askStatistics(yes), true);
  assert.equal(yes.asked(), 3, 'Enter alone or another word asks again');
  assert.match(yes.shown[0], /Help improve Arkvory\?/);
  assert.match(yes.shown[0], /1 {2}Send statistics\n {2}2 {2}Do not send/);
  assert.equal(await askStatistics(terminal(['2'])), false);
  assert.equal(await askStatistics(terminal([])), null, 'the end of input is no answer');
});

test('configure asks in a terminal only while nobody has answered', async (t) => {
  const root = await installation(t);
  const options = new Map([['update-channel', 'beta']]);
  const yes = terminal(['1']);
  await settleStatisticsOption('configure', root, options, undefined, yes);
  assert.equal(options.get('statistics'), 'on');
  // No terminal (scripts, CI, services): no question, nothing changes, nothing is sent.
  const quiet = new Map();
  await settleStatisticsOption('configure', root, quiet, 'on', null);
  assert.equal(quiet.has('statistics'), false, 'the variable is for installs only');
  // An input that ends before an answer leaves the question open.
  const open = new Map();
  await settleStatisticsOption('configure', root, open, undefined, terminal([]));
  assert.equal(open.has('statistics'), false);
  await recordStatistics(root, false);
  const later = terminal(['1']);
  await settleStatisticsOption('configure', root, new Map(), undefined, later);
  assert.equal(later.shown.length, 0, 'asked once: a refusal is not asked again');
  // An explicit flag is the answer, and a wrong value is refused before anything runs.
  const flagged = terminal(['1']);
  await settleStatisticsOption(
    'configure',
    root,
    new Map([['statistics', 'off']]),
    undefined,
    flagged,
  );
  assert.equal(flagged.shown.length, 0);
  await assert.rejects(
    settleStatisticsOption('configure', root, new Map([['statistics', 'yes']]), undefined, null),
    /--statistics is on or off/,
  );
});

test('an install stays unanswered unless a flag or ARKVORY_STATISTICS answers', async (t) => {
  const root = await installation(t);
  const plain = new Map();
  await settleStatisticsOption('install', root, plain, undefined, terminal(['1']));
  assert.equal(plain.has('statistics'), false, 'installs never stop to ask');
  await recordStatisticsOption(root, plain);
  assert.equal((await hubSettings(root)).statistics.asked, null);
  assert.equal(statisticsId((await hubSettings(root)).statistics), null);
  const empty = new Map();
  await settleStatisticsOption('finish-install', root, empty, '', null);
  assert.equal(empty.has('statistics'), false);
  await assert.rejects(
    settleStatisticsOption('install', root, new Map(), 'true', null),
    /ARKVORY_STATISTICS is on or off/,
  );
  const variable = new Map();
  await settleStatisticsOption('apply-installer', root, variable, 'on', null);
  await recordStatisticsOption(root, variable);
  const { statistics } = await hubSettings(root);
  assert.equal(statistics.enabled, true);
  assert.equal(statisticsId(statistics), statistics.installId);
  // The flag wins over the variable.
  const flag = new Map([['statistics', 'off']]);
  await settleStatisticsOption('install', root, flag, 'on', null);
  await recordStatisticsOption(root, flag);
  assert.equal(statisticsId((await hubSettings(root)).statistics), null);
});

test('the answer rules: only a dated yes has an id, and an off always drops it', () => {
  const now = '2026-12-10T09:00:00.000Z';
  let n = 0;
  const id = () => `00000000-0000-4000-8000-00000000000${String(++n)}`;
  const unasked = { enabled: false, asked: null, installId: null };
  assert.equal(statisticsId(unasked), null);
  const yes = answerStatistics(unasked, true, now, id);
  assert.equal(statisticsId(yes), yes.installId);
  assert.equal(answerStatistics(yes, true, now, id).installId, yes.installId);
  const no = answerStatistics(yes, false, now, id);
  assert.deepEqual(no, { enabled: false, asked: now, installId: null });
  assert.notEqual(answerStatistics(no, true, now, id).installId, yes.installId);
});

test('a command names the install number on the terminal: the current one, and the previous once', async (t) => {
  const root = await installation(t);
  const brand = JSON.parse(await readFile('branding/l10n/en.json', 'utf8'));
  const email = 'info@proanima.net';
  const text = (key) => brand[`settings.install_id.${key}`].replace('{email}', email);
  const said = async (enabled) => {
    const shown = terminal([]);
    const { statistics } = await answerStatisticsCommand(root, enabled, shown);
    return { id: statisticsId(statistics), shown: shown.shown };
  };
  assert.deepEqual((await said(false)).shown, [], 'a first no: there never was a number');
  const first = await said(true);
  assert.deepEqual(first.shown, [`${text('label')}: ${first.id}\n${text('hint')}`]);
  const again = await said(true);
  assert.equal(again.id, first.id);
  assert.deepEqual(again.shown, first.shown, 'a repeated yes keeps the number and shows it');
  const old = `${text('old')}: ${first.id}\n${text('old_hint')}`;
  assert.deepEqual((await said(false)).shown, [old]);
  assert.deepEqual((await said(false)).shown, [], 'once: it is kept nowhere');
});

test('a number goes to a terminal only, never to output that may be kept', async (t) => {
  const root = await installation(t);
  const lines = [];
  const stream = (isTTY) => ({ isTTY, write: (line) => lines.push(line) });
  assert.equal(numberTerminal([stream(false), stream(undefined)]), null);
  // Standard output went to a file, but the person still sees the error stream.
  numberTerminal([stream(false), stream(true)]).write('seen');
  assert.deepEqual(lines, ['seen\n']);
  const { statistics } = await answerStatisticsCommand(root, true, null);
  const printed = [];
  for (const output of [process.stdout, process.stderr])
    t.mock.method(output, 'write', (chunk) => {
      printed.push(String(chunk));
      return true;
    });
  await answerStatisticsCommand(root, false, null);
  t.mock.restoreAll();
  assert.match(printed.join(''), /previous install number is not printed/);
  assert.ok(!printed.join('').includes(statistics.installId));
});
