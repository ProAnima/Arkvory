/**
 * Advisory locks are database-wide even with an isolated search_path. Use only explicitly
 * nominated databases on the same test server. No database is created or dropped here.
 */
export function integrationGroups(entries, url, extra) {
  if (!extra) return [{ entries, url }];
  const base = new URL(url);
  const names = [decodeURIComponent(base.pathname.slice(1)), ...extra.split(',')];
  if (
    !['postgresql:', 'postgres:'].includes(base.protocol) ||
    names.length > 4 ||
    entries.length < names.length ||
    names.some((name) => !/^[a-zA-Z0-9_-]{1,63}$/.test(name)) ||
    new Set(names).size !== names.length ||
    base.searchParams.has('database') ||
    base.searchParams.has('dbname')
  )
    throw new Error('Use up to four distinct, explicitly named test databases');
  return names.map((name, index) => {
    const target = new URL(base);
    target.pathname = '/' + name;
    return {
      url: target.href,
      entries: entries.filter((_, position) => position % names.length === index),
    };
  });
}
