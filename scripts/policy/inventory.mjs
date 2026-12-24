import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, dirname, matchesGlob } from 'node:path';
import ts from 'typescript';
import { inspectBoundaries, workspaceFolders } from './boundaries.mjs';
import { inspectCompilerOptions } from './compiler.mjs';

export async function filesUnder(root, folder) {
  const result = [];
  for (const entry of await readdir(resolve(root, folder), { withFileTypes: true })) {
    const path = folder + '/' + entry.name;
    if (entry.isSymbolicLink()) throw new Error(`Source inventory cannot follow symlinks: ${path}`);
    if (entry.isDirectory()) result.push(...(await filesUnder(root, path)));
    else if (entry.isFile()) result.push(path);
  }
  return result.sort();
}
export function planGates(registry, selected) {
  const result = [],
    done = new Set(),
    active = new Set();
  function visit(name) {
    if (done.has(name)) return;
    if (active.has(name)) throw new Error(`Gate dependency cycle: ${name}`);
    if (registry.profiles[name]) {
      active.add(name);
      registry.profiles[name].forEach(visit);
      active.delete(name);
      return;
    }
    const task = registry.tasks[name];
    if (!task) throw new Error(`Unknown gate: ${name}`);
    if (
      !Number.isInteger(task.timeoutSeconds) ||
      task.timeoutSeconds < 1 ||
      task.timeoutSeconds > 1800
    )
      throw new Error(`Invalid gate timeout: ${name}`);
    // Suites sharing a standalone database must retain exclusive execution.
    if (
      task.concurrency !== undefined &&
      (task.kind !== 'node-test' ||
        !Number.isInteger(task.concurrency) ||
        task.concurrency < 1 ||
        task.concurrency > 4 ||
        (task.database && task.concurrency !== 1))
    )
      throw new Error(`Invalid gate concurrency: ${name}`);
    active.add(name);
    task.needs.forEach(visit);
    active.delete(name);
    done.add(name);
    result.push(name);
  }
  selected.forEach(visit);
  return result;
}
export function gateEntries(task, files) {
  if (task.pattern) return files.filter((file) => matchesGlob(file, task.pattern));
  return task.entries ?? [];
}
export function testInventory(registry, analyses) {
  const problems = [],
    roots = new Set(),
    tasks = Object.values(registry.tasks),
    files = [...analyses.keys()];
  for (const task of tasks) {
    if (!task.pattern && !task.entries) continue;
    const entries = gateEntries(task, files);
    if (!entries.length) problems.push(`Empty test gate: ${task.pattern ?? task.entries}`);
    entries.forEach((f) => roots.add(f));
  }
  const reached = new Set();
  function visit(file) {
    if (reached.has(file)) return;
    reached.add(file);
    const analysis = analyses.get(file);
    if (!analysis) {
      problems.push(`Missing registered test/helper: ${file}`);
      return;
    }
    for (const spec of analysis.imports)
      if (spec.startsWith('.')) {
        const imported = relative('.', resolve(dirname(file), spec)).replaceAll('\\', '/');
        if (imported.startsWith('tests/') && imported.endsWith('.mjs')) visit(imported);
      }
  }
  roots.forEach(visit);
  // A helper outside the import graph counts only if gate-reached code names it; otherwise the
  // registry entry alone would hide a file that no gate ever starts.
  const started = [...reached];
  for (const path of registry.spawnedHelpers) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (!started.some((file) => analyses.get(file)?.text?.includes(name)))
      problems.push(`Spawned helper is not started by any gate: ${path}`);
    visit(path);
  }
  for (const file of files)
    if (file.startsWith('tests/') && file.endsWith('.mjs') && !reached.has(file))
      problems.push(`Test outside every gate/import graph: ${file}`);
  return problems;
}
// Gates and the import graph only see .mjs entries. A test written with another executable
// extension would never run while every gate stays green, so only data may use other types.
export function inspectTestFileTypes(files) {
  return files
    .filter(
      (file) =>
        file.startsWith('tests/') &&
        !file.startsWith('tests/fixtures/') &&
        !file.endsWith('.mjs') &&
        !file.endsWith('.md'),
    )
    .map((file) => `Test file type outside every gate: ${file}`);
}
/** Workspaces without globals of Node.js or a browser; packages/app-api comes with ADR 0106, V2.2. */
const PURE =
  /^(?:packages\/(?:domain|application|contracts|extension-api|app-api)|products\/[^/]+\/contracts)$/;

export async function inspectWorkspaces(root, architecture) {
  const problems = inspectBoundaries(architecture),
    registered = new Set(architecture.units.map((u) => u.path)),
    names = new Map();
  for (const folder of await workspaceFolders(root))
    if (!registered.has(folder)) problems.push(`Unregistered workspace: ${folder}`);
  const preceding = new Set();
  for (const unit of architecture.units) {
    if (preceding.has(unit.path) || unit.allowed.some((a) => !preceding.has(a)))
      problems.push(`Invalid build order/dependencies: ${unit.path}`);
    preceding.add(unit.path);
    const manifest = JSON.parse(await readFile(resolve(root, unit.path, 'package.json'), 'utf8'));
    names.set(manifest.name, unit.path);
    if (
      Object.keys(manifest.exports ?? {}).some((k) => k.startsWith('.')) ||
      manifest.exports?.['arkvory-source'] !== './src/index.ts' ||
      manifest.exports?.import !== './dist/index.js'
    )
      problems.push(`${unit.path}: only the public index may be exported`);
    for (const config of ['tsconfig.json', 'tsconfig.build.json']) {
      const parsed = ts.getParsedCommandLineOfConfigFile(
        resolve(root, unit.path, config),
        {},
        {
          ...ts.sys,
          onUnRecoverableConfigFileDiagnostic: () =>
            problems.push(`${unit.path}: invalid tsconfig`),
        },
      );
      problems.push(
        ...inspectCompilerOptions(parsed?.options, unit.path + '/' + config, PURE.test(unit.path)),
      );
      if (parsed?.errors.length) problems.push(`${unit.path}: tsconfig errors`);
    }
  }
  for (const unit of architecture.units) {
    const manifest = JSON.parse(await readFile(resolve(root, unit.path, 'package.json'), 'utf8'));
    for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }))
      if (names.has(name) && !unit.allowed.includes(names.get(name)))
        problems.push(`${unit.path}: manifest declares forbidden dependency ${name}`);
  }
  return problems;
}
