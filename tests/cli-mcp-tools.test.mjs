// The tools `arkvoryctl mcp` offers: their order, names, texts and schemas, which of them each
// right of a key brings, and that nothing writes without --write. The real process runs, so this
// holds however the tools reach the server inside.
import test from 'node:test';
import assert from 'node:assert/strict';
import { servicePermissionNames } from '@proanima/arkvory-contracts';
import { assertBaseline } from './baseline.mjs';
import { arkvoryctl, inParallel } from './cli-process.mjs';

const FILE = 'tests/cli-mcp-tools.test.mjs';
const ID = '00000000-0000-4000-8000-000000000001';
const file = { file: 'a.bin' };
/** The tools that write, each with arguments it takes. */
const writers = {
  arkvory_upload: file,
  arkvory_publish_package: file,
  arkvory_promote: { id: ID, stage: 'qa' },
  arkvory_stage_remove: { id: ID, stage: 'qa' },
  arkvory_annotate: { id: ID, expectedRevision: 1, labels: ['x'] },
};
const reads = [
  'artifact.list',
  'artifact.read',
  'annotation.read',
  'package.read',
  'asset.read',
  'content.read',
];
const uploads = ['upload.create', 'upload.read', 'upload.write', 'upload.complete'];
const writes = [...uploads, 'package.publish', 'artifact.promote', 'annotation.write'];
const asksRights = 'GET auth/permissions';

/** Starts `mcp` for a key with `actions` and speaks to it as an agent client does. */
async function connect(t, actions, args = [], options = {}) {
  const rights = {
    id: 'agent',
    profile: 'legacy',
    serviceAdministration: false,
    bindings: [{ resource: { kind: 'repository', id: 'releases' }, actions }],
  };
  const { start } = await arkvoryctl(t, (line) =>
    line === asksRights ? { json: rights } : undefined,
  );
  const { child, ended, output } = await start(['mcp', ...args], options);
  const waiting = new Map();
  let read = 0;
  child.stdout.on('data', () => {
    for (let end; (end = output.stdout.indexOf('\n', read)) >= 0; read = end + 1) {
      const message = JSON.parse(output.stdout.slice(read, end));
      waiting.get(message.id)?.(message);
    }
  });
  // A refusal ends the process without an answer; it must not leave a request waiting.
  void ended.then(() => waiting.forEach((resolve) => resolve({ ended: true })));
  const send = (message) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  let next = 1;
  const request = (method, params) =>
    new Promise((resolve) => {
      waiting.set(next, resolve);
      send({ id: next++, method, params });
    });
  const { result } = await request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  });
  send({ method: 'notifications/initialized' });
  return {
    child,
    ended,
    hello: result,
    call: (name, input = {}) => request('tools/call', { name, arguments: input }),
    tools: async () => (await request('tools/list', {})).result.tools,
    close: () => {
      child.stdin.end();
      return ended;
    },
  };
}

const names = (tools) => tools.map((tool) => tool.name);

test('the tools, their order, texts and schemas', async (t) => {
  const everything = [...servicePermissionNames];
  const [reading, writing, limited] = await Promise.all([
    connect(t, everything),
    connect(t, everything, ['--write']),
    connect(t, everything, ['--write', '--write-repositories', 'builds,releases']),
  ]);
  const [read, all, same] = await Promise.all([reading.tools(), writing.tools(), limited.tools()]);
  const lines = {
    'order of the tools': names(all).join(', '),
    instructions: reading.hello.instructions,
    'instructions with --write': writing.hello.instructions,
    'instructions with --write-repositories': limited.hello.instructions,
    capabilities: JSON.stringify(reading.hello.capabilities),
  };
  for (const { name, title, description, inputSchema, outputSchema, annotations, ...rest } of all) {
    const { title: heading = title, ...hints } = annotations;
    assert.deepEqual([rest, heading], [{}, title], name);
    lines[`${name}: title`] = title;
    lines[`${name}: description`] = description;
    lines[`${name}: hints`] = JSON.stringify(hints);
    lines[`${name}: input`] = JSON.stringify(inputSchema);
    lines[`${name}: output`] = JSON.stringify(outputSchema);
  }
  await assertBaseline('mcp-tools', lines, FILE);
  // Without --write the same tools in the same order, but for those that write.
  assert.deepEqual(
    read,
    all.filter((tool) => !(tool.name in writers)),
  );
  assert.deepEqual(same, all);
});

test('which tools each right brings, and which one is lost without it', async (t) => {
  const rights = [...reads, ...writes];
  const others = servicePermissionNames.filter((right) => !rights.includes(right));
  const listed = async (actions) => {
    const mcp = await connect(t, actions, ['--write']);
    const tools = names(await mcp.tools());
    await mcp.close();
    return tools;
  };
  const always = ['arkvory_repositories', 'arkvory_status'];
  const [none, all] = await Promise.all([listed(others), listed(rights)]);
  assert.deepEqual(none, always);
  const actual = Object.fromEntries(
    await inParallel(rights, async (right) => {
      const [alone, without] = [
        await listed([right]),
        await listed(rights.filter((other) => other !== right)),
      ];
      const lost = all.filter((tool) => !without.includes(tool));
      return [right, [alone.filter((tool) => !always.includes(tool)), lost]];
    }),
  );
  const listing = ['arkvory_search', 'arkvory_artifacts', 'arkvory_history'];
  const stages = ['arkvory_promote', 'arkvory_stage_remove'];
  const uploading = ['arkvory_upload', 'arkvory_publish_package'];
  assert.deepEqual(actual, {
    'artifact.list': [listing, listing],
    'artifact.read': [['arkvory_artifact'], ['arkvory_artifact']],
    'annotation.read': [[], ['arkvory_annotate']],
    'package.read': [['arkvory_packages'], ['arkvory_packages']],
    'asset.read': [['arkvory_files'], ['arkvory_files']],
    'content.read': [['arkvory_download'], ['arkvory_download']],
    ...Object.fromEntries(uploads.map((right) => [right, [[], uploading]])),
    'package.publish': [[], ['arkvory_publish_package']],
    'artifact.promote': [stages, stages],
    'annotation.write': [[], ['arkvory_annotate']],
  });
});

test('without --write no tool that writes can be called, whatever the key may do', async (t) => {
  const reading = await connect(t, [...servicePermissionNames]);
  const writing = await connect(t, [...servicePermissionNames], ['--write'], {
    files: { 'a.bin': 'abc' },
  });
  for (const [name, input] of Object.entries(writers)) {
    const refused = await reading.call(name, input);
    assert.match(JSON.stringify(refused), new RegExp(`Tool ${name} not found`));
    // The same call is taken with --write: it reaches the server, which refuses it here.
    const taken = await writing.call(name, input);
    assert.equal(taken.result.structuredContent.error.code, 'http_error', JSON.stringify(taken));
  }
  const { asked, code, stderr } = await reading.close();
  assert.deepEqual([asked, code, stderr], [[asksRights], 0, '']);
  const written = await writing.close();
  assert.ok(written.asked.length > Object.keys(writers).length, written.asked.join());
});

test('settings of the server are checked in one order before it asks for the rights', async (t) => {
  // Everything is wrong at first; every step repairs one more thing.
  const ladder = [
    [2, 'option_not_supported', ['--label', 'x'], []],
    [2, 'write_repositories_without_write', ['--write-repositories', 'a,,b'], []],
    [2, 'invalid_write_repositories', ['--write-repositories', 'a,,b', '--write'], ['--write']],
    [2, 'invalid_max_output_bytes', ['--max-output-bytes', '4095'], ['--max-output-bytes', '4096']],
    [2, 'invalid_root', ['--root', 'missing'], ['--root', '.']],
    [3, 'credential_required', [], [], { ARKVORY_TOKEN: '' }],
    [2, 'invalid_class', ['--class', 'other'], []],
    [4, 'http_error', [], []],
  ];
  const { run } = await arkvoryctl(t);
  const outcomes = await inParallel(ladder, async (_, repaired) => {
    const steps = ladder.map(([, , wrong, right, env], step) =>
      step < repaired ? { args: right } : { args: wrong, env },
    );
    // Two steps use the same option: the wrong value of the first of them is given.
    const args = steps
      .filter((_, step) => step !== 2 || repaired >= 2)
      .flatMap((step) => step.args);
    const { code, stdout, stderr, asked } = await run(['mcp', ...args, '--json'], {
      env: Object.assign({}, ...steps.map((step) => step.env)),
    });
    return [code, JSON.parse(stderr).error.code, stdout, asked];
  });
  assert.deepEqual(
    outcomes,
    ladder.map(([exit, code]) => [exit, code, '', code === 'http_error' ? [asksRights] : []]),
  );
});

test('the server ends with 0 on a signal and names itself to Arkvory', async (t) => {
  // From inside, with the first request of a tool: Windows sends no signal to another process,
  // and a listener of its own on stdin would keep the process running.
  const preload = `
    const { fetch } = globalThis;
    globalThis.fetch = (url, ...rest) => {
      if (String(url).endsWith('/capabilities'))
        setImmediate(() => process.emit('SIGTERM', 'SIGTERM'));
      return fetch(url, ...rest);
    };`;
  const mcp = await connect(t, reads, [], { preload, env: { ARKVORY_CLI_VERSION: '1.2.3' } });
  assert.deepEqual(mcp.hello.serverInfo, { name: 'arkvoryctl', version: '1.2.3' });
  void mcp.call('arkvory_status');
  const { code, stderr, clients } = await mcp.ended;
  assert.deepEqual([code, stderr], [0, '']);
  assert.deepEqual([...clients], ['arkvoryctl-mcp/1.2.3']);
});
