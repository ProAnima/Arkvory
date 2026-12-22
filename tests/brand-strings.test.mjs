import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { en, ru } from '../apps/web/dist/messages.js';
import { LANGUAGES, CODES, matchLanguage, preferredLanguage } from '../apps/web/dist/languages.js';

// branding/l10n/ is ProAnima Brand's language set and the shared strings the console uses,
// copied unchanged by scripts/brand-strings.mjs (the brand's repository is closed).
const read = async (path) => JSON.parse(await readFile(path, 'utf8'));
const brand = await read('branding/l10n/languages.json');
const keys = await read('branding/l10n/shared-strings.json');

test('the console speaks the brand language set, in its codes, order and own names', () => {
  assert.deepEqual(CODES, brand.codes);
  assert.deepEqual(
    Object.fromEntries(LANGUAGES.map(({ code, name }) => [code, name])),
    brand.names,
  );
  for (const [alias, code] of Object.entries(brand.aliases))
    assert.equal(matchLanguage(alias), code, alias);
});

test('the language follows the saved choice, then the browser by code, alias and base, then English', () => {
  assert.equal(preferredLanguage('de', ['ru-RU']), 'de');
  // `system` and a value of no language follow the browser.
  assert.equal(preferredLanguage('system', ['ru-RU']), 'ru');
  assert.equal(preferredLanguage('xx', ['ko-KR']), 'ko');
  // A choice saved under the codes before the brand's keeps its language.
  assert.equal(preferredLanguage('pt', []), 'pt-BR');
  assert.equal(preferredLanguage('zh', []), 'zh-Hans');
  for (const [tag, code] of [
    ['pt', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['pt_BR', 'pt-BR'],
    ['zh-CN', 'zh-Hans'],
    ['zh-TW', 'zh-Hans'],
    ['zh-HK', 'zh-Hans'],
    ['ZH-hans', 'zh-Hans'],
    ['es-MX', 'es'],
    ['de-AT', 'de'],
  ])
    assert.equal(preferredLanguage(null, [tag]), code, tag);
  assert.equal(preferredLanguage(null, ['nl-NL', 'sv']), 'en', 'no language of the set');
  assert.equal(preferredLanguage(null, ['nl-NL', 'fr-CA']), 'fr', 'the first one of the set');
  assert.equal(matchLanguage('system'), null);
});

test('the shared strings of the brand are in the console unchanged, in every language', async () => {
  const english = await read('branding/l10n/en.json');
  const russian = await read('branding/l10n/ru.json');
  for (const [key, shared] of Object.entries(keys)) {
    assert.equal(en[key], english[shared], `en ${key}: ${shared}`);
    assert.equal(ru[key], russian[shared], `ru ${key}: ${shared}`);
  }
  for (const code of CODES.filter((code) => code !== 'en' && code !== 'ru')) {
    const common = await read(`branding/l10n/${code}.json`);
    const entries = await read(`apps/web/locales/${code}.json`);
    for (const [key, shared] of Object.entries(keys))
      assert.deepEqual(
        entries[key],
        { en: english[shared], text: common[shared] },
        `${code} ${key}: ${shared}`,
      );
  }
});
