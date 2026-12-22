// The console's colours, faces and mark come from ProAnima Brand (AGENTS.md, "Бренд и темы"):
// scripts/brand-sync.mjs takes them and records their hashes; they are never edited here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const brand = 'apps/web/brand';

test('files taken from ProAnima Brand are unchanged since scripts/brand-sync.mjs', async () => {
  const record = JSON.parse(await readFile(`${brand}/BRAND.json`, 'utf8'));
  assert.equal(record.product, 'arkvory');
  assert.match(record.version, /^\d+\.\d+\.\d+$/);
  assert.match(record.commit, /^[0-9a-f]{40}$/);
  for (const [file, hash] of Object.entries(record.files)) {
    const bytes = await readFile(`${brand}/${file}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, `${file} was edited`);
  }
  const css = await readFile(`${brand}/proanima.css`, 'utf8');
  assert.match(css, new RegExp(`^/\\* ProAnima Brand ${record.version.replaceAll('.', '\\.')} `));
});

test('the console loads the brand before its own roles, as the Arkvory product', async () => {
  const html = await readFile('apps/web/index.html', 'utf8');
  assert.match(html, /<html [^>]*data-product="arkvory"/);
  const brandAt = html.indexOf('href="/console/proanima.css"');
  const tokensAt = html.indexOf('href="/console/tokens.css"');
  assert(brandAt > 0 && brandAt < tokensAt, 'proanima.css comes before tokens.css');
  const tokens = await readFile('apps/web/tokens.css', 'utf8');
  for (const [file] of Object.entries(
    JSON.parse(await readFile(`${brand}/BRAND.json`, 'utf8')).files,
  ))
    if (file.startsWith('fonts/'))
      assert(tokens.includes(`url('${file}')`), `${file} has a @font-face`);
  // Every face shipped with the console has its licence beside it and in THIRD-PARTY.txt.
  const ofl = await readFile(`${brand}/fonts/OFL.txt`, 'utf8');
  for (const name of ['Inter', 'Sora', 'JetBrains Mono'])
    assert.match(ofl, new RegExp(`The ${name} Project Authors`));
  assert.match(await readFile('scripts/build.mjs', 'utf8'), /brand\/fonts\/OFL\.txt/);
});
