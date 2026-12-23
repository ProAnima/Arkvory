// Tables in SQL. SQL lives in strings and templates, so their words are compared with the names of
// the tables the migrations create; comments and names of metrics do not count.
const CREATED =
  /\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(arkvory_[a-z0-9_]+)/gi;
const WORD = /\barkvory_[a-z0-9_]+/g;
/** A table name that is put together at run time: no reader of the code can say which one it is. */
const COMPUTED =
  /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|ONLY|TRUNCATE|EXISTS)\s+arkvory_[a-z0-9_]*\$\{$/i;

/** Every table the product creates. */
export function createdTables(modules) {
  const tables = new Set();
  for (const { strings } of modules.values())
    for (const { text } of strings)
      for (const [, table] of text.matchAll(CREATED)) tables.add(table);
  return tables;
}

/** The tables one file names, each at the first place, and names no one can count. */
export function usedTables(file, module, tables) {
  const used = new Map();
  const problems = [];
  for (const { text, start } of module.strings) {
    for (const match of text.matchAll(WORD)) {
      const [table] = match;
      if (tables.has(table) && !used.has(table))
        used.set(table, module.lineAt(start + match.index));
    }
    if (COMPUTED.test(text))
      problems.push(
        `${file}:${module.lineAt(start + text.length)}: the name of a table is computed, so its owner cannot be checked. Write the name in full.`,
      );
  }
  return { used, problems };
}
