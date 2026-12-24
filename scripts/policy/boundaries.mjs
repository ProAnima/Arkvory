// Where the workspaces of the repository lie and what a product may use (ADR 0106, section 1 of
// docs/APPLICATION_CONTRACT.md). A product is an application: products/<id>/<part>. Its parts are
// data, `products` of config/architecture.json; .dependency-cruiser.cjs applies the same borders
// to every import, this file to what a workspace declares.
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const NAME = '[a-z][a-z0-9-]*';
const PRODUCT_UNIT = new RegExp(`^products/(${NAME})/(${NAME})$`);
const FLAT_UNIT = new RegExp(`^(apps|packages)/${NAME}$`);

/** The path of a workspace: apps/<name>, packages/<name> or products/<id>/<part>. */
export const isWorkspace = (path) => FLAT_UNIT.test(path) || PRODUCT_UNIT.test(path);

/** Whether a file is source code of a workspace. */
export const isWorkspaceSource = (file) =>
  /^(?:(?:apps|packages)\/[^/]+|products\/[^/]+\/[^/]+)\/src\//.test(file);

async function folders(root, path) {
  const entries = await readdir(resolve(root, path), { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => `${path}/${entry.name}`);
}

/** Every folder that has to be a workspace. products/ is absent until the first application. */
export async function workspaceFolders(root) {
  const products = await folders(root, 'products').catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const lists = [folders(root, 'apps'), folders(root, 'packages')];
  for (const product of products) lists.push(folders(root, product));
  return (await Promise.all(lists)).flat().sort();
}

/** The parts of a product: each names its own earlier parts and packages, nothing else. */
function partProblems(parts) {
  const known = new Set();
  return Object.entries(parts).flatMap(([part, allowed]) => {
    const wrong = allowed.filter(
      (path) => !known.has(path) && !(path.startsWith('packages/') && isWorkspace(path)),
    );
    known.add(part);
    return wrong.map(
      (path) => `products.${part}: ${path} is neither an earlier part of a product nor a package`,
    );
  });
}

function productProblems(unit, parts) {
  const [, id, part] = PRODUCT_UNIT.exec(unit.path);
  if (!Object.hasOwn(parts, part))
    return [
      `${unit.path}: a product has no part ${part}, only ${Object.keys(parts).join(', ')} (ADR 0106)`,
    ];
  const may = parts[part].map((path) => (path.includes('/') ? path : `products/${id}/${path}`));
  return unit.allowed
    .filter((path) => !may.includes(path))
    .map((path) => {
      const neighbour = PRODUCT_UNIT.exec(path);
      const why =
        neighbour && neighbour[1] !== id
          ? 'products do not know each other'
          : `this part may use only ${may.join(', ')}`;
      return `${unit.path}: may not use ${path}: ${why} (ADR 0106)`;
    });
}

/** Borders between the three folders that no list of allowed units may open. */
export function inspectBoundaries({ units, products: parts }) {
  return [
    ...partProblems(parts),
    ...units.flatMap((unit) => {
      if (!isWorkspace(unit.path)) return [`Invalid workspace path: ${unit.path}`];
      if (unit.path.startsWith('products/')) return productProblems(unit, parts);
      const closed = unit.path.startsWith('packages/') ? /^(?:apps|products)\// : /^apps\//;
      return unit.allowed
        .filter((path) => closed.test(path))
        .map((path) => `${unit.path}: may not use ${path}: only apps connect products (ADR 0106)`);
    }),
  ];
}
