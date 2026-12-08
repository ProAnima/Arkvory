import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { en, ru, translate } from '../apps/web/dist/messages.js';
import {
  themePreference,
  languagePreference,
  navigationPreference,
  readPreference,
  savePreference,
} from '../apps/web/dist/preferences.js';

test('localization covers every UI key and keeps interpolation parameters consistent', async () => {
  assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort());
  const params = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(en)) {
    assert(ru[key].length > 0, key);
    assert.deepEqual(params(en[key]), params(ru[key]), key);
  }
  const html = await readFile('apps/web/index.html', 'utf8');
  for (const match of html.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g))
    assert(Object.hasOwn(en, match[1]), match[1]);
  for (const match of html.matchAll(/data-help="([^"]+)"/g))
    assert(Object.hasOwn(en, match[1]), match[1]);
  assert.equal(
    translate(en, 'historyCount', { count: 50, revision: 101 }),
    '50 versions loaded · current version 101',
  );
  assert.equal(translate(ru, 'restored', { revision: 3 }), 'Восстановлено как версия 3');
});

test('preferences fall back safely and denied browser storage is optional', () => {
  assert.equal(themePreference('unknown'), 'system');
  assert.equal(themePreference('dark'), 'dark');
  // The menu shows names until the person chooses the rail of icons.
  assert.equal(navigationPreference(null), 'expanded');
  assert.equal(navigationPreference('rail'), 'expanded');
  assert.equal(navigationPreference('compact'), 'compact');
  assert.equal(languagePreference(null, 'ru-RU'), 'ru');
  assert.equal(languagePreference('invalid', 'de-DE'), 'de');
  assert.equal(languagePreference('invalid', 'nl-NL'), 'en');
  assert.equal(languagePreference('en', 'ru-RU'), 'en');
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('denied');
    },
  });
  try {
    assert.equal(readPreference('theme'), null);
    assert.doesNotThrow(() => savePreference('language', 'ru'));
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

/** Custom properties of one CSS block, in order. */
const declarationsOf = (block) =>
  Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
const blockOf = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  assert(start >= 0, selector);
  return css.slice(start, css.indexOf('}', start));
};

/**
 * The console's roles resolved for one theme of the brand: proanima.css (dark by default, light
 * under data-theme) with the Arkvory accent, then tokens.css on top.
 */
async function themes() {
  const brand = await readFile('apps/web/brand/proanima.css', 'utf8');
  const tokens = await readFile('apps/web/tokens.css', 'utf8');
  const roles = declarationsOf(tokens.split('/* Breakpoints')[0]);
  const dark = {
    ...declarationsOf(blockOf(brand, ':root')),
    ...declarationsOf(blockOf(brand, '[data-product="arkvory"]')),
  };
  const light = { ...dark, ...declarationsOf(blockOf(brand, ':root[data-theme="light"]')) };
  return { roles, dark: { ...dark, ...roles }, light: { ...light, ...roles } };
}

/** A colour as [r, g, b, alpha] in 0..1: hex, rgba(), transparent or color-mix(in srgb, ...). */
function color(text, vars) {
  const value = text.trim().replace(/var\((--[\w-]+)\)/g, (_, name) => {
    assert(Object.hasOwn(vars, name), name);
    return vars[name];
  });
  if (value !== text.trim()) return color(value, vars);
  if (value === 'transparent') return [0, 0, 0, 0];
  let m = /^#([a-f\d]{6})$/i.exec(value);
  if (m) return [...m[1].match(/../g).map((v) => parseInt(v, 16) / 255), 1];
  m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, Number(m[4])];
  m = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/.exec(value);
  assert(m, `unsupported colour ${value}`);
  // CSS mixes premultiplied by alpha, so a mix toward transparent keeps the colour and thins it.
  const [a, p, b] = [color(m[1], vars), Number(m[2]) / 100, color(m[3], vars)];
  const alpha = a[3] * p + b[3] * (1 - p);
  const channel = (i) => (alpha === 0 ? 0 : (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha);
  return [channel(0), channel(1), channel(2), alpha];
}

const over = (top, ground) => [0, 1, 2].map((i) => top[i] * top[3] + ground[i] * (1 - top[3]));
const luminance = (rgb) =>
  rgb
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

test('both themes meet text contrast requirements and components use centralized colors', async () => {
  const { roles, dark, light } = await themes();
  for (const vars of [light, dark]) {
    const role = (name) => color(`var(--color-${name})`, vars);
    /** fg on bg; a translucent bg lies on the panel it is used on (the navigation or a card). */
    const ratio = (fg, bg) => {
      const panel = role(fg.startsWith('sidebar') ? 'sidebar' : 'surface');
      assert.equal(panel[3], 1, 'panels are opaque');
      const ground = over(role(bg), panel);
      const [a, b] = [luminance(over(role(fg), ground)), luminance(ground)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    for (const [fg, bg] of [
      ['text', 'surface'],
      ['muted', 'surface'],
      ['muted', 'bg'],
      ['on-accent', 'accent'],
      ['error', 'bg'],
      ['success', 'surface'],
      ['warning', 'surface'],
      ['error', 'surface'],
      ['nav-text', 'surface'],
      ['text', 'nav-active'],
      ['info', 'info-bg'],
      ['text', 'tooltip'],
      ['muted', 'raised'],
      ['sidebar-text', 'sidebar'],
      ['sidebar-muted', 'sidebar'],
      ['sidebar-text', 'sidebar-hover'],
      ['sidebar-active-text', 'sidebar-active'],
      ['muted', 'info-bg'],
      ['text', 'input'],
      ['on-accent', 'accent-hover'],
      ['on-selection', 'selection'],
      // Tinted state surfaces: a badge or notice reads in its own color on its own ground.
      ['success', 'success-bg'],
      ['warning', 'warning-bg'],
      ['error', 'error-bg'],
      ['text', 'info-bg'],
      // A notice keeps ink words; the tone is in its dot, outline and ground.
      ['text', 'error-ground'],
      ['text', 'success-ground'],
      ['info', 'surface'],
      ['text', 'subtle'],
      ['muted', 'subtle'],
    ])
      assert(ratio(fg, bg) >= 4.5, `${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}`);
    for (const [fg, bg] of [
      ['border-strong', 'input'],
      ['focus', 'surface'],
      ['focus', 'bg'],
      ['sidebar-focus', 'sidebar'],
      ['sidebar-indicator', 'sidebar-active'],
    ])
      assert(ratio(fg, bg) >= 3, `${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}`);
  }
  // Colours belong to the brand: tokens.css names roles over --pa-* and has no colour of its own.
  for (const [name, value] of Object.entries(roles))
    if (name.startsWith('--color-'))
      assert.doesNotMatch(value, /#[a-f\d]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i, name);
  const componentFiles = (await readdir('apps/web')).filter(
    (file) => file.endsWith('.css') && file !== 'tokens.css',
  );
  const components = (
    await Promise.all(componentFiles.map((file) => readFile(`apps/web/${file}`, 'utf8')))
  ).join('\n');
  assert.doesNotMatch(components, /#[a-f\d]{3,8}\b|\b(?:rgb|hsl|oklch)\(/i);
  // A state is the brand's status badge: a dot and an outline in its tone, no tinted ground.
  assert.doesNotMatch(
    components,
    /(?:\.badge\[data-|[\w-]+-badge[:[])[^{]*\{[^}]*background: var\(--color-\w+-bg\)/,
  );
  assert.match(components, /\.badge:is\(\[data-tone\][^{]*::before/);
  // Components name roles of tokens.css, never the brand's --pa-* values directly.
  for (const match of components.matchAll(/var\((--[\w-]+)\)/g))
    assert(Object.hasOwn(roles, match[1]), match[1]);
});
