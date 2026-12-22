import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const installers = ['deploy/native/setup.toml', 'deploy/client/setup.toml'];
const agreements = { en: 'deploy/legal/EULA.en.txt', ru: 'deploy/legal/EULA.ru.txt' };

test('both Windows installers show the agreement in the language of the window', async () => {
  for (const path of installers) {
    const manifest = await readFile(path, 'utf8');
    // ProAnima Setup (ADR 0099) opens the terms in the window's language, English otherwise.
    const files = /^\[licence\.files\]\r?\n((?:[a-z-]+ = "[^"]+"\r?\n)+)/m.exec(manifest);
    assert.ok(files, `${path}: [licence.files]`);
    assert.deepEqual(
      Object.fromEntries(
        files[1]
          .trim()
          .split(/\r?\n/)
          .map((line) => line.split(' = ').map((part) => part.replaceAll('"', ''))),
      ),
      Object.fromEntries(
        Object.entries(agreements).map(([language, file]) => [
          language,
          `../legal/${file.split('/').at(-1)}`,
        ]),
      ),
      path,
    );
  }
});

test('agreements are UTF-8 without BOM, CRLF, and name the rights holder', async () => {
  for (const [language, path] of Object.entries(agreements)) {
    const bytes = await readFile(path);
    // ProAnima Setup shows the text as it is: a BOM would be a character of the first line.
    assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${path}: no BOM`);
    const text = bytes.toString('utf8');
    assert.doesNotMatch(text.replace(/\r\n/g, ''), /\n/, `${path}: CRLF only`);
    for (const required of [
      '© 2026 ProAnima Studio',
      'Ian Panaev',
      'Ян Панаев',
      'info@proanima.net',
    ])
      assert.ok(text.includes(required), `${path} (${language}) names ${required}`);
  }
});

test('the installers show exactly the repository license, in both languages', async () => {
  const plain = (text) =>
    text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/^#+ /gm, '');
  for (const [file, license] of [
    ['deploy/legal/EULA.en.txt', 'LICENSE.md'],
    ['deploy/legal/EULA.ru.txt', 'LICENSE.ru.md'],
  ])
    assert.equal(
      plain(await readFile(file, 'utf8')),
      plain(await readFile(license, 'utf8')),
      `${file} must be generated from ${license}`,
    );
});

test('the license keeps the owner decisions of ADR 0061', async () => {
  const en = await readFile('LICENSE.md', 'utf8');
  const ru = await readFile('LICENSE.ru.md', 'utf8');
  // Free use for everyone, changes inside the organization, no forks, no sale, attribution.
  for (const required of [
    'free of charge',
    'including in the work of a commercial organization',
    'use changed versions within your organization',
    'Distribute the software or changed versions',
    'provide it to third parties as a hosted or managed service',
    'name the source',
    'This is not an open-source license',
  ])
    assert.ok(en.includes(required), required);
  for (const required of [
    'бесплатно',
    'в том числе в работе коммерческой организации',
    'использовать изменённые версии внутри своей организации',
    'Распространять программу или её изменённые версии',
    'указывайте источник',
    'при расхождении действует русский текст',
  ])
    assert.ok(ru.includes(required), required);
  assert.equal(en.match(/^## \d+\./gm).length, ru.match(/^## \d+\./gm).length, 'same sections');
});
