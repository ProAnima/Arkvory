// Guided tours and interface icons of the console against ProAnima Brand (set-first-run, the
// Onboarding component, icon.ui): the rules are checked on the definitions and the markup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TOURS, tourOf } from '../apps/web/dist/tours.js';
import { ICON_NAMES } from '../apps/web/dist/icons.js';
import { PREFERENCE_KEYS } from '../apps/web/dist/preferences.js';
import { en, ru } from '../apps/web/dist/messages.js';
import { ICONS } from '../apps/web/brand/pa-icons.js';

const html = await readFile('apps/web/index.html', 'utf8');

/** Whether the markup has something a selector of a tour can find before scripts add rows. */
function present(selector) {
  const id = /^#([\w-]+)/.exec(selector);
  if (id) return html.includes(`id="${id[1]}"`);
  const nav = /^\[(data-nav|data-section)="([\w-]+)"\]$/.exec(selector);
  if (nav) return html.includes(`${nav[1]}="${nav[2]}"`);
  const cls = /^\.([\w-]+)/.exec(selector);
  if (cls) return new RegExp(`class="[^"]*\\b${cls[1]}\\b`).test(html);
  return false;
}

test('the first run and every key screen have a tour of at least six steps', () => {
  for (const [id, steps] of Object.entries(TOURS))
    assert.ok(steps.length >= 6, `${id}: ${String(steps.length)} steps`);
  for (const view of [
    'catalog',
    'packages',
    'metadata',
    'upload',
    'downloads',
    'administration',
    'fleet',
    'backups',
    'modules',
    'settings',
  ])
    assert.equal(tourOf(view), view, `${view} has a tour`);
  // Guides have no tour; the first run is not a screen.
  assert.equal(tourOf('help'), undefined);
  assert.equal(tourOf('onboarding'), undefined);
});

test('every step points at a part the console has and says it in English and Russian', () => {
  for (const [id, steps] of Object.entries(TOURS))
    for (const step of steps) {
      assert.ok(present(step.target), `${id}: ${step.target} is not in index.html`);
      if (step.fallback) assert.ok(present(step.fallback), `${id}: ${step.fallback}`);
      for (const key of [step.title, step.body]) {
        assert.equal(typeof en[key], 'string', `${id}: no English ${key}`);
        assert.equal(typeof ru[key], 'string', `${id}: no Russian ${key}`);
      }
    }
  // The first run ends at the account, whose menu holds the button that brings a tour back.
  assert.equal(TOURS.console.at(-1)?.target, '#account-open');
  assert.match(html, /id="account-menu"[\s\S]*id="tour-start"/);
});

test('tours are kept under the brand key `tours` and the console’s own list of finished ones', () => {
  assert.equal(PREFERENCE_KEYS.tours, 'tours');
  assert.match(PREFERENCE_KEYS.toursSeen, /^arkvory\./);
});

test('every interface icon is a Lucide icon of the brand set, and markup names only known ones', () => {
  for (const [id, name] of Object.entries(ICON_NAMES))
    assert.ok(Object.hasOwn(ICONS, name), `${id} → ${name} is not in the brand set`);
  for (const [, name] of html.matchAll(/data-icon="([\w-]+)"/g))
    assert.ok(Object.hasOwn(ICON_NAMES, name), `data-icon="${name}"`);
});
