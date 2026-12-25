// Takes this repository's files from ProAnima Brand (the single source of colours, fonts, interface
// icons, component styles and the product mark): the console's into apps/web/brand, the mark of the
// README, packages and installers into branding/icons, the mark of the documentation site into
// wiki/public, the mark of the Remote Setup page into apps/deploy/src/product-mark.ts. The first two
// folders record the brand version and SHA-256 in their BRAND.json. The colours of the site and of
// Remote Setup are cut out of the console's proanima.css (scripts/brand-palette.mjs).
// tests/web-brand.test.mjs and tests/branding.test.mjs fail when a taken file was edited here
// instead of in the brand.
//
//   node scripts/brand-sync.mjs [path to proanima-brand, default ../proanima-brand]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { remotePalette, sitePalette } from './brand-palette.mjs';

const source = resolve(process.argv[2] ?? '../proanima-brand');
// Brand path → path under the folder. Nothing else of the brand enters the repository.
const folders = {
  'apps/web/brand': [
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
  ],
  'branding/icons': [
    ['icons/products/arkvory.svg', 'arkvory.svg'],
    ['icons/products/arkvory-mono.svg', 'arkvory-monochrome.svg'],
    ['icons/platform/arkvory/arkvory.ico', 'arkvory.ico'],
    ['icons/platform/arkvory/png/arkvory-256.png', 'arkvory.png'],
  ],
};
// The site publishes everything in wiki/public, so its two marks have no record there: the test
// compares them with the recorded ones.
const site = [
  ['icons/products/arkvory.svg', 'arkvory.svg'],
  ['icons/products/arkvory-small.svg', 'arkvory-small.svg'],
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

/** Copies the files into the folder and returns their SHA-256 by name. */
async function take(files, folder) {
  const hashes = {};
  for (const [from, to] of files) {
    const destination = join(folder, to);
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
  return hashes;
}

let count = 0;
for (const [folder, files] of Object.entries(folders)) {
  const hashes = await take(files, folder);
  await writeFile(
    join(folder, 'BRAND.json'),
    JSON.stringify(
      { brand: 'ProAnima Brand', version, commit, product: 'arkvory', files: hashes },
      null,
      2,
    ) + '\n',
  );
  count += files.length;
}
await take(site, 'wiki/public');
count += site.length;

// Remote Setup is one bundled file without assets beside it, so its page carries the mark in the code.
const mark = (await readFile('apps/web/brand/arkvory.svg', 'utf8')).trim().replace(/\n\s*/g, '');
if (/['\\]/.test(mark)) throw new Error('the mark needs escaping in product-mark.ts');
await writeFile(
  'apps/deploy/src/product-mark.ts',
  `// Written by scripts/brand-sync.mjs from ProAnima Brand; never edited here (ADR 0107).
export const productMark =
  '${mark}';
`,
);
const css = await readFile('apps/web/brand/proanima.css', 'utf8');
await writeFile('apps/deploy/src/product-palette.ts', remotePalette(css));
await writeFile('wiki/.vitepress/theme/brand.css', sitePalette(css));
console.log(`ProAnima Brand ${version} (${commit.slice(0, 7)}): ${count} files`);
