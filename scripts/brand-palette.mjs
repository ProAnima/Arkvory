// The palette of ProAnima Brand for the two pages that cannot load proanima.css itself: Remote Setup
// is one bundled file without assets beside it, and VitePress names its dark theme with a class the
// brand's file does not know. scripts/brand-sync.mjs writes both results; tests/branding.test.mjs
// builds them again from apps/web/brand/proanima.css and compares.
const NOTE = 'Written by scripts/brand-sync.mjs from ProAnima Brand; never edited here (ADR 0107).';

const COMMON = ['canvas', 'surface-1', 'surface-2', 'line', 'ink', 'muted', 'dim'];
const ACCENT = ['accent', 'on-accent'];

function declarations(css, selector) {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`proanima.css has no block ${selector}`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
  );
}

/** The named --pa-* values of both themes with the accent of Arkvory, each resolved to a value. */
export function brandPalette(css, names) {
  const dark = {
    ...declarations(css, ':root'),
    ...declarations(css, '[data-product="arkvory"]'),
  };
  const light = { ...dark, ...declarations(css, ':root[data-theme="light"]') };
  const take = (theme) =>
    names.map((name) => {
      let value = theme[`--pa-${name}`];
      for (let link; (link = /^var\((--[\w-]+)\)$/.exec(value ?? ''));) value = theme[link[1]];
      if (value === undefined || value.includes('var('))
        throw new Error(`proanima.css has no plain value of --pa-${name}`);
      return [`--pa-${name}`, value];
    });
  return { dark: take(dark), light: take(light) };
}

/** apps/deploy/src/product-palette.ts: dark, and light by the system, as the page has no switch. */
export function remotePalette(css) {
  const { dark, light } = brandPalette(css, [...COMMON, ...ACCENT, 'elevation-1']);
  const root = (theme) => `:root{${theme.map(([name, value]) => `${name}:${value}`).join(';')}}`;
  const text = `${root(dark)}@media(prefers-color-scheme:light){${root(light)}}`;
  if (/['\\]/.test(text)) throw new Error('the palette needs escaping in product-palette.ts');
  return `// ${NOTE}\nexport const productPalette =\n  '${text}';\n`;
}

/** wiki/.vitepress/theme/brand.css: light, and dark under the class VitePress puts on <html>. */
export function sitePalette(css) {
  const { dark, light } = brandPalette(css, [...COMMON, 'surface-3', ...ACCENT]);
  // Written the way Prettier writes CSS: the file is checked with the rest of the site.
  const value = (text) => text.toLowerCase().replace(/,\s*/g, ', ');
  const block = (selector, theme) =>
    `${selector} {\n${theme.map(([name, text]) => `  ${name}: ${value(text)};\n`).join('')}}\n`;
  return `/* ${NOTE} */\n${block(':root', light)}\n${block('.dark', dark)}`;
}
