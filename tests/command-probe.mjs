import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const applications = fileURLToPath(new URL('../apps/', import.meta.url));
const NAME = '[a-z][a-z0-9-]{1,40}';
const literal = new RegExp(`(['"\`])(?:--)?(${NAME})\\1|\\b(${NAME}):`, 'g');

/**
 * Every word the built application could compare an argument with: its string literals and
 * property names. The parsers are asked about each of them, so a new command or option shows up
 * without being listed anywhere, and the product exports nothing for it.
 */
export async function candidateWords(application) {
  const words = new Set();
  const root = join(applications, application, 'dist');
  for (const file of await readdir(root, { recursive: true }))
    if (file.endsWith('.js'))
      for (const match of (await readFile(join(root, file), 'utf8')).matchAll(literal))
        words.add(match[2] ?? match[3]);
  return [...words].sort();
}

let imports = 0;
/** Runs an application's `main.js` in this process as `node main.js <args>`; returns its lines. */
export async function runMain(application, args) {
  const lines = [];
  const kept = [process.argv, console.log, console.error, process.stderr.write];
  const write = (line) => {
    lines.push(String(line));
    return true;
  };
  process.argv = [process.argv[0], join(applications, application, 'dist/main.js'), ...args];
  console.log = write;
  console.error = write;
  process.stderr.write = write;
  try {
    const url = new URL(`../apps/${application}/dist/main.js`, import.meta.url);
    await import(`${url.href}?run=${String(imports++)}`);
    // An entry may start its work without waiting for it: every run here ends with a line.
    for (let turn = 0; lines.length === 0 && turn < 1000; turn++)
      await new Promise((resolve) => setImmediate(resolve));
  } finally {
    [process.argv, console.log, console.error, process.stderr.write] = kept;
    process.exitCode = undefined;
  }
  if (lines.length === 0) throw new Error(`${application} ${args.join(' ')} printed nothing`);
  return lines;
}

/** The message a pure parser refuses the arguments with; null when it accepts them. */
export function refusal(parse) {
  try {
    parse();
    return null;
  } catch (error) {
    return error.message;
  }
}
