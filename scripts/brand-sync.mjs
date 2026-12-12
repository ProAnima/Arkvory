// Takes the console's files from ProAnima Brand (the single source of colours, fonts, interface
// icons, component styles and the product mark) and records their brand version and SHA-256 in apps/web/brand/BRAND.json.
// tests/web-brand.test.mjs fails when a taken file was edited here instead of in the brand.
//
//   node scripts/brand-sync.mjs [path to proanima-brand, default ../proanima-brand]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const source = resolve(process.argv[2] ?? '../proanima-brand');
const target = 'apps/web/brand';
// Brand path → path under apps/web/brand. Nothing else of the brand enters the console.
const files = [
  ['dist/css/proanima.css', 'proanima.css'],
  ['dist/css/proanima-components.css', 'proanima-components.css'],
  ['dist/web/pa-icons.js', 'pa-icons.js'],
  ['dist/web/pa-icons.d.ts', 'pa-icons.d.ts'],
  ['vendor/lucide/LICENSE', 'lucide/LICENSE'],
  ['fonts/Inter-opsz-wght.ttf', 'fonts/Inter-opsz-wght.ttf'],
  ['fonts/Sora-wght.ttf', 'fonts/Sora-wght.ttf'],
  ['fonts/JetBrainsMono-wght.ttf', 'fonts/JetBrainsMono-wght.ttf'],
  ['icons/products/arkvory-small.svg', 'arkvory.svg'],
  ['icons/platform/arkvory/arkvory.ico', 'arkvory.ico'],
  ['icons/platform/arkvory/png/arkvory-256.png', 'arkvory.png'],
];

const tokens = JSON.parse(await readFile(join(source, 'tokens/tokens.json'), 'utf8'));
const version = tokens.meta?.version;
if (typeof version !== 'string') throw new Error(`no meta.version in ${source}/tokens/tokens.json`);
const commit = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const status = execFileSync('git', ['-C', source, 'status', '--porcelain'], { encoding: 'utf8' });
// A brand checkout with local edits is not a release of the brand: its files have no source.
if (status.trim() !== '') throw new Error(`${source} has uncommitted changes`);

const hashes = {};
for (const [from, to] of files) {
  const destination = join(target, to);
  await mkdir(dirname(destination), { recursive: true });
  // Text is stored with LF here (.gitattributes) whatever the brand checkout uses, so the hash
  // is taken over LF bytes; fonts and raster icons are copied as they are.
  if (/\.(css|svg|js|ts)$|LICENSE$/.test(to))
    await writeFile(
      destination,
      (await readFile(join(source, from), 'utf8')).replace(/\r\n/g, '\n'),
    );
  else await copyFile(join(source, from), destination);
  hashes[to] = createHash('sha256')
    .update(await readFile(destination))
    .digest('hex');
}
await writeFile(
  join(target, 'BRAND.json'),
  JSON.stringify(
    { brand: 'ProAnima Brand', version, commit, product: 'arkvory', files: hashes },
    null,
    2,
  ) + '\n',
);
console.log(`ProAnima Brand ${version} (${commit.slice(0, 7)}): ${files.length} files`);
