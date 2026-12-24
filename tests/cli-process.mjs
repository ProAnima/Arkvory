import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeTestDirectory } from './helpers.mjs';

const program = fileURLToPath(new URL('../apps/cli/dist/main.js', import.meta.url));

/** `work` for every item, eight at a time: each starts a process. Results keep the order. */
export async function inParallel(items, work) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return results;
}

async function writeFiles(directory, files) {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(directory, name)), { recursive: true });
    await writeFile(join(directory, name), content);
  }
}

/**
 * The real arkvoryctl as a process of its own, and a server for it. `answer` gets a request as
 * one line, such as `GET repositories?after=x` or `POST … {"body":1}`, and returns
 * `{ status, json, bytes, headers }`; undefined is a 404 without an envelope, null no answer.
 *
 * `start` runs one command line in an empty directory with an empty home. The server address of
 * every run has a path of its own, so `asked` holds the requests of that run only.
 */
export async function arkvoryctl(t, answer = () => undefined) {
  const root = await mkdtemp(join(tmpdir(), 'arkvory-cli-process-'));
  const runs = [];
  const server = createServer((request, response) => {
    const [, number, path] = /^\/(\d+)\/(?:api\/v1\/)?(.*)$/.exec(request.url);
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString();
      const line = [request.method, path, ...(body ? [body] : [])].join(' ');
      runs[number].asked.push(line);
      runs[number].clients.add(request.headers['arkvory-client']);
      const given = answer(line);
      if (given === null) return;
      const { status = 200, json = {}, bytes, headers } = given ?? { status: 404 };
      response.writeHead(status, { 'content-type': 'application/json', ...headers });
      response.end(bytes ?? JSON.stringify(json));
    });
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  t.after(async () => {
    // A process that still runs, such as an MCP server, holds its working directory on Windows.
    for (const { child } of runs) child?.kill();
    await Promise.all(runs.map(({ closed }) => closed));
    server.closeAllConnections();
    await new Promise((closed) => server.close(closed));
    await removeTestDirectory(root);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;

  const start = async (args, { env = {}, files = {}, home = {}, preload } = {}) => {
    const run = { asked: [], clients: new Set() };
    const number = runs.push(run) - 1;
    const directory = join(root, String(number), 'work');
    const homeDirectory = join(root, String(number), 'home');
    await mkdir(directory, { recursive: true });
    await mkdir(homeDirectory);
    await writeFiles(directory, files);
    await writeFiles(homeDirectory, home);
    const before = preload ? [`--import=data:text/javascript,${encodeURIComponent(preload)}`] : [];
    const child = spawn(process.execPath, [...before, program, ...args], {
      cwd: directory,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: homeDirectory,
        USERPROFILE: homeDirectory,
        ARKVORY_CLI_HOME: homeDirectory,
        ARKVORY_BASE_URL: `${origin}/${number}`,
        ARKVORY_TOKEN: 'probe-token',
        ...env,
      },
    });
    run.child = child;
    run.closed = new Promise((resolve) => child.once('close', resolve));
    const output = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr'])
      child[name].setEncoding('utf8').on('data', (chunk) => (output[name] += chunk));
    const ended = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`arkvoryctl ${args.join(' ')} did not end within 30 s`));
      }, 30_000);
      child.once('close', (code) => {
        clearTimeout(timer);
        resolve({ code, ...output, asked: run.asked, clients: run.clients, directory });
      });
    });
    return { child, ended, output, directory };
  };
  /** One command line to its end: exit code, both streams and the requests. */
  const run = async (args, options) => {
    const { child, ended } = await start(args, options);
    child.stdin.end();
    return ended;
  };
  return { start, run };
}
