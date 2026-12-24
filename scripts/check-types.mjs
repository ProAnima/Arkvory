import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspaceFolders } from './policy/boundaries.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const compiler = resolve(root, 'node_modules/typescript/bin/tsc');

for (const workspace of await workspaceFolders(root)) {
  process.stdout.write(`Typecheck ${workspace}\n`);
  execFileSync(
    process.execPath,
    [compiler, '--project', `${workspace}/tsconfig.json`, '--pretty', 'false'],
    { cwd: root, stdio: 'inherit' },
  );
}
