// The product as the rules of ownership see it: its files, who owns them and the links between
// owners, read from the working tree together with config/ownership.json.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { inspectAssembly, inspectAssemblyList } from './assembly.mjs';
import { COUPLING, describeCoupling, inspectCoupling } from './coupling.mjs';
import { findLinks } from './links.mjs';
import { moduleGraph } from './module-graph.mjs';
import { OWNERSHIP, readOwnership } from './ownership.mjs';
import { MAP, renderMap } from './repository-map.mjs';
import { createdTables } from './table-use.mjs';

/** Where the product lives. products/ is the place of Drive and Media (ADR 0102). */
const FOLDERS = ['apps', 'packages', 'products'];
const SOURCE = /^(?:apps|packages|products)\/[^/]+\/(?:.+\/)?src\/.+\.ts$/;

/** Files of the product without what Git ignores: installed packages and results of a build. */
function productFiles(root) {
  const output = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...FOLDERS],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
  );
  const files = new Set(output.split('\0').filter(Boolean));
  // A file deleted in the working tree stays in the index until the deletion is staged.
  return [...files].filter((file) => existsSync(resolve(root, file))).sort();
}

/** The public file of every package by the name it is imported with. */
async function publicFiles(root, units) {
  const files = new Map();
  for (const { path } of units) {
    const manifest = JSON.parse(await readFile(resolve(root, path, 'package.json'), 'utf8'));
    files.set(manifest.name, `${path}/src/index.ts`);
  }
  return files;
}

/** What the rules need of a working tree. */
export async function loadProduct(root) {
  const json = async (path) => JSON.parse(await readFile(resolve(root, path), 'utf8'));
  const files = productFiles(root);
  const sources = new Map();
  for (const file of files.filter((path) => SOURCE.test(path)))
    sources.set(file, await readFile(resolve(root, file), 'utf8'));
  const { units } = await json('config/architecture.json');
  return {
    config: await json(OWNERSHIP),
    files,
    sources,
    packages: await publicFiles(root, units),
  };
}

/** Owners and links of a product; `links` is null when its owners cannot be told. */
export function examineProduct({ config, files, sources, packages }) {
  const paths = new Set(files);
  const graph = moduleGraph(sources, paths, packages);
  const tables = createdTables(graph.modules);
  const declared = (file, name) => graph.modules.get(file)?.own.has(name) ?? false;
  const { problems, ownership } = readOwnership(config, { files, tables, declared });
  const product = { config, ownership, problems, refusals: [], links: null };
  if (!ownership) return product;
  const { assembly } = config;
  const lists = inspectAssembly({ assembly, files: paths, sources, graph, ownership });
  const { accepted } = lists;
  const entries = new Set(packages.values());
  const found = findLinks({ graph, ownership, tables, entries, accepted });
  return {
    ...product,
    problems: [
      ...problems,
      ...inspectAssemblyList(assembly, paths),
      ...lists.problems.map(describeCoupling),
      ...found.problems,
    ],
    refusals: lists.problems,
    links: found.links,
    published: found.published,
    assembled: found.assembled,
  };
}

const readText = async (root, path) => {
  try {
    return (await readFile(resolve(root, path), 'utf8')).replaceAll('\r\n', '\n');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

/** The check of the `policy` gate: an owner for everything, no new links, a map that is true. */
export async function checkOwnership(root) {
  const product = examineProduct(await loadProduct(root));
  const { config, ownership, problems, links, published, assembled } = product;
  // Links are judged by owners, so while an owner is in doubt they would only be noise.
  if (problems.length) return { problems, coupling: product.refusals, report: null };
  const ceiling = JSON.parse(await readFile(resolve(root, COUPLING), 'utf8'));
  const coupling = inspectCoupling(ceiling, links, ownership);
  const stale =
    !coupling.length && (await readText(root, MAP)) !== renderMap(config, ceiling)
      ? [`${MAP}: out of date; run npm run map`]
      : [];
  return {
    problems: [...coupling.map(describeCoupling), ...stale],
    coupling,
    report: { ceiling: ceiling.ceiling, published, assembled },
  };
}
