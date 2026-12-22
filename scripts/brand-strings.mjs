// The shared strings of ProAnima Brand the console uses, taken from a checkout of the brand
// (closed repository, `../proanima-brand` by default or the path given): its language set and,
// for each console key in branding/l10n/shared-strings.json, the brand's text in every language.
// They land in branding/l10n/, unchanged; tests/brand-strings.test.mjs then checks that the
// console's dictionaries say exactly that (brand rules l10n-common and l10n-languages).
//
//   node scripts/brand-strings.mjs [brand]          refresh branding/l10n/ from the brand
//   node scripts/brand-strings.mjs [brand] --apply  also write the texts into apps/web/locales/
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const brand = resolve(args.find((arg) => !arg.startsWith('--')) ?? '../proanima-brand');
const source = join(brand, 'dist/l10n');
if (!existsSync(join(source, 'languages.json')))
  throw new Error(`No ProAnima Brand at ${brand} (dist/l10n/languages.json is missing)`);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
// Written as the repository's Prettier writes JSON, so a refresh changes only what changed.
const write = async (path, value) =>
  writeFileSync(
    path,
    await format(JSON.stringify(value, null, 2), {
      ...(await resolveConfig(path)),
      filepath: path,
    }),
  );

const languages = read(join(source, 'languages.json'));
const { version, codes, names, aliases } = languages;
await write('branding/l10n/languages.json', { version, codes, names, aliases });

const keys = read('branding/l10n/shared-strings.json');
for (const code of codes) {
  const common = read(join(source, `proanima-common.${code}.json`));
  const texts = {};
  for (const shared of [...new Set(Object.values(keys))].sort()) {
    if (typeof common[shared] !== 'string') throw new Error(`${code}: no ${shared} in the brand`);
    texts[shared] = common[shared];
  }
  await write(`branding/l10n/${code}.json`, texts);
}

if (apply) {
  const english = read(join(source, 'proanima-common.en.json'));
  for (const code of codes.filter((code) => code !== 'en' && code !== 'ru')) {
    const path = `apps/web/locales/${code}.json`;
    const entries = read(path);
    const common = read(join(source, `proanima-common.${code}.json`));
    for (const [key, shared] of Object.entries(keys))
      entries[key] = { en: english[shared], text: common[shared] };
    await write(path, entries);
  }
}
console.log(`ProAnima Brand ${version}: ${String(Object.keys(keys).length)} shared strings`);
