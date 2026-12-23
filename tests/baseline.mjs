import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const UPDATE = 'ARKVORY_UPDATE_BASELINE';

/** Added, removed and changed entries, each as the lines a reviewer reads. */
function changes(expected, actual) {
  const names = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
  return names.flatMap((name) => {
    const [was, now] = [expected[name], actual[name]];
    if (was === now) return [];
    if (was === undefined) return [`  added    ${name}`, `             now ${now}`];
    if (now === undefined) return [`  removed  ${name}`, `             was ${was}`];
    return [`  changed  ${name}`, `             was ${was}`, `             now ${now}`];
  });
}

/**
 * Compares what the product does now with `fixtures/<name>.json`, a map from an entry to one line
 * about it. The failure names every difference and the command that accepts it. A run that
 * rewrites the file fails as well, so a gate can never pass on an expectation nobody reviewed.
 */
export async function assertBaseline(name, actual, testFile) {
  const url = new URL(`./fixtures/${name}.json`, import.meta.url);
  const sorted = Object.fromEntries(Object.entries(actual).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (process.env[UPDATE] === '1') {
    await writeFile(fileURLToPath(url), `${JSON.stringify(sorted, null, 2)}\n`);
    assert.fail(
      `tests/fixtures/${name}.json was rewritten. Review its diff, then run the test again without ${UPDATE}.`,
    );
  }
  const found = changes(JSON.parse(await readFile(url, 'utf8')), sorted);
  if (found.length === 0) return;
  assert.fail(
    [
      `The product no longer matches tests/fixtures/${name}.json:`,
      ...found,
      'If this was not intended, the change broke behaviour that must stay: fix the code.',
      'If it was, accept it and commit the reviewed diff of the file together with the change,',
      'with a line "Protected-change: <what changed and why it is right>" in the commit message',
      '(tests read the built code: run "npm run gate -- build" first):',
      `  ${UPDATE}=1 node --test ${testFile}`,
      `  PowerShell: $env:${UPDATE}='1'; node --test ${testFile}; Remove-Item Env:${UPDATE}`,
    ].join('\n'),
  );
}
