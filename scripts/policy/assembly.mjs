// The assembly file of a process (ADR 0106, decision 4 of the owner): apps/<name>/src/applications.ts
// names the applications of that process, and its links to them are not counted. So that nothing
// else hides there, the file holds imports and one list, every owner stands in the list once, the
// type of the list belongs to the process, and one file alone may import it:
//
//   import type { ApiApplication } from './application.js';
//   import { registry } from './registry-application.js';
//
//   export const applications: readonly ApiApplication[] = [registry];
//
// The type is what keeps a hidden link visible: whoever takes the list sees an application only
// as Core describes it. A name of Registry beyond that has to be imported, and is counted there.
import { posix } from 'node:path';
import ts from 'typescript';
import { OWNERSHIP } from './ownership.mjs';

const NAME = 'applications.ts';
const LIST = 'applications';
const FORM = `Keep only imports and "export const ${LIST}: readonly <type of the process>[] = [<applications>];".`;

export const assemblyFile = (process) => `${process}/src/${NAME}`;

/** Why `assembly` of config/ownership.json is wrong, or nothing. `files` are those of the product. */
export function inspectAssemblyList(assembly, files) {
  return Object.entries(assembly).flatMap(([process, importer]) => {
    if (!/^apps\/[a-z][a-z0-9-]*$/.test(process))
      return [`${OWNERSHIP}: assembly: ${process} is not a process; name a folder of apps/`];
    if (!importer.startsWith(`${process}/src/`) || importer === assemblyFile(process))
      return [
        `${OWNERSHIP}: assembly: ${importer} has to be the file in ${process}/src that starts its applications`,
      ];
    return files.has(importer) ? [] : [`${OWNERSHIP}: assembly names a missing file: ${importer}`];
  });
}

/** The imports of the file by local name; everything but imports by name is refused. */
function readImport(node, names, refuse) {
  const clause = node.importClause;
  const bindings = clause?.namedBindings;
  if (!clause || clause.name || !bindings || !ts.isNamedImports(bindings))
    return refuse(node, 'An import here takes names in braces, one for every application.');
  const isType = clause.phaseModifier === ts.SyntaxKind.TypeKeyword;
  for (const element of bindings.elements)
    names.set(element.name.text, {
      node: element,
      from: node.moduleSpecifier.text,
      name: (element.propertyName ?? element.name).text,
      isType: isType || element.isTypeOnly,
    });
}

/** `readonly Name[]`, or null: any other type could show more of an application than Core knows. */
function listType(type) {
  if (!type || !ts.isTypeOperatorNode(type) || type.operator !== ts.SyntaxKind.ReadonlyKeyword)
    return null;
  const element = ts.isArrayTypeNode(type.type) ? type.type.elementType : null;
  const plain = element && ts.isTypeReferenceNode(element) && !element.typeArguments;
  return plain && ts.isIdentifier(element.typeName) ? element.typeName : null;
}

/** The list itself: its type and its entries, or null when the statement is something else. */
function readList(node) {
  if (!ts.isVariableStatement(node)) return null;
  const { declarations, flags } = node.declarationList;
  const isExported =
    node.modifiers?.length === 1 && node.modifiers[0].kind === ts.SyntaxKind.ExportKeyword;
  const [declaration] = declarations;
  const isList =
    isExported &&
    (flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const &&
    declarations.length === 1 &&
    ts.isIdentifier(declaration.name) &&
    declaration.name.text === LIST &&
    declaration.initializer !== undefined &&
    ts.isArrayLiteralExpression(declaration.initializer);
  return isList
    ? { node, type: declaration.type, entries: declaration.initializer.elements }
    : null;
}

/** The shape of the file: syntax only. Returns the type and the entries that are imported names. */
function readShape(source, refuse) {
  const names = new Map();
  let list = null;
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      readImport(statement, names, refuse);
      continue;
    }
    const found = readList(statement);
    if (!found || list) refuse(statement, 'This is neither an import nor the list.');
    else list = found;
  }
  if (!list) return refuse(source, `The file has no list ${LIST}.`);
  const used = new Set();
  const take = (node, isType, reason) => {
    const found = node && ts.isIdentifier(node) ? names.get(node.text) : undefined;
    if (!found || found.isType !== isType || used.has(node.text)) return refuse(node, reason);
    used.add(node.text);
    return found;
  };
  const typeName = listType(list.type);
  const type = typeName
    ? take(typeName, true, 'The type of the list has to be imported with "import type".')
    : refuse(list.node, 'The list needs a type of the form "readonly Name[]".');
  const entries = list.entries.map((entry) =>
    take(entry, false, 'An entry of the list is the name of an imported application, once.'),
  );
  for (const [name, { node }] of names)
    if (!used.has(name)) refuse(node, `${name} is imported but does not stand in the list.`);
  return { type, entries: entries.filter(Boolean) };
}

/** What the names of the file are: an application of another owner each, and a type of its own. */
function inspectOwners(file, { type, entries }, { graph, ownership }, refuse) {
  const own = ownership.owner(file);
  const ownerOf = ({ from, name }) => {
    const target = graph.resolve(file, from);
    const found = target ? graph.define(target, name) : null;
    return found ? ownership.nameOwner(found.file, found.name) : undefined;
  };
  if (type && ownerOf(type) !== own)
    refuse(
      type.node,
      `The type of the list has to belong to ${own}: it says what the process knows of an application.`,
    );
  const seen = new Set();
  for (const entry of entries) {
    const owner = ownerOf(entry);
    if (owner === undefined || owner === own)
      refuse(
        entry.node,
        `${entry.name} belongs to ${owner ?? 'no owner'}, so it is no application.`,
      );
    else if (seen.has(owner))
      refuse(
        entry.node,
        `${owner} stands in the list twice. An application has one entrance; join its parts in a file of ${owner}.`,
      );
    seen.add(owner);
  }
}

/** The name an expression gives as it is, through brackets and casts: `list` or `all.applications`. */
function plainName(node) {
  let value = node;
  while (
    ts.isParenthesizedExpression(value) ||
    ts.isAsExpression(value) ||
    ts.isSatisfiesExpression(value) ||
    ts.isNonNullExpression(value) ||
    (ts.isPropertyAccessExpression(value) && value.name.text === LIST)
  )
    value = value.expression;
  return ts.isIdentifier(value) ? value : null;
}

/** The names a file exports unchanged: `export { x }`, `export default x`, `export const y = x`. */
function givenNames(source) {
  return source.statements.flatMap((node) => {
    if (ts.isExportAssignment(node)) return plainName(node.expression) ?? [];
    if (ts.isExportDeclaration(node)) {
      const isOwn = !node.moduleSpecifier && node.exportClause;
      return isOwn ? node.exportClause.elements.map((one) => one.propertyName ?? one.name) : [];
    }
    const isExported = node.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
    if (!isExported || !ts.isVariableStatement(node)) return [];
    return node.declarationList.declarations.flatMap(
      ({ initializer }) => (initializer && plainName(initializer)) ?? [],
    );
  });
}

/** Everyone who takes the list but may not: another file, or its importer passing it on. */
function inspectImports(assembled, { graph, sources }, refuse) {
  for (const [file, module] of graph.modules) {
    const importerOf = (from) => assembled.get(graph.resolve(file, from));
    for (const { from, line, passed } of module.uses) {
      const importer = importerOf(from);
      if (importer === undefined) continue;
      if (file !== importer)
        refuse(file, line, `Only ${importer} may import the assembly file of its process.`);
      else if (passed) refuse(file, line, 'The list of applications is not exported further.');
    }
  }
  for (const [file, importer] of assembled) {
    const module = graph.modules.get(importer);
    if (!module) continue;
    const text = sources.get(importer);
    const source = ts.createSourceFile(importer, text, ts.ScriptTarget.Latest, true);
    for (const name of givenNames(source)) {
      const taken = module.imports.get(name.text);
      if (taken && graph.resolve(importer, taken.from) === file)
        refuse(
          importer,
          module.lineAt(name.getStart(source)),
          `The list of applications is not exported further, here from ${name.text}.`,
        );
    }
  }
}

/**
 * Checks every file called applications.ts. `files` are all files of the product, `sources` their
 * texts. Returns refusals and the assembly files whose links to applications need no counting.
 */
export function inspectAssembly({ assembly, files, sources, graph, ownership }) {
  const problems = [];
  const report = (code, file, line, reason, fix) =>
    problems.push({ code, file, ...(line ? { line } : {}), reason, fix });
  const assembled = new Map();
  for (const [process, importer] of Object.entries(assembly))
    if (files.has(assemblyFile(process))) assembled.set(assemblyFile(process), importer);
  for (const file of files) {
    // Windows opens Applications.ts under the same name, so the case does not help either.
    if (posix.basename(file).toLowerCase() !== NAME || assembled.has(file)) continue;
    report(
      'assembly-place',
      file,
      null,
      `${NAME} is the name of the assembly file, one for a process: ${Object.keys(assembly).map(assemblyFile).join(', ')}.`,
      `Give the file another name. A new process with applications is added to assembly in ${OWNERSHIP}, in a commit of its own.`,
    );
  }
  const accepted = new Set();
  for (const [file, importer] of assembled) {
    const source = ts.createSourceFile(file, sources.get(file), ts.ScriptTarget.Latest, true);
    const before = problems.length;
    const refuse = (node, reason) => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      report('assembly-content', file, line + 1, reason, FORM);
    };
    // Given to an application, the file would call the names of Core applications.
    if (ownership.owner(file) !== ownership.owner(importer))
      report(
        'assembly-place',
        file,
        null,
        `The file belongs to ${ownership.owner(file)}, but ${importer} imports it and belongs to ${ownership.owner(importer)}.`,
        `Correct the owner in ${OWNERSHIP}, folders.`,
      );
    const shape = readShape(source, refuse);
    if (shape) inspectOwners(file, shape, { graph, ownership }, refuse);
    if (problems.length === before) accepted.add(file);
  }
  inspectImports(assembled, { graph, sources }, (file, line, reason) =>
    report(
      'assembly-import',
      file,
      line,
      reason,
      `Take what is needed as a parameter from the file that starts the process, or change assembly in ${OWNERSHIP}, in a commit of its own.`,
    ),
  );
  return { problems, accepted };
}
