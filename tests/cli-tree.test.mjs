import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir, hostname } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { ArkvoryClient } from '@proanima/arkvory-sdk';
import { parseArguments } from '../apps/cli/dist/arguments.js';
import { treeCommand } from '../apps/cli/dist/tree/tree-command.js';
import { treeFiles, writeTreeArchive } from '../apps/cli/dist/tree/zip-write.js';
import { archiveEntries, dataOffset } from '../apps/cli/dist/tree/zip-read.js';
import { TreeNames, treePath } from '../apps/cli/dist/tree/tree-paths.js';
import { writeTreeFile } from '../apps/cli/dist/tree/local-tree.js';
import { removeTestDirectory } from './helpers.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const signal = () => AbortSignal.timeout(30_000);

async function temporary(t) {
  const directory = await mkdtemp(join(tmpdir(), 'arkvory-tree-'));
  t.after(() => removeTestDirectory(directory));
  return directory;
}

/** A small tree: nested files, an empty file, an executable script, a file of 300 KiB. */
async function sampleTree(root) {
  await mkdir(join(root, 'bin'), { recursive: true });
  await mkdir(join(root, 'data', 'deep'), { recursive: true });
  await writeFile(join(root, 'README.md'), '# sample\n');
  await writeFile(join(root, 'bin', 'run.sh'), '#!/bin/sh\necho run\n');
  await chmod(join(root, 'bin', 'run.sh'), 0o755);
  await writeFile(join(root, 'data', 'empty.txt'), '');
  await writeFile(join(root, 'data', 'deep', 'blob.bin'), Buffer.alloc(300 * 1024, 7));
}

async function pack(t, compress = false) {
  const work = await temporary(t);
  const root = join(work, 'tree');
  await mkdir(root);
  await sampleTree(root);
  const archive = join(work, 'tree.zip');
  await writeTreeArchive(await treeFiles(root, signal()), archive, compress, signal());
  return { work, root, archive, bytes: await readFile(archive) };
}

/** The table of contents the server would build, from the archive itself. */
async function tableOf(archive) {
  const handle = await open(archive, 'r');
  try {
    const bytes = await readFile(archive);
    const entries = await archiveEntries(handle, bytes.length);
    return Promise.all(
      entries.map(async (entry, ordinal) => {
        const offset = await dataOffset(handle, entry);
        const data = bytes.subarray(offset, offset + entry.compressedSize);
        const content =
          entry.method === 8 ? (await import('node:zlib')).inflateRawSync(data) : data;
        return {
          ordinal,
          path: entry.path,
          size: String(entry.size),
          sha256: sha256(content),
          method: entry.method === 8 ? 'deflate' : 'stored',
          dataOffset: String(offset),
          dataLength: String(entry.compressedSize),
        };
      }),
    );
  } finally {
    await handle.close();
  }
}

/**
 * A server with one archive artifact `a1`: metadata, content ranges (`served` may differ from
 * the published bytes) and its table of contents (`table` null: still pending).
 */
async function serve(t, bytes, { table, served = bytes, pages } = {}) {
  const ranges = [];
  const meta = {
    id: 'a1',
    repository: 'releases',
    status: 'available',
    createdAt: '2026-10-18T00:00:00Z',
    expiresAt: '2026-10-19T00:00:00Z',
    descriptor: {
      name: 'tree.zip',
      size: String(bytes.length),
      sha256: sha256(bytes),
      labels: [],
      metadata: {},
    },
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.endsWith('/tree')) {
      if (pages) return res.end(JSON.stringify(pages(url, meta.descriptor.sha256)));
      if (table === null)
        return res.end(
          JSON.stringify({
            status: 'pending',
            reason: null,
            archiveSha256: meta.descriptor.sha256,
            entries: null,
            items: [],
            next: null,
          }),
        );
      const after = Number(url.searchParams.get('after') ?? -1);
      const items = table.filter((item) => item.ordinal > after).slice(0, 2);
      const next =
        items.length && items.at(-1).ordinal < table.length - 1
          ? String(items.at(-1).ordinal)
          : null;
      return res.end(
        JSON.stringify({
          status: 'ready',
          reason: null,
          archiveSha256: meta.descriptor.sha256,
          entries: table.length,
          items,
          next,
        }),
      );
    }
    if (url.pathname.endsWith('/content')) {
      const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range).map(Number);
      ranges.push([start, end]);
      res.writeHead(206, {
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
        ETag: `"sha256:${meta.descriptor.sha256}"`,
      });
      return res.end(served.subarray(start, end + 1));
    }
    return res.end(JSON.stringify(meta));
  });
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => (server.close(resolve), server.closeAllConnections())));
  const client = new ArkvoryClient(`http://127.0.0.1:${server.address().port}`, () => 'token', {
    baseDelayMs: 1,
    maxDelayMs: 5,
    maxAttempts: 2,
  });
  return { connected: { client, server: 'test', repository: 'releases' }, ranges };
}

const run = (connected, ...words) =>
  treeCommand(parseArguments(['tree', ...words]), connected, signal(), () => undefined);

async function listing(root) {
  const result = {};
  const walk = async (directory, prefix) => {
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(join(directory, item.name), path);
      else result[path] = sha256(await readFile(join(directory, item.name)));
    }
  };
  await walk(root, '');
  return result;
}

test('one directory state always packs into the same archive bytes', async (t) => {
  const first = await pack(t);
  const again = join(first.work, 'again.zip');
  await writeTreeArchive(await treeFiles(first.root, signal()), again, false, signal());
  assert.deepEqual(await readFile(again), first.bytes);
  const table = await tableOf(first.archive);
  assert.deepEqual(
    table.map((entry) => entry.path),
    ['README.md', 'bin/run.sh', 'data/deep/blob.bin', 'data/empty.txt'],
  );
  // Stored entries: the data range of an entry is exactly the file.
  const blob = table[2];
  const range = first.bytes.subarray(
    Number(blob.dataOffset),
    Number(blob.dataOffset) + Number(blob.dataLength),
  );
  assert.deepEqual(range, await readFile(join(first.root, 'data/deep/blob.bin')));
  const compressed = await pack(t, true);
  assert.ok(compressed.bytes.length < first.bytes.length);
  assert.equal((await tableOf(compressed.archive))[2].method, 'deflate');
});

test('tree paths stay inside the root and mean the same on Windows', () => {
  for (const path of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a:b', 'a\\b', 'a//b', './a'])
    assert.throws(() => treePath(path), { code: 'path_outside_root' }, path);
  for (const path of ['aux.txt', 'dir/CON', 'x/a:b', 'what?', 'trailing.', 'space ', 'lpt1.log'])
    assert.throws(() => treePath(path), { code: 'unsafe_name' }, path);
  const names = new TreeNames();
  names.add('Docs/readme.md');
  assert.throws(() => names.add('docs/other.md'), { code: 'case_collision' });
  assert.throws(() => names.add('Docs/README.md'), { code: 'case_collision' });
  assert.throws(() => names.add('Docs/readme.md'), { code: 'duplicate_entry' });
  assert.throws(() => names.add('Docs/readme.md/inner'), { code: 'case_collision' });
  // macOS compares names without normalization, Windows and macOS without case: one file there.
  for (const [first, second] of [
    ['café.txt', 'café.txt'],
    ['café/a', 'café/b'],
    ['ſ.txt', 's.txt'],
    ['ıd', 'Id'],
  ]) {
    const set = new TreeNames();
    set.add(first);
    assert.throws(() => set.add(second), { code: 'case_collision' }, `${first} ${second}`);
  }
});

test('pull, verify and repair with the table of contents fetch only what differs', async (t) => {
  const { work, root, archive, bytes } = await pack(t);
  const table = await tableOf(archive);
  const { connected, ranges } = await serve(t, bytes, { table });
  const target = join(work, 'copy');
  // An empty target takes the whole archive.
  const pulled = await run(connected, 'pull', 'a1', target);
  assert.equal(pulled.mode, 'archive');
  assert.deepEqual(await listing(target), await listing(root));
  if (process.platform !== 'win32')
    assert.equal((await stat(join(target, 'bin/run.sh'))).mode & 0o777, 0o755);
  assert.equal((await run(connected, 'verify', 'a1', target)).json.ok, true);
  // One byte changed in place, one file removed, one extra file.
  const blob = join(target, 'data/deep/blob.bin');
  const changed = await readFile(blob);
  changed[1000] ^= 0xff;
  await writeFile(blob, changed);
  await writeFile(join(target, 'README.md'), '# sample\n'.replace('s', 'S'));
  await (await import('node:fs/promises')).unlink(join(target, 'data/empty.txt'));
  await writeFile(join(target, 'notes.txt'), 'local');
  const verified = await run(connected, 'verify', 'a1', target);
  assert.equal(verified.exitCode, 5);
  assert.deepEqual(verified.json.mismatched, ['README.md', 'data/deep/blob.bin']);
  assert.deepEqual(verified.json.missing, ['data/empty.txt']);
  assert.deepEqual(verified.json.extra, ['notes.txt']);
  ranges.length = 0;
  const repaired = await run(connected, 'repair', 'a1', target);
  assert.equal(repaired.mode, 'toc');
  assert.equal(repaired.repaired, 3);
  // Only the two changed entries' data ranges; the empty file needs none.
  const want = [table[0], table[2]].map((e) => [
    Number(e.dataOffset),
    Number(e.dataOffset) + Number(e.dataLength) - 1,
  ]);
  const covered = ranges.reduce((sum, [s, e]) => sum + e - s + 1, 0);
  assert.equal(covered, Number(table[0].dataLength) + Number(table[2].dataLength));
  assert.ok(ranges.every(([s, e]) => want.some(([ws, we]) => s >= ws && e <= we)));
  assert.equal(repaired.fetchedBytes, String(covered));
  assert.equal(await readFile(join(target, 'notes.txt'), 'utf8'), 'local');
  assert.equal((await run(connected, 'verify', 'a1', target)).json.ok, true);
  // pull into a directory with files makes it the tree: the extra file goes.
  const synced = await run(connected, 'pull', 'a1', target);
  assert.deepEqual([synced.mode, synced.removed], ['toc', 1]);
  assert.deepEqual(await listing(target), await listing(root));
});

test('without a table of contents verify and repair use the whole verified archive', async (t) => {
  const { work, root, bytes } = await pack(t, true);
  const { connected, ranges } = await serve(t, bytes, { table: null });
  const target = join(work, 'copy');
  await run(connected, 'pull', 'a1', target);
  await writeFile(join(target, 'bin/run.sh'), 'echo changed\n');
  const verified = await run(connected, 'verify', 'a1', target);
  assert.deepEqual([verified.json.mode, verified.json.mismatched], ['archive', ['bin/run.sh']]);
  const repaired = await run(connected, 'repair', 'a1', target);
  assert.deepEqual([repaired.mode, repaired.repaired], ['archive', 1]);
  assert.deepEqual(await listing(target), await listing(root));
  assert.ok(ranges.length >= 3);
  assert.deepEqual((await readdir(work)).sort(), ['copy', 'tree', 'tree.zip']);
});

test('a substituted byte on the server never reaches the local tree', async (t) => {
  const { work, archive, bytes } = await pack(t);
  const table = await tableOf(archive);
  const target = join(work, 'copy');
  await run((await serve(t, bytes, { table })).connected, 'pull', 'a1', target);
  const before = await listing(target);
  await writeFile(join(target, 'data/deep/blob.bin'), Buffer.alloc(300 * 1024, 9));
  const forged = Buffer.from(bytes);
  forged[Number(table[2].dataOffset) + 5] ^= 1;
  // The server's bytes differ from the table of contents: the writer refuses the file.
  const { connected } = await serve(t, bytes, { table, served: forged });
  await assert.rejects(run(connected, 'repair', 'a1', target), { code: 'checksum_mismatch' });
  assert.deepEqual((await readFile(join(target, 'data/deep/blob.bin')))[0], 9);
  assert.deepEqual(await readdir(join(target, 'data/deep')), ['blob.bin']);
  // Without a table the whole archive fails its SHA-256 and nothing is extracted.
  const whole = await serve(t, bytes, { table: null, served: forged });
  const fresh = join(work, 'fresh');
  await assert.rejects(
    run(whole.connected, 'pull', 'a1', fresh),
    (error) => error.name === 'ArkvoryIntegrityError',
  );
  await assert.rejects(stat(fresh));
  assert.notDeepEqual(before, {});
});

/** A stored ZIP with arbitrary names, as a hostile archive would have. */
function rawZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const { name, data, mode = 0o100644, method = 0, size = data.length, at } = entry;
    const crc = entry.crc ?? crc32(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    // `at` points the entry at another entry's local header: overlapping data.
    central.writeUInt32LE(at ?? offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test('hostile archives and tables of contents never write outside the target', async (t) => {
  const work = await temporary(t);
  const cases = [
    [[{ name: '../escape.txt', data: Buffer.from('x') }], 'path_outside_root'],
    [[{ name: 'ok/../../escape.txt', data: Buffer.from('x') }], 'path_outside_root'],
    [[{ name: '/abs.txt', data: Buffer.from('x') }], 'path_outside_root'],
    [[{ name: 'aux.txt', data: Buffer.from('x') }], 'unsafe_name'],
    [[{ name: 'a.txt:stream', data: Buffer.from('x') }], 'unsafe_name'],
    [[{ name: 'link', data: Buffer.from('/etc/passwd'), mode: 0o120777 }], 'unsupported_entry'],
    [
      [
        { name: 'A.txt', data: Buffer.from('1') },
        { name: 'a.txt', data: Buffer.from('2') },
      ],
      'case_collision',
    ],
    // Entries sharing one data range: a few bytes would expand into many files.
    [
      [
        { name: 'one.txt', data: Buffer.from('shared') },
        { name: 'two.txt', data: Buffer.from('other!'), at: 0 },
      ],
      'invalid_archive',
    ],
    // Declared sizes past the limit of a tree (100 GiB), refused before anything is written.
    [
      Array.from({ length: 26 }, (_, index) => ({
        name: `big-${String(index)}.bin`,
        data: Buffer.from([3, 0]),
        method: 8,
        size: 0xfffffffe,
      })),
      'too_large',
    ],
  ];
  for (const [entries, code] of cases) {
    const bytes = rawZip(entries);
    const { connected } = await serve(t, bytes, { table: null });
    const target = join(work, 'target');
    await assert.rejects(run(connected, 'pull', 'a1', target), { code }, code);
    assert.deepEqual(
      (await readdir(work)).filter((name) => !name.startsWith('.')),
      [],
    );
  }
  // A table of contents from a hostile server is checked by the same rules.
  const { bytes } = await pack(t);
  const table = [
    {
      ordinal: 0,
      path: '../../escape.txt',
      size: '1',
      sha256: sha256(Buffer.from('x')),
      method: 'stored',
      dataOffset: '0',
      dataLength: '1',
    },
  ];
  const { connected } = await serve(t, bytes, { table });
  const target = join(work, 'kept');
  await mkdir(target);
  await writeFile(join(target, 'file.txt'), 'local');
  await assert.rejects(run(connected, 'repair', 'a1', target), { code: 'path_outside_root' });
  await assert.rejects(stat(join(work, 'escape.txt')));
});

test('a table of contents must page through its entries once, in order', async (t) => {
  const { bytes, archive } = await pack(t);
  const table = await tableOf(archive);
  const page = (sha, items, next, entries = table.length) => ({
    status: 'ready',
    reason: null,
    archiveSha256: sha,
    entries,
    items,
    next,
  });
  let asked = 0;
  const lies = [
    // Empty pages that always promise more: the client would ask forever.
    (url, sha) => (++asked > 50 ? page(sha, table, null) : page(sha, [], '0')),
    // The same page again: ordinals must follow each other.
    (url, sha) =>
      url.searchParams.get('after') === '0'
        ? page(sha, table.slice(0, 2), null)
        : page(sha, table.slice(0, 1), '0'),
    // Fewer entries than the table says it has.
    (url, sha) => page(sha, table.slice(0, 2), null),
    (url, sha) => page(sha, table, null, table.length + 1),
  ];
  const work = await temporary(t);
  for (const [index, pages] of lies.entries()) {
    const { connected } = await serve(t, bytes, { pages });
    const target = join(work, `t${String(index)}`);
    await mkdir(target);
    await writeFile(join(target, 'keep.txt'), 'local');
    await assert.rejects(run(connected, 'verify', 'a1', target), { code: 'invalid_response' });
  }
});

test('a folder swapped for a link while a file is written never receives it', async (t) => {
  const work = await temporary(t);
  const root = join(work, 'root');
  const outside = join(work, 'outside');
  await mkdir(join(root, 'sub'), { recursive: true });
  await mkdir(outside);
  const content = Buffer.from('verified content of the tree file');
  let swapped = false;
  async function* swapping() {
    yield content.subarray(0, 8);
    // Another account that may write the target folder replaces `sub` with a link outside and
    // moves our temporary file along, so that the final rename would land outside.
    try {
      await rename(join(root, 'sub'), join(root, 'moved'));
      await symlink(outside, join(root, 'sub'), process.platform === 'win32' ? 'junction' : 'dir');
      for (const name of await readdir(join(root, 'moved')))
        await rename(join(root, 'moved', name), join(outside, name));
      swapped = true;
    } catch (error) {
      // Windows does not rename a folder while a file in it is open.
      assert.equal(process.platform, 'win32', String(error));
    }
    yield content.subarray(8);
  }
  const expected = { size: content.length, sha256: sha256(content), crc32: null, mode: 0o644 };
  const write = writeTreeFile(root, 'sub/file.txt', swapping(), expected, signal());
  if (process.platform !== 'win32') {
    await assert.rejects(write, { code: 'path_outside_root' });
    assert.ok(swapped);
  } else {
    await write;
    assert.deepEqual(await readFile(join(root, 'sub', 'file.txt')), content);
  }
  assert.deepEqual(
    (await readdir(outside)).filter((name) => name === 'file.txt'),
    [],
  );
});

test('verify from the whole archive checks each entry against its CRC-32 too', async (t) => {
  const data = Buffer.from('content whose checksum in the archive is wrong');
  const bytes = rawZip([{ name: 'file.txt', data, crc: (crc32(data) ^ 1) >>> 0 }]);
  const { connected } = await serve(t, bytes, { table: null });
  const target = join(await temporary(t), 'tree');
  await mkdir(target);
  await writeFile(join(target, 'file.txt'), data);
  // The same entry cannot be pulled (checksum_mismatch), so it cannot verify either.
  await assert.rejects(run(connected, 'verify', 'a1', target), { code: 'checksum_mismatch' });
  await assert.rejects(run(connected, 'pull', 'a1', join(target, 'new')), {
    code: 'checksum_mismatch',
  });
});

test('pull preserves case-only changes of names and directories on the target volume', async (t) => {
  const { root, archive, bytes } = await pack(t);
  const { connected, ranges } = await serve(t, bytes, { table: await tableOf(archive) });
  const expected = await listing(root);
  await rename(join(root, 'README.md'), join(root, 'readme.md'));
  await rename(join(root, 'bin'), join(root, 'BIN'));
  await rename(join(root, 'BIN/run.sh'), join(root, 'BIN/RUN.SH'));
  const insensitive = await stat(join(root, 'README.md')).then(
    () => true,
    () => false,
  );
  await run(connected, 'pull', 'a1', root);
  assert.deepEqual(await listing(root), expected);
  if (insensitive) assert.deepEqual(ranges, []);
  assert.equal((await run(connected, 'verify', 'a1', root)).json.ok, true);
});

test('failed archive promotion puts the old tree back even when the new tree vanished', async (t) => {
  const { promoteTree } = await import('../apps/cli/dist/tree/tree-swap.js');
  const work = await temporary(t);
  const root = join(work, 'active');
  await mkdir(root);
  await writeFile(join(root, 'old'), 'recoverable');
  await assert.rejects(promoteTree(join(work, 'vanished'), root), { code: 'ENOENT' });
  assert.equal(await readFile(join(root, 'old'), 'utf8'), 'recoverable');
  assert.deepEqual(await readdir(work), ['active']);
});

test('a pull after process death recovers the swap slot on either side of promotion', async (t) => {
  const { recoverTree } = await import('../apps/cli/dist/tree/tree-swap.js');
  const work = await temporary(t);
  const root = join(work, 'active');
  const slot = join(work, '.active.arkvory-swap');
  for (const promoted of [false, true]) {
    const old = join(slot, 'previous');
    await mkdir(old, { recursive: true });
    await writeFile(join(slot, 'owner.json'), JSON.stringify({ format: 'arkvory-tree-v1', root }));
    await writeFile(join(old, 'file'), 'old');
    if (promoted) await writeFile(join(root, 'file'), 'new');
    await recoverTree(root);
    await recoverTree(root);
    assert.equal(await readFile(join(root, 'file'), 'utf8'), promoted ? 'new' : 'old');
    await assert.rejects(stat(slot), { code: 'ENOENT' });
  }
});
test('tree pull under a live lock refuses, after local process death restores before network I/O', async (t) => {
  const work = await realpath(await temporary(t));
  const root = join(work, 'active'),
    old = join(work, '.active.arkvory-swap', 'previous');
  await mkdir(old, { recursive: true });
  await writeFile(
    join(work, '.active.arkvory-swap', 'owner.json'),
    JSON.stringify({ format: 'arkvory-tree-v1', root }),
  );
  await writeFile(join(old, 'saved'), 'old bytes');
  const lock = join(work, '.active.arkvory-pull.lock');
  const offline = {
    repository: 'r',
    client: {
      artifactTree: async () => {
        throw Error('offline');
      },
    },
  };
  for (const value of [
    { pid: process.pid, host: hostname() },
    { pid: 2147483647, host: 'remote-host' },
    {},
  ]) {
    await writeFile(lock, JSON.stringify(value));
    await assert.rejects(run(offline, 'pull', 'a1', root), { code: 'state_locked' });
    assert.equal(await readFile(join(old, 'saved'), 'utf8'), 'old bytes');
  }
  await writeFile(lock, JSON.stringify({ pid: 2147483647, host: hostname() }));
  await assert.rejects(run(offline, 'pull', 'a1', root), /offline/);
  assert.equal(await readFile(join(root, 'saved'), 'utf8'), 'old bytes');
  await assert.rejects(stat(lock), { code: 'ENOENT' });
});
test('verify, repair and pull refuse a linked root without changing its destination', async (t) => {
  const { root, work, bytes, archive } = await pack(t);
  const { connected } = await serve(t, bytes, { table: await tableOf(archive) });
  const alias = join(work, 'alias');
  await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  await writeFile(join(root, 'README.md'), 'outside');
  for (const operation of ['verify', 'repair', 'pull'])
    await assert.rejects(run(connected, operation, 'a1', alias), { code: 'path_conflict' });
  assert.equal(await readFile(join(root, 'README.md'), 'utf8'), 'outside');
});

test('repair and pull protect legitimate published files that look like temporary files', async (t) => {
  const work = await temporary(t);
  const source = join(work, 'source'),
    dest = join(work, 'dest');
  await mkdir(source);
  await mkdir(dest);
  const name = '.Game.arkvory-11111111-1111-4111-8111-111111111111.tmp';
  const contents = Buffer.from('published');
  const archive = join(work, 'tree.zip');
  const bytes = rawZip([{ name, data: contents }]);
  await writeFile(archive, bytes);
  const { connected } = await serve(t, bytes, { table: await tableOf(archive) });
  for (const operation of ['repair', 'pull']) {
    await writeFile(join(dest, name.toLowerCase()), contents);
    await run(connected, operation, 'a1', dest);
    assert.deepEqual(await readFile(join(dest, name)), contents);
    assert.equal((await run(connected, 'verify', 'a1', dest)).json.ok, true);
  }
});

test('a similarly named directory is never used as a swap journal', async (t) => {
  const { recoverTree } = await import('../apps/cli/dist/tree/tree-swap.js');
  const work = await temporary(t);
  const root = join(work, 'active');
  const slot = join(work, '.active.arkvory-swap');
  const old = join(slot, 'previous');
  await mkdir(old, { recursive: true });
  await writeFile(join(old, 'notes'), 'unrelated');
  for (const owner of [null, { format: 'arkvory-tree-v1', root: join(work, 'other') }]) {
    if (owner) await writeFile(join(slot, 'owner.json'), JSON.stringify(owner));
    await assert.rejects(recoverTree(root), { code: 'path_conflict' });
    assert.equal(await readFile(join(old, 'notes'), 'utf8'), 'unrelated');
    await assert.rejects(stat(root), { code: 'ENOENT' });
  }
});

test('repair can rebuild a missing target including its top-level files', async (t) => {
  const { work, bytes, archive } = await pack(t);
  const { connected } = await serve(t, bytes, { table: await tableOf(archive) });
  const dest = join(work, 'missing');
  await run(connected, 'repair', 'a1', dest);
  assert.equal((await run(connected, 'verify', 'a1', dest)).json.ok, true);
});
