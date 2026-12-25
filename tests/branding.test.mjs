import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

// The mark is drawn in ProAnima Brand only (ADR 0107): scripts/brand-sync.mjs takes it.
test('the mark of the README, packages, installers and site is the one of the console', async () => {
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
});

test('launcher icons include bounded PNG frames for every supported Windows size', async () => {
  for (const name of ['arkvory', 'arkvory-cli', 'arkvory-remote']) {
    const icon = await readFile(`branding/icons/${name}.ico`);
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
      assert.ok(sizes.includes(size), `${name}.ico has no ${size} px frame`);
  }
  const html = await readFile('apps/web/index.html', 'utf8');
  assert.match(html, /class="brand-mark"[\s\S]*?src="\/console\/arkvory.svg"/);
});
