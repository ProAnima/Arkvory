#!/usr/bin/env node
// Writes docs/adr/DECISIONS.md, the list of decisions in force, from the headers of the ADRs.
//
//   npm run adr
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FOLDER, LIST, readDecisions } from './policy/decisions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { problems, current, list } = await readDecisions(root);
if (list === null) {
  process.stderr.write(problems.join('\n') + '\n');
  process.exitCode = 1;
} else if (list === current) {
  process.stdout.write(`${FOLDER}/${LIST} is up to date\n`);
} else {
  await writeFile(join(root, FOLDER, LIST), list);
  process.stdout.write(`${FOLDER}/${LIST} written\n`);
}
