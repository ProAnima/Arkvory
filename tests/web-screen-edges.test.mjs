import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile('apps/web/index.html', 'utf8');
const tokens = await readFile('apps/web/tokens.css', 'utf8');

/** The value of a custom property in the first block of tokens.css that defines it. */
function token(name) {
  const match = tokens.match(new RegExp(`--${name}: ([^;]+);`));
  assert.ok(match, `--${name} is defined`);
  return match[1].trim();
}

test('the page draws to the screen edges and the keyboard resizes it (brand sys-edge)', () => {
  const viewport = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/);
  assert.ok(viewport);
  const parts = viewport[1].split(',');
  assert.ok(parts.includes('viewport-fit=cover'));
  assert.ok(parts.includes('interactive-widget=resizes-content'));
  for (const side of ['top', 'right', 'bottom', 'left'])
    assert.equal(token(`pa-safe-${side}`), `env(safe-area-inset-${side}, 0px)`);
  assert.equal(token('pa-safe-x'), 'max(var(--pa-safe-left), var(--pa-safe-right))');
});
