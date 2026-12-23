import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { execute, parseArguments as parseCli } from '../apps/cli/dist/index.js';
import { parseArguments as parseBackup } from '../apps/backup/dist/arguments.js';
import { parseLicenseCommand } from '../apps/deploy/dist/license-commands.js';
import { moduleCommand } from '../apps/deploy/dist/module-commands.js';
import { roleCommand } from '../apps/deploy/dist/runtime.js';
import { storageCommand } from '../apps/deploy/dist/storage-commands.js';
import { assertBaseline } from './baseline.mjs';
import { candidateWords, refusal, runMain } from './command-probe.mjs';
import { removeTestDirectory } from './helpers.mjs';

const FILE = 'tests/command-baseline.test.mjs';
const UNKNOWN = '--unknown-probe';
/** Arguments of a command: the first is also the name of a file that exists. */
const fillers = ['sample', 'second', 'third'];

/** An empty home and working directory: commands that keep files locally write only there. */
async function sandbox(t) {
  const home = await mkdtemp(join(tmpdir(), 'arkvory-commands-'));
  const previous = process.cwd();
  const names = ['HOME', 'USERPROFILE', 'ARKVORY_CLI_HOME', 'ARKVORY_BASE_URL', 'ARKVORY_TOKEN'];
  const kept = names.map((name) => [name, process.env[name]]);
  const fetched = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = fetched;
    process.chdir(previous);
    for (const [name, value] of kept)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    await removeTestDirectory(home);
  });
  Object.assign(process.env, {
    HOME: home,
    USERPROFILE: home,
    ARKVORY_CLI_HOME: join(home, '.probe'),
    ARKVORY_BASE_URL: 'https://arkvory.test',
    ARKVORY_TOKEN: 'probe'.repeat(8),
  });
  assert.equal(homedir(), home, 'the probe must not touch the real home directory');
  process.chdir(home);
  await writeFile(fillers[0], 'x');
}

/** Values the parser itself reads; the others get `1`. */
const values = { transfer: 'core', lang: 'en', class: 'bulk', repository: 'releases' };
const refusals = ['unknown_command', 'unexpected_argument', 'missing_argument'];

/**
 * Runs arkvoryctl without a network: the answer is the first request the command makes, or the
 * code it stops with. Reaching a request means the arguments were accepted.
 */
function cliProbe() {
  let request;
  let controller;
  globalThis.fetch = (url, options) => {
    request = `${options?.method ?? 'GET'} ${new URL(url.url ?? url).pathname}`;
    controller.abort();
    return Promise.reject(new Error('no network in this test'));
  };
  const outcome = async (run) => {
    request = undefined;
    controller = new AbortController();
    const { write } = process.stderr;
    process.stderr.write = () => true;
    try {
      await run(controller.signal);
      return request ?? 'done';
    } catch (error) {
      return request ?? error.code ?? 'failed';
    } finally {
      process.stderr.write = write;
    }
  };
  return {
    run: (args) => outcome((signal) => execute(parseCli(args), signal, () => undefined)),
    /** Through `main.js`, which knows commands `execute` does not. */
    main: (args) =>
      outcome(async () => {
        const last = JSON.parse((await runMain('cli', [...args, '--json'])).at(-1));
        if (last.error) throw Object.assign(new Error('refused'), { code: last.error.code });
      }),
  };
}

/**
 * Commands `main.js` knows, each with the way to run it. The server address is wrong meanwhile: a
 * command that needs one stops there, before it looks at a subcommand it may miss.
 */
async function cliCommands(probe, words) {
  const address = process.env.ARKVORY_BASE_URL;
  process.env.ARKVORY_BASE_URL = 'ftp://arkvory.test';
  const found = [];
  for (const word of words) {
    if ((await probe.main([word])) === 'unknown_command') continue;
    const direct = (await probe.run([word])) !== 'unknown_command';
    found.push([word, direct ? probe.run : probe.main]);
  }
  process.env.ARKVORY_BASE_URL = address;
  return found;
}

/** Words after `command` that do not behave like an arbitrary one: its subcommands. */
async function cliSubcommands(run, command, words) {
  const answers = async (word) => {
    const all = [];
    for (let extra = 0; extra < fillers.length; extra++)
      all.push(await run([command, word, ...fillers.slice(0, extra)]));
    return all.join('\n');
  };
  const arbitrary = await answers('zzzz');
  const found = [];
  for (const word of words)
    if ((await answers(word)) !== arbitrary.replaceAll('zzzz', word)) found.push(word);
  return found;
}

/** The smallest number of arguments the command accepts, with what it does then. */
async function accepted(run, prefix) {
  for (let count = 0; count <= fillers.length; count++) {
    const args = [...prefix, ...fillers.slice(0, count)];
    const answer = await run(args);
    if (!refusals.includes(answer)) return { args, count, answer };
  }
  throw new Error(`No accepted arguments for arkvoryctl ${prefix.join(' ')}`);
}

/** Every option the parser knows: a flag, or one with a value. */
function cliOptions(words) {
  const kinds = new Map();
  for (const word of words) {
    const answer = refusal(() => parseCli([`--${word}`]));
    if (answer !== 'unknown_option') kinds.set(word, answer === null ? 'flag' : 'value');
  }
  return kinds;
}

/** The options a command takes with `args`; the others are `option_not_supported`. */
async function supported(run, args, options) {
  const found = [];
  for (const [name, kind] of options) {
    const given = kind === 'flag' ? [`--${name}`] : [`--${name}`, values[name] ?? '1'];
    if ((await run([...args, ...given])) !== 'option_not_supported') found.push(name);
  }
  return found;
}

const list = (names) => (names.length === 0 ? 'none' : names.join(', '));

/** What one command takes; a flag that changes the other options gets a list of its own. */
async function cliLine(run, prefix, options, common) {
  const { args, count, answer } = await accepted(run, prefix);
  const own = (names) => names.filter((name) => !common.includes(name));
  const base = own(await supported(run, args, options));
  const parts = [`arguments ${String(count)}`, `options ${list(base)}`];
  for (const flag of base.filter((name) => options.get(name) === 'flag')) {
    const rest = [...options].filter(([name]) => name !== flag);
    const changed = own(await supported(run, [...args, `--${flag}`], rest));
    if (list(changed) !== list(base.filter((name) => name !== flag)))
      parts.push(`options with --${flag} ${list(changed)}`);
  }
  const effect = answer.includes('/') ? `asks ${answer}` : `ends with ${answer}`;
  return [...parts, effect].join('; ');
}

async function cliLines() {
  const probe = cliProbe();
  const words = await candidateWords('cli');
  const options = cliOptions(words);
  // `doctor` takes no option of its own: what it accepts, every command does.
  const common = await supported(probe.run, ['doctor'], options);
  const lines = {};
  for (const [name, kind] of options)
    lines[`arkvoryctl --${name}`] = common.includes(name) ? `${kind}; every command` : kind;
  // Read before any command: they need none.
  for (const name of ['help', 'version'])
    assert.equal(await probe.main([`--${name}`]), 'done', `arkvoryctl --${name}`);
  common.push('help', 'version');
  for (const [command, run] of await cliCommands(probe, words)) {
    const found = run === probe.run ? await cliSubcommands(run, command, words) : [];
    const prefixes = found.length === 0 ? [[command]] : found.map((word) => [command, word]);
    for (const prefix of prefixes)
      lines[`arkvoryctl ${prefix.join(' ')}`] = await cliLine(run, prefix, options, common);
  }
  return lines;
}

/** Text of a deploy message without its time and level. */
const said = async (args) => (await runMain('deploy', args)).at(-1).replace(/^\S+ [A-Z]+ /, '');

/** `arkvory <command>`: every option belongs to all of them, one list for the tool. */
async function deployLines(words) {
  const lines = {};
  const tools = [];
  // An unknown option stops a known command before it does anything.
  for (const word of words) {
    const answer = await said([word, UNKNOWN]);
    if (answer.startsWith('Unknown option ')) lines[`arkvory ${word}`] = 'command';
    else if (!answer.startsWith('Unknown command ')) tools.push(word);
  }
  assert.deepEqual(
    tools,
    ['help', 'license', 'module', 'storage'],
    'arkvory has another command with arguments of its own: describe it in this test as well',
  );
  assert.equal(lines['arkvory status'], 'command', 'the options below are asked of this command');
  for (const word of words) {
    const answer = await said(['status', `--${word}`]);
    if (answer.startsWith('Unknown option ')) continue;
    lines[`arkvory --${word}`] = answer.startsWith('Missing ') ? 'value' : 'flag';
  }
  return lines;
}

/** Options of a parser: `ask` gives its message for one word, null when it is content. */
async function optionsOf(words, ask, unknown) {
  const found = [];
  for (const word of words) {
    const answer = await ask(word);
    if (answer?.startsWith(unknown)) continue;
    found.push(answer?.startsWith('Missing ') ? `${word} VALUE` : word);
  }
  return list(found);
}

const messageOf = (run) =>
  run().then(
    () => null,
    (error) => error.message,
  );

/** `arkvory module …`: without `--root` its parser stops before any work. */
async function moduleLines(words) {
  const lines = {};
  const ask = (args) => messageOf(() => moduleCommand(args));
  const names = [...words, ...words.map((word) => `trust ${word}`)];
  for (const name of names) {
    const prefix = name.split(' ');
    const count = /takes (\d) argument/.exec(await ask([...prefix, ...Array(9).fill('x')]));
    if (!count) continue;
    const options = await optionsOf(
      words,
      (word) => ask([...prefix, `--${word}`]),
      'Unknown option ',
    );
    lines[`arkvory module ${name}`] = `arguments ${count[1]}; options ${options}`;
  }
  return lines;
}

function licenseCounts(name) {
  const id = `lic_${'0'.repeat(26)}`;
  const wrong = 'Wrong number of arguments';
  return [0, 1, 2, 3].filter((count) => {
    const args = [name, ...Array(count).fill(id), '--root', 'anywhere'];
    return !refusal(() => parseLicenseCommand(args))?.startsWith(wrong);
  });
}

async function licenseLines(words) {
  const lines = {};
  for (const name of words) {
    const ask = (word) => refusal(() => parseLicenseCommand([name, `--${word}`]));
    if (ask('root').startsWith('Usage: ')) continue;
    const options = await optionsOf(words, ask, 'Unknown option ');
    lines[`arkvory license ${name}`] =
      `arguments ${licenseCounts(name).join(' or ')}; options ${options}`;
  }
  return lines;
}

/** `arkvory storage …` in a directory without an installation: it stops at reading its state. */
async function storageLines(words) {
  const lines = {};
  const ask = (...args) => messageOf(() => storageCommand([...args, '--root', process.cwd()]));
  for (const name of words) {
    if ((await ask(name)).startsWith('Usage: ')) continue;
    const options = await optionsOf(words, (word) => ask(name, `--${word}`, 'x'), 'Usage: ');
    lines[`arkvory storage ${name}`] = `options ${options}, each with a value`;
  }
  return lines;
}

/** What the launcher of an installation starts for each role. */
function roleLines(words) {
  const lines = {};
  for (const role of words) {
    let line;
    try {
      const { entry, argv, service } = roleCommand(role);
      line = `${[entry, ...argv].join(' ')}; ${service ? 'service' : 'one run'}`;
    } catch (error) {
      if (error.message === 'Invalid service role') continue;
      line = `without arguments: ${error.message}`;
    }
    lines[`launcher ${role}`] = line;
  }
  return lines;
}

/** `arkvory-backup …`: its parser is a pure function. */
async function backupLines(words) {
  const lines = {};
  const ask = (args) => refusal(() => parseBackup(args));
  const commands = words.filter((word) => !ask([word])?.startsWith('Unknown command'));
  assert.ok(commands.includes('vault'), 'arkvory-backup vault');
  const prefixes = commands.filter((word) => word !== 'vault').map((word) => [word]);
  for (const word of words) {
    if (!ask(['vault', word, 'directory']).startsWith('Usage: ')) prefixes.push(['vault', word]);
    const key = ask(['vault', 'key', word, '--vault', 'directory']);
    if (!key?.startsWith('Usage: ')) prefixes.push(['vault', 'key', word]);
  }
  for (const prefix of prefixes.filter((words) => words.join(' ') !== 'vault key')) {
    const args = prefix[1] === 'init' ? [...prefix, 'directory'] : prefix;
    const vault = prefix[1] === 'key' ? ['--vault', 'directory'] : [];
    const found = [];
    for (const word of words) {
      const alone = ask([...args, `--${word}`]);
      const given = alone?.startsWith('Missing value') ? [`--${word}`, 'x'] : [`--${word}`];
      const answer = word === 'vault' ? alone : ask([...args, ...vault, ...given]);
      if (/^(Unknown argument|Usage)|does not apply$/.test(answer ?? '')) continue;
      found.push(given.length === 2 ? `${word} VALUE` : word);
    }
    const all = found.length === words.length;
    lines[`arkvory-backup ${prefix.join(' ')}`] = all
      ? 'ignores what follows'
      : `options ${list(found)}`;
  }
  return lines;
}

test('commands, subcommands and options of arkvoryctl', async (t) => {
  await sandbox(t);
  await assertBaseline('commands-arkvoryctl', await cliLines(), FILE);
});

test('commands, subcommands and options of arkvory, its launcher and arkvory-backup', async (t) => {
  await sandbox(t);
  const words = await candidateWords('deploy');
  const lines = {
    ...(await deployLines(words)),
    ...(await moduleLines(words)),
    ...(await licenseLines(words)),
    ...(await storageLines(words)),
    ...roleLines(words),
    ...(await backupLines(await candidateWords('backup'))),
  };
  await assertBaseline('commands-arkvory', lines, FILE);
});
