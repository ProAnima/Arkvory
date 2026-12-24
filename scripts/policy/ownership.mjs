// Who owns what (ADR 0102, V1): every file of the product, the names that live in a file of
// another owner, and the tables. The data is config/ownership.json, the meaning of the owners is
// in docs/ENGINEERING_GATES.md.
import { posix } from 'node:path';
import { matchesGlob } from 'node:path/posix';

export const OWNERSHIP = 'config/ownership.json';

/** Files that say what a link in them means: assembly of the server, migrations already released. */
const FILE_LISTS = ['wiring', 'releasedMigrations'];

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTexts = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const repeated = (values) => [
  ...new Set(values.filter((value, index) => values.indexOf(value) !== index)),
];

function shapeProblems(config) {
  const problems = [];
  const expect = (correct, message) => {
    if (!correct) problems.push(`${OWNERSHIP}: ${message}`);
  };
  const { owners, folders, exceptions, names, tables, sharedTables } = config;
  if (!isRecord(owners) || !isRecord(folders) || !isRecord(tables))
    return [`${OWNERSHIP}: owners, folders and tables must be objects`];
  const known = (owner) => Object.hasOwn(owners, owner);
  const groups = (value) =>
    isRecord(value) &&
    Object.entries(value).every(([owner, list]) => known(owner) && isTexts(list));
  for (const [name, owner] of Object.entries(owners))
    expect(
      isText(owner?.what) && Array.isArray(owner.uses) && owner.uses.every(known),
      `owner ${name} must say what it is and which owners it uses`,
    );
  for (const [folder, rule] of Object.entries(folders))
    expect(
      typeof rule === 'string' ? known(rule) : groups(rule),
      `${folder} must name a known owner, or known owners with their file name patterns`,
    );
  expect(groups(tables), 'tables must list table patterns under known owners');
  const list = (value, field, valid, message) =>
    expect(Array.isArray(value) && value.every(valid), `${field} must list ${message}`);
  list(
    exceptions,
    'exceptions',
    (e) => isText(e?.path) && known(e.owner) && isText(e.reason),
    'files with path, owner and reason',
  );
  list(
    names,
    'names',
    (n) => isText(n?.file) && known(n.owner) && isTexts(n.names) && isText(n.reason),
    'names with file, owner, names and reason',
  );
  list(
    sharedTables,
    'sharedTables',
    (t) => isText(t?.table) && isTexts(t.owners) && t.owners.every(known) && isText(t.reason),
    'tables with table, owners and reason',
  );
  for (const field of FILE_LISTS) list(config[field], field, isText, 'files');
  expect(
    isRecord(config.assembly) && Object.values(config.assembly).every(isText),
    'assembly must name, for a folder of apps/, the file that starts its applications',
  );
  return problems;
}

/** The rule of the nearest folder that has one. */
function folderRule(folders, file) {
  for (let folder = posix.dirname(file); folder !== '.'; folder = posix.dirname(folder))
    if (Object.hasOwn(folders, folder)) return { folder, rule: folders[folder] };
  return null;
}

/** Every owner the rules give to a file, and the patterns that did it. */
function claims(config, file) {
  const found = folderRule(config.folders, file);
  if (!found) return { folder: null, owners: [], patterns: [] };
  const { folder, rule } = found;
  if (typeof rule === 'string') return { folder, owners: [rule], patterns: [] };
  const name = posix.basename(file);
  const matched = Object.entries(rule).flatMap(([owner, patterns]) =>
    patterns.flatMap((pattern) => (matchesGlob(name, pattern) ? [{ owner, pattern }] : [])),
  );
  return {
    folder,
    owners: [...new Set(matched.map(({ owner }) => owner))],
    patterns: matched.map(({ owner, pattern }) => `${folder}|${owner}|${pattern}`),
  };
}

function fileOwners(config, files) {
  const problems = [];
  const owners = new Map();
  const used = new Set();
  const exceptions = new Map(config.exceptions.map((entry) => [entry.path, entry]));
  for (const file of files) {
    const { folder, owners: found, patterns } = claims(config, file);
    if (folder) used.add(folder);
    for (const pattern of patterns) used.add(pattern);
    const exception = exceptions.get(file);
    if (exception) {
      if (found.length === 1 && found[0] === exception.owner)
        problems.push(
          `${OWNERSHIP}: ${file} belongs to ${exception.owner} without the exception; remove it`,
        );
      owners.set(file, exception.owner);
      continue;
    }
    if (found.length === 1) owners.set(file, found[0]);
    else if (found.length)
      problems.push(
        `${file}: has several owners: ${found.join(' and ')}. Make the patterns of ${folder} in ${OWNERSHIP} exact, or name the file in exceptions with a reason.`,
      );
    else
      problems.push(
        `${file}: has no owner. Add its name to the owner it works for in ${OWNERSHIP}, folders, ${folder ?? posix.dirname(file)}. It belongs to registry when a server without Registry has no use for it.`,
      );
  }
  const present = new Set(files);
  for (const path of exceptions.keys())
    if (!present.has(path)) problems.push(`${OWNERSHIP}: exceptions names a missing file: ${path}`);
  for (const path of repeated(config.exceptions.map((entry) => entry.path)))
    problems.push(`${OWNERSHIP}: exceptions repeats ${path}`);
  for (const [folder, rule] of Object.entries(config.folders)) {
    if (!used.has(folder)) problems.push(`${OWNERSHIP}: ${folder} decides for no file; remove it`);
    else if (typeof rule !== 'string')
      for (const [owner, patterns] of Object.entries(rule))
        for (const pattern of patterns)
          if (!used.has(`${folder}|${owner}|${pattern}`))
            problems.push(`${OWNERSHIP}: ${folder}, ${owner}: ${pattern} matches no file`);
  }
  return { owners, problems };
}

/** `tables` are the tables the migrations create. */
function tableOwners(config, tables) {
  const problems = [];
  const owners = new Map();
  const used = new Set();
  const shared = new Map(config.sharedTables.map((entry) => [entry.table, entry.owners]));
  for (const table of tables) {
    const matched = Object.entries(config.tables).flatMap(([owner, patterns]) =>
      patterns.flatMap((pattern) => (matchesGlob(table, pattern) ? [{ owner, pattern }] : [])),
    );
    for (const { pattern } of matched) used.add(pattern);
    const found = [...new Set(matched.map(({ owner }) => owner))];
    if (shared.has(table) && !found.length) owners.set(table, shared.get(table));
    else if (!shared.has(table) && found.length === 1) owners.set(table, found);
    else
      problems.push(
        `Table ${table} has ${found.length ? `several owners: ${found.join(' and ')}${shared.has(table) ? ' and sharedTables' : ''}` : 'no owner'}. Put it under one owner in ${OWNERSHIP}, tables.`,
      );
  }
  const stale = [
    ...Object.values(config.tables)
      .flat()
      .filter((pattern) => !used.has(pattern)),
    ...[...shared.keys()].filter((table) => !tables.has(table)),
  ];
  for (const pattern of stale) problems.push(`${OWNERSHIP}: no table matches ${pattern}`);
  return { owners, problems };
}

/** `declared(file, name)` answers whether a file itself declares a name. */
function nameOwners(config, owners, declared) {
  const problems = [];
  const names = new Map();
  for (const entry of config.names)
    for (const name of entry.names) {
      const key = `${entry.file}#${name}`;
      if (!declared(entry.file, name)) problems.push(`${OWNERSHIP}: names: ${key} does not exist`);
      else if (owners.get(entry.file) === entry.owner)
        problems.push(`${OWNERSHIP}: names: ${key} already belongs to ${entry.owner}; remove it`);
      else if (names.has(key)) problems.push(`${OWNERSHIP}: names repeats ${key}`);
      names.set(key, entry.owner);
    }
  return { names, problems };
}

/**
 * The owners by `config`, or problems and no owners when the file itself is not valid. `files` are
 * all files of the product, `tables` a set of table names.
 */
export function readOwnership(config, { files, tables, declared }) {
  const shape = shapeProblems(config);
  if (shape.length) return { problems: shape, ownership: null };
  const byFile = fileOwners(config, files);
  const byTable = tableOwners(config, tables);
  const byName = nameOwners(config, byFile.owners, declared);
  const lost = FILE_LISTS.flatMap((field) =>
    config[field].flatMap((file) =>
      byFile.owners.has(file) ? [] : [`${OWNERSHIP}: ${field} names a missing file: ${file}`],
    ),
  );
  const ownership = {
    files: byFile.owners,
    tables: byTable.owners,
    owner: (file) => byFile.owners.get(file),
    nameOwner: (file, name) => byName.names.get(`${file}#${name}`) ?? byFile.owners.get(file),
    /** Whether `field` of the lists of files names the file. */
    isListed: (field, file) => config[field].includes(file),
    /**
     * Whether code of `from` may refer to code or data of `to`. A file without an owner is a
     * problem of its own, so what refers to it is not one more.
     */
    allows: (from, to) => to === undefined || from === to || config.owners[from].uses.includes(to),
  };
  return {
    problems: [...byFile.problems, ...byTable.problems, ...byName.problems, ...lost],
    ownership,
  };
}
