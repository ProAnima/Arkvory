import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXTENSION_API_VERSION,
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
  planBuiltinModules,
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

/** Choices of an operator that existing installations have, besides none at all. */
const CHOICES = {
  'as released': {},
  'without npm': { npm: { enabled: false } },
  'with a second storage volume': {
    'local-storage': {
      enabled: true,
      config: { instances: { 'volume-2': { directory: '/srv/arkvory-2' } } },
    },
  },
};

/**
 * The processes of an installation compare the compatibility fingerprint, and the database keeps
 * the one of the last writer: a new value stops a worker or a gateway of the release before. The
 * list above does not show it, because a fingerprint also depends on the source and the settings
 * of a module and on the way the digest is made.
 */
test('the fingerprint of the built-in plan, which running installations have recorded', async () => {
  const lines = {};
  for (const [name, modules] of Object.entries(CHOICES)) {
    const selections = parseModuleSelections({ format: 1, modules });
    const { plan } = planApiModules('api', '1.0.0', selections);
    lines[`compatibility fingerprint ${name}`] = plan.compatibilityFingerprint;
    // The worker and the backup agent plan without the API process.
    const other = planBuiltinModules('1.0.0', selections).plan;
    assert.equal(other.compatibilityFingerprint, plan.compatibilityFingerprint, name);
  }
  // It names every version, so a new version of the extension API is a new line here.
  lines[`whole fingerprint of release 1.0.0 with extension API ${EXTENSION_API_VERSION}`] =
    planApiModules('api', '1.0.0').plan.fingerprint;
  await assertBaseline('module-plan', lines, 'tests/module-baseline.test.mjs');
});
