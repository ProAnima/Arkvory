import { cp } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** Working material for interviews with possible customers: mockups of products that do not exist yet. */
const unreleased = ['docs/discovery'];

/** Copies the documents that travel with a release, without the working material. */
export async function copyReleaseDocs(staging) {
  const left = new Set(unreleased.map((path) => resolve(path)));
  await cp('docs', join(staging, 'docs'), {
    recursive: true,
    filter: (source) => !left.has(resolve(source)),
  });
}
