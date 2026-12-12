import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { aboutDetails, productSiteUrl } from '../apps/web/dist/about.js';
import { views } from '../apps/web/dist/routes.js';

test('the product website opens in the language of the console where the site has it', () => {
  assert.equal(productSiteUrl('ru'), 'https://proanima.net/ru/products/arkvory/');
  // The site names Chinese `zh` (brand cross_promo.link.langs).
  assert.equal(productSiteUrl('zh-Hans'), 'https://proanima.net/zh/products/arkvory/');
  assert.equal(productSiteUrl('de'), 'https://proanima.net/en/products/arkvory/');
});

test('copied details name the version, a channel other than stable, the language and the browser', () => {
  assert.equal(
    aboutDetails('1.4.0', 'beta', 'ja', 'UA'),
    'Arkvory 1.4.0 (beta)\nLanguage: ja\nBrowser: UA',
  );
  assert.equal(aboutDetails('1.4.0', 'stable', 'en', 'UA').split('\n')[0], 'Arkvory 1.4.0');
  assert.equal(aboutDetails(undefined, undefined, 'en', 'UA').split('\n')[0], 'Arkvory unknown');
});

test('the settings page has the brand sections in order and the studio copyright', async () => {
  assert.ok(views.includes('settings'));
  const html = await readFile('apps/web/index.html', 'utf8');
  const panel = html.slice(html.indexOf('id="settings-panel"'), html.indexOf('<noscript'));
  const sections = [
    ...panel.matchAll(
      /<h2\s+id="settings-[a-z]+-title"\s+class="pa-section-title"\s+data-i18n="(\w+)"/g,
    ),
  ].map((match) => match[1]);
  assert.deepEqual(sections, [
    'settingsGeneral',
    'settingsAppearance',
    'settingsAccount',
    'updates',
    'privacy',
    'settingsAdvanced',
    'settingsAbout',
  ]);
  assert.doesNotMatch(html, /Ian Panaev/);
  assert.match(html, /data-i18n="copyright" data-param-year="\d{4}">© \d{4} ProAnima Studio</);
});
