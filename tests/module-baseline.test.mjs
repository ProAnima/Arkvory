import test from 'node:test';
import {
  HOST_SERVICES,
  MODULE_KINDS,
  MODULE_ROLES,
  MODULE_SOURCES,
  hostServiceAvailable,
} from '../packages/extension-api/dist/index.js';
import {
  ModulePlanError,
  PROVIDED_HOST_SERVICES,
  builtinModules,
  parseModuleSelections,
} from '../packages/infrastructure/dist/index.js';
import { planApiModules } from '../apps/api/dist/modules.js';
import { assertBaseline } from './baseline.mjs';

const list = (values) => (values.length === 0 ? 'none' : values.join(', '));

/** What the plan of a server says when the operator disables one built-in module. */
function withoutModule(id) {
  const selections = parseModuleSelections({ format: 1, modules: { [id]: { enabled: false } } });
  try {
    const { modules } = planApiModules('api', '1.0.0', selections).plan;
    const off = modules.filter((module) => !module.enabled).map((module) => module.manifest.id);
    return `the server starts without ${list(off)}`;
  } catch (error) {
    if (!(error instanceof ModulePlanError)) throw error;
    return `the server does not start: ${error.problems.map((problem) => problem.code).join(', ')}`;
  }
}

function moduleLine({ manifest }) {
  return [
    manifest.kind,
    `processes ${list(manifest.roles)}`,
    `routes ${list(manifest.routePrefixes)}`,
    `tables ${manifest.tablePrefix ?? 'of the core'}`,
    `needs ${list([...manifest.requires, ...manifest.optional, ...manifest.uses])}`,
    `disabled: ${withoutModule(manifest.id)}`,
  ].join('; ');
}

/** Processes a service of the core reaches, by where the module comes from. */
function serviceLine(name) {
  const provided = PROVIDED_HOST_SERVICES.includes(name) ? 'provided' : 'not provided yet';
  const reach = MODULE_SOURCES.map((source) => {
    const roles = MODULE_ROLES.filter((role) => hostServiceAvailable(name, role, source));
    return `${source} ${list(roles)}`;
  });
  return [provided, ...reach].join('; ');
}

test('modules and extension points of the free core, and what is left without a module', async () => {
  const modules = builtinModules('1.0.0');
  const lines = {};
  for (const module of modules) lines[`module ${module.manifest.id}`] = moduleLine(module);
  for (const kind of MODULE_KINDS) {
    const found = modules.filter((module) => module.manifest.kind === kind);
    lines[`extension point ${kind}`] =
      `built-in modules: ${list(found.map((module) => module.manifest.id))}`;
  }
  for (const name of HOST_SERVICES) lines[`host service ${name}`] = serviceLine(name);
  await assertBaseline('modules', lines, 'tests/module-baseline.test.mjs');
});
