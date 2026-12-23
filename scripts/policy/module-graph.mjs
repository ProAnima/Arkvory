// What every source file of the product takes from the others: each imported name followed to the
// file that declares it, through re-exports and package names, and the words of its strings, where
// SQL lives. Syntax only, no build and no type checker, so it runs before everything else.
import { posix } from 'node:path';
import ts from 'typescript';

/** The name of an import that takes a whole file: a side effect, a namespace, a worker. */
export const WHOLE = '*';

const text = (node) => (node && ts.isStringLiteralLike(node) ? node.text : null);
const exported = (node) =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** Names a binding declares: `a`, `{ b, c: d }`, `[e]`. */
function bound(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    ts.isBindingElement(element) ? bound(element.name) : [],
  );
}

function declared(node) {
  if (ts.isVariableStatement(node))
    return node.declarationList.declarations.flatMap((declaration) => bound(declaration.name));
  if (!node.name) return ['default'];
  const isDefault = ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
  return [isDefault ? 'default' : node.name.text];
}

function readImport(node, module, use) {
  const from = text(node.moduleSpecifier);
  if (from === null) return;
  const clause = node.importClause;
  if (!clause) return use(node, from, WHOLE);
  const take = (local, name, at) => {
    module.imports.set(local, { from, name });
    use(at, from, name);
  };
  if (clause.name) take(clause.name.text, 'default', clause);
  const bindings = clause.namedBindings;
  if (!bindings) return;
  if (ts.isNamespaceImport(bindings)) take(bindings.name.text, WHOLE, bindings);
  else
    for (const element of bindings.elements)
      take(element.name.text, (element.propertyName ?? element.name).text, element);
}

function readExport(node, module, use) {
  const from = text(node.moduleSpecifier);
  const clause = node.exportClause;
  if (!clause) {
    module.stars.push(from);
    return use(node, from, WHOLE, true);
  }
  if (ts.isNamespaceExport(clause)) {
    module.exports.set(clause.name.text, { from, name: WHOLE });
    return use(clause, from, WHOLE, true);
  }
  for (const element of clause.elements) {
    const name = (element.propertyName ?? element.name).text;
    module.exports.set(element.name.text, from === null ? { local: name } : { from, name });
    if (from !== null) use(element, from, name, true);
  }
}

/** `import('./x.js')`, `import('./x.js').Name` in a type and `new URL('./x.js', import.meta.url)`. */
function readReference(node, use) {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const from = text(node.arguments[0]);
    if (from !== null) use(node, from, WHOLE);
  } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    let name = node.qualifier;
    while (name && ts.isQualifiedName(name)) name = name.left;
    const from = text(node.argument.literal);
    if (from !== null) use(node, from, name?.text ?? WHOLE);
  } else if (
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'URL' &&
    node.arguments?.[1]?.getText() === 'import.meta.url'
  ) {
    const from = text(node.arguments[0]);
    if (from?.startsWith('.') && from.endsWith('.js')) use(node, from, WHOLE);
  }
}

/**
 * One file: what it declares, passes on and uses, and its strings with their place in the file.
 * A use is `passed` when the file only exports the name further.
 */
export function readModule(file, content) {
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);
  const module = {
    own: new Set(),
    exports: new Map(),
    imports: new Map(),
    stars: [],
    uses: [],
    strings: [],
  };
  const lineAt = (position) => source.getLineAndCharacterOfPosition(position).line + 1;
  const use = (node, from, name, passed = false) => {
    module.uses.push({ from, name, line: lineAt(node.getStart(source)), passed });
  };
  // Returns nothing: a value would stop the walk over the siblings.
  function visit(node) {
    if (ts.isImportDeclaration(node)) return void readImport(node, module, use);
    if (ts.isExportDeclaration(node)) return void readExport(node, module, use);
    if (ts.isExportAssignment(node)) module.own.add('default');
    if (exported(node)) for (const name of declared(node)) module.own.add(name);
    readReference(node, use);
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const start = node.getStart(source);
      module.strings.push({ text: content.slice(start, node.end), start });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { ...module, lineAt };
}

/**
 * The modules of the product. `sources` maps a file to its text, `files` holds every path a
 * relative import may name, `packages` maps a package name to its public entry.
 */
export function moduleGraph(sources, files, packages) {
  const modules = new Map([...sources].map(([file, content]) => [file, readModule(file, content)]));
  /** The file behind a specifier; null for Node.js and npm, undefined for one that is not there. */
  function resolve(file, from) {
    if (!from.startsWith('.')) return packages.get(from) ?? null;
    const path = posix.join(posix.dirname(file), from);
    const base = path.replace(/\.js$/, '');
    return [`${base}.ts`, path, `${base}.d.ts`].find((candidate) => files.has(candidate));
  }
  /** Where a name that `file` exports is declared: the end of the chain of re-exports. */
  function define(file, name, seen = new Set()) {
    const module = modules.get(file);
    if (!module || name === WHOLE || module.own.has(name)) return { file, name };
    if (seen.has(file)) return null;
    seen.add(file);
    const passed = module.exports.get(name);
    const next = passed?.local === undefined ? passed : module.imports.get(passed.local);
    if (next) {
      const target = resolve(file, next.from);
      return target ? define(target, next.name, seen) : { file, name };
    }
    if (passed) return { file, name };
    for (const star of module.stars) {
      const target = resolve(file, star);
      const found = target ? define(target, name, seen) : null;
      if (found) return found;
    }
    return null;
  }
  return { modules, resolve, define };
}
