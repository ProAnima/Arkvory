import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { aboutDetails, legalUrl, privacyUrl, productSiteUrl } from '../apps/web/dist/about.js';
import { views } from '../apps/web/dist/routes.js';

test('the product website, terms and privacy open in the language of the console', () => {
  assert.equal(productSiteUrl('ru'), 'https://arkvory.proanima.net/ru/');
  assert.equal(productSiteUrl('de'), 'https://arkvory.proanima.net/de/');
  // The sites keep the addresses Brazilian Portuguese and Chinese were published under.
  assert.equal(productSiteUrl('pt-BR'), 'https://arkvory.proanima.net/pt-br/');
  assert.equal(productSiteUrl('zh-Hans'), 'https://arkvory.proanima.net/zh/');
  assert.equal(productSiteUrl('xx'), 'https://arkvory.proanima.net/en/');
  assert.equal(legalUrl('ar'), 'https://proanima.net/ar/terms/');
  assert.equal(privacyUrl('zh-Hans'), 'https://proanima.net/zh/privacy/');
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
