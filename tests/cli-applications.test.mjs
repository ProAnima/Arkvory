// How arkvoryctl works with a list of applications (ADR 0106, step V2.3): who gets a command and
// in which order the tools of several applications reach a client. Today the program has one, so
// the applications here are made up. What Registry does in it: `cli-commands`, `cli-mcp-tools`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArguments } from '../apps/cli/dist/arguments.js';
import { runCommand } from '../apps/cli/dist/commands.js';
import { createMcpServer } from '../apps/cli/dist/mcp/server.js';
import { removeTestDirectory } from './helpers.mjs';

/** An application that answers with what it was given and registers one tool in every group. */
function application(name, commands) {
  const tool = (group) => (server) => {
    server.registerTool(`${name}_${group}`, { description: group }, () => ({ content: [] }));
  };
  return {
    commands,
    movesContent: () => false,
    run: (args, ...given) => Promise.resolve([name, args.words.join(' '), ...given]),
    tools: { browse: tool('browse'), fetch: tool('fetch'), write: tool('write') },
  };
}

test('Core goes first, then the first application that has the word', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'arkvory-cli-applications-'));
  const settings = {
    ARKVORY_CLI_HOME: home,
    ARKVORY_BASE_URL: 'https://arkvory.test',
    ARKVORY_TOKEN: 'probe-token',
  };
  const kept = Object.keys(settings).map((name) => [name, process.env[name]]);
  const { fetch } = globalThis;
  t.after(async () => {
    globalThis.fetch = fetch;
    for (const [name, value] of kept)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    await removeTestDirectory(home);
  });
  Object.assign(process.env, settings);
  globalThis.fetch = () => Promise.resolve(Response.json({}, { status: 404 }));
  const applications = [
    application('one', ['draw', 'doctor', 'skill']),
    application('two', ['paint', 'draw']),
  ];
  const { signal } = new AbortController();
  const progress = () => undefined;
  const run = (...words) => runCommand(parseArguments(words), signal, progress, applications);
  const [name, line, connected, ...rest] = await run('draw', 'a');
  assert.deepEqual([name, line], ['one', 'draw a']);
  assert.deepEqual([connected.server, connected.repository], ['https://arkvory.test/', 'releases']);
  // The very signal of the process: a command may wait for more than its requests.
  assert.equal(rest[0], signal);
  assert.equal(rest[1], progress);
  assert.equal((await run('paint'))[0], 'two');
  // `doctor` and `skill` stay with Core: the first asks the server, the second knows no `a`.
  await assert.rejects(run('doctor'), { status: 404 });
  await assert.rejects(run('skill', 'a'), { code: 'unknown_command' });
  await assert.rejects(run('list'), { code: 'unknown_command' });
});

test('the groups of tools keep their order, and the one that writes needs --write', () => {
  const context = {
    client: {},
    repository: 'releases',
    root: tmpdir(),
    maxOutputBytes: 65536,
    secrets: [],
    requestTimeoutMs: 1000,
  };
  const names = (extra) => {
    const order = [];
    const first = application('one', []);
    // The first call an application gets: from here on every tool is noted, those of Core too.
    const browse = (server, ...given) => {
      const register = server.registerTool.bind(server);
      server.registerTool = (name, ...rest) => {
        order.push(name);
        return register(name, ...rest);
      };
      first.tools.browse(server, ...given);
    };
    const applications = [{ ...first, tools: { ...first.tools, browse } }, application('two', [])];
    createMcpServer({ ...context, ...extra }, new Set(), '1.0.0', applications);
    return order;
  };
  const reading = ['one_browse', 'two_browse', 'arkvory_status', 'one_fetch', 'two_fetch'];
  assert.deepEqual(names({}), reading);
  const write = { repositories: null, checkpoints: tmpdir(), server: 'https://arkvory.test/' };
  assert.deepEqual(names({ write }), [...reading, 'one_write', 'two_write']);
});
