// Links between owners: places where a file refers to code or data of an owner it may not use.
// Today these are the references of Core to Registry (ADR 0102).
import { WHOLE } from './module-graph.mjs';
import { usedTables } from './table-use.mjs';

/**
 * What a link is made of: a shared name that lives in a file of another owner; assembly of routes,
 * services, commands and pages; everything else in code; a table in SQL; a table in a released
 * migration, which never changes. The order is the order of reports.
 */
export const KINDS = ['types', 'wiring', 'logic', 'tables', 'migrations'];

const place = (file, line) => `${file}:${line}`;

/**
 * Where a used name leads: the declaration, and the file named in the import when that one alone
 * is foreign: `ArkvoryError` taken from `artifact.ts`, which passes it on from `errors.ts`.
 */
function followUse(file, use, { graph, ownership, entries }) {
  const target = graph.resolve(file, use.from);
  if (target === null) return {};
  if (target === undefined)
    return { problem: `${place(file, use.line)}: ${use.from} names no file of the product` };
  if (use.name === WHOLE && entries.has(target))
    return {
      problem: `${place(file, use.line)}: ${use.from} is taken as a whole, so what is used of it cannot be counted. Import the names.`,
    };
  const found = graph.define(target, use.name);
  if (!found)
    return { problem: `${place(file, use.line)}: ${use.from} does not export ${use.name}` };
  const owner = ownership.owner(file);
  const foreign = (path) => !ownership.allows(owner, ownership.owner(path));
  const nameIsForeign = !ownership.allows(owner, ownership.nameOwner(found.file, found.name));
  if (nameIsForeign || foreign(found.file))
    return { target: `${found.file}#${found.name}`, own: !nameIsForeign };
  if (use.from.startsWith('.') && foreign(target))
    return { target: `${target}#${use.name}`, own: true, declared: found.file };
  return {};
}

/**
 * Every link once per file and target, with the first line it stands on. `entries` are the public
 * files of packages, `tables` the tables of the product. A public file lists what its package
 * offers, for every owner alike: its exports are counted apart in `published` and are no links.
 * They hide nothing, because an import through it is followed to the declaration.
 *
 * `accepted` are the assembly files that passed assembly.mjs: the applications they list are
 * counted apart in `assembled`. A shared name such a file takes from an application stays a link.
 */
export function findLinks(project) {
  const { graph, ownership, tables, entries, accepted } = project;
  const links = new Map();
  const published = new Set();
  const assembled = new Set();
  const problems = [];
  const add = (link) => {
    const key = `${link.file} ${link.target}`;
    if (!links.has(key)) links.set(key, link);
  };
  for (const [file, module] of graph.modules) {
    const owner = ownership.owner(file);
    // A file without an owner is a problem of its own; its links would only repeat it.
    if (!owner) continue;
    for (const use of module.uses) {
      const { problem, target, own, declared } = followUse(file, use, project);
      if (problem) problems.push(problem);
      if (!target) continue;
      const code = ownership.isListed('wiring', file) ? 'wiring' : 'logic';
      if (use.passed && entries.has(file)) published.add(`${file} ${target}`);
      else if (!own && accepted.has(file)) assembled.add(`${file} ${target}`);
      else add({ file, line: use.line, target, kind: own ? 'types' : code, declared });
    }
    const { used, problems: computed } = usedTables(file, module, tables);
    problems.push(...computed);
    const kind = ownership.isListed('releasedMigrations', file) ? 'migrations' : 'tables';
    for (const [table, line] of used)
      if (!ownership.tables.get(table)?.some((other) => ownership.allows(owner, other)))
        add({ file, line, target: table, kind });
  }
  return {
    links: [...links.values()],
    published: published.size,
    assembled: [...assembled],
    problems,
  };
}
