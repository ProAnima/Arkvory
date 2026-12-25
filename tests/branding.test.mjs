import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { brandPalette, remotePalette, sitePalette } from '../scripts/brand-palette.mjs';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

// The mark is drawn in ProAnima Brand only (ADR 0107): scripts/brand-sync.mjs takes it.
test('every copy of the mark is the one of the console', async () => {
  const record = await readJson('branding/icons/BRAND.json');
  const console = await readJson('apps/web/brand/BRAND.json');
  assert.equal(record.product, 'arkvory');
  assert.deepEqual(
    [record.version, record.commit],
    [console.version, console.commit],
    'both folders come from one brand commit',
  );
  for (const name of ['arkvory.svg', 'arkvory-monochrome.svg', 'arkvory.ico', 'arkvory.png'])
    assert.ok(record.files[name], `${name} has no record`);
  for (const [file, hash] of Object.entries(record.files)) {
    const bytes = await readFile(`branding/icons/${file}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, `${file} was edited`);
  }
  for (const [site, taken] of [
    ['arkvory.svg', 'branding/icons/arkvory.svg'],
    ['arkvory-small.svg', 'apps/web/brand/arkvory.svg'],
  ])
    assert.equal(
      await readFile(`wiki/public/${site}`, 'utf8'),
      await readFile(taken, 'utf8'),
      `wiki/public/${site} differs from ${taken}`,
    );
  const page = await readFile('apps/deploy/src/product-mark.ts', 'utf8');
  const small = await readFile('apps/web/brand/arkvory.svg', 'utf8');
  assert.ok(page.includes(`'${small.trim().replace(/\n\s*/g, '')}'`), 'product-mark.ts differs');
  assert.match(await readFile('apps/deploy/src/remote-view.ts', 'utf8'), /\$\{productMark\}/);
});

test('Remote Setup and the documentation site take their colours from the brand', async () => {
  const css = await readFile('apps/web/brand/proanima.css', 'utf8');
  assert.equal(await readFile('apps/deploy/src/product-palette.ts', 'utf8'), remotePalette(css));
  assert.equal(await readFile('wiki/.vitepress/theme/brand.css', 'utf8'), sitePalette(css));
  const { dark, light } = brandPalette(css, ['accent', 'canvas']);
  assert.deepEqual([dark[0][1], light[0][1]], ['#FFA94D', '#9F5E03'], 'the accent of Arkvory');
  assert.notEqual(dark[1][1], light[1][1], 'the themes differ');
  assert.throws(() => brandPalette(css, ['no-such-value']), /--pa-no-such-value/);

  const view = await readFile('apps/deploy/src/remote-view.ts', 'utf8');
  const site = await readFile('wiki/.vitepress/theme/custom.css', 'utf8');
  const style = view.slice(view.indexOf('export const wizardStyle'));
  assert.match(style, /^export const wizardStyle = `\$\{productPalette\}$/m);
  assert.match(site, /^@import '\.\/brand\.css';$/m);
  for (const [name, text] of Object.entries({ wizardStyle: style, 'custom.css': site })) {
    assert.doesNotMatch(
      text,
      /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/i,
      `${name} has its own colour`,
    );
    for (const [used] of text.matchAll(/--pa-[\w-]+/g))
      assert.ok(
        (name === 'custom.css' ? sitePalette(css) : remotePalette(css)).includes(`${used}:`),
        `${name} uses ${used}, which the brand's cut does not have`,
      );
  }
});

test('every program of the product has the mark of the product', async () => {
  for (const readme of ['README.md', 'README.ru.md'])
    assert.match(await readFile(readme, 'utf8'), /<img src="branding\/icons\/arkvory\.svg"/);
  for (const manifest of ['deploy/native/setup.toml', 'deploy/client/setup.toml']) {
    const text = await readFile(manifest, 'utf8');
    assert.match(text, /^icon = "\.\.\/\.\.\/branding\/icons\/arkvory\.ico"$/m, manifest);
    assert.match(text, /^tile = "\.\.\/\.\.\/branding\/icons\/arkvory\.png"$/m, manifest);
  }
  const launcher = await readFile('deploy/launcher/build.rs', 'utf8');
  assert.deepEqual(launcher.match(/[\w-]+\.ico\b/g), ['arkvory.ico']);
  for (const script of ['scripts/package-native-linux.mjs', 'scripts/package-client.mjs'])
    assert.match(await readFile(script, 'utf8'), /^ {4}'branding\/icons\/arkvory\.svg',$/m, script);
});

test('the icon includes bounded PNG frames for every supported Windows size', async () => {
  for (const path of ['branding/icons/arkvory.ico', 'apps/web/brand/arkvory.ico']) {
    const icon = await readFile(path);
    assert.equal(icon.readUInt16LE(0), 0);
    assert.equal(icon.readUInt16LE(2), 1);
    const count = icon.readUInt16LE(4),
      sizes = [];
    for (let i = 0; i < count; i++) {
      const entry = 6 + i * 16,
        size = icon[entry] || 256;
      sizes.push(size);
      const length = icon.readUInt32LE(entry + 8),
        offset = icon.readUInt32LE(entry + 12);
      assert.ok(offset >= 6 + count * 16 && offset + length <= icon.length);
      assert.equal(icon.subarray(offset, offset + 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(icon.readUInt32BE(offset + 16), size);
      assert.equal(icon.readUInt32BE(offset + 20), size);
    }
    for (const size of [16, 24, 32, 48, 64, 128, 256])
      assert.ok(sizes.includes(size), `${path} has no ${size} px frame`);
  }
  const html = await readFile('apps/web/index.html', 'utf8');
  assert.match(html, /class="brand-mark"[\s\S]*?src="\/console\/arkvory.svg"/);
});
