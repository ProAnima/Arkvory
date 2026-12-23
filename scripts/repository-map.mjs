#!/usr/bin/env node
// Lowers the ceiling on links between owners to what the code has now and writes
// docs/REPOSITORY_MAP.md. A new link is refused here as in the gate: the command only lowers.
//
//   npm run map
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { COUPLING, describeCoupling, lowerCeiling } from './policy/coupling.mjs';
import { examineProduct, loadProduct } from './policy/product.mjs';
import { MAP, renderMap } from './policy/repository-map.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

async function update(path, text) {
  const file = resolve(root, path);
  const current = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (current?.replaceAll('\r\n', '\n') !== text) await writeFile(file, text);
  process.stdout.write(`${path} ${current === text ? 'is up to date' : 'written'}\n`);
}

const { config, ownership, problems, links } = examineProduct(await loadProduct(root));
const ceiling = JSON.parse(await readFile(resolve(root, COUPLING), 'utf8'));
const next = problems.length ? null : lowerCeiling(ceiling, links, ownership);
const refusals = next ? next.problems.map(describeCoupling) : problems;
if (refusals.length) {
  process.stderr.write(refusals.join('\n\n') + '\n');
  process.exitCode = 1;
} else {
  const options = await resolveConfig(resolve(root, COUPLING));
  const text = JSON.stringify(next.config);
  await update(COUPLING, await format(text, { ...options, parser: 'json' }));
  await update(MAP, renderMap(config, next.config));
}
