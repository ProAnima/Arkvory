#!/usr/bin/env node
// The gate `commits` (ADR 0105): no commit changes product code together with what judges it,
// recorded behaviour changes with a reason, released migrations do not change. Needs only Node.js
// and Git, so CI also starts it directly, without npm and the scripts of package.json.
//
//   node scripts/check-commits.mjs
//   node scripts/check-commits.mjs --since v0.8.0   what the rules would say about older commits
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HistoryError, readHistory } from './policy/history.mjs';
import {
  LIST,
  describe,
  inspectCommits,
  inspectFrozen,
  inspectList,
  withoutAccepted,
} from './policy/protected-files.mjs';

/**
 * `file#key` protects one key of a JSON file. A commit that changed the key gets the entry as one
 * more changed path; the key of a merge counts when it differs from every parent.
 */
function withParts(config, history) {
  const parts = config.separate
    .flatMap((group) => group.paths)
    .filter((path) => path.includes('#'))
    .map((entry) => ({ entry, file: entry.split('#')[0], key: entry.split('#')[1] }));
  const value = (revision, { file, key }) => {
    const text = history.read(revision, file);
    return text === null ? undefined : JSON.stringify(JSON.parse(text)[key]);
  };
  return history.commits.map((commit) => {
    const touched = parts.filter(
      (part) =>
        commit.changes.some(({ path }) => path === part.file) &&
        commit.parents.every((parent) => value(parent, part) !== value(commit.id, part)),
    );
    if (!touched.length) return commit;
    const added = touched.map(({ entry }) => ({ status: 'M', path: entry }));
    return { ...commit, changes: [...commit.changes, ...added] };
  });
}

/** The record as the newest release has it; before the first such release, as it was first made. */
function releasedRecord(history, path) {
  const first = history.commits.findLast((commit) =>
    commit.changes.some((change) => change.path === path && change.status === 'A'),
  );
  for (const revision of [...history.releases, history.since, ...(first ? [first.id] : [])]) {
    const text = history.read(revision, path);
    if (text !== null) return { from: revision, text };
  }
  return null;
}

function frozenProblems(config, history) {
  return config.frozen.flatMap((path) => {
    const released = releasedRecord(history, path);
    return released ? inspectFrozen(path, released, history.read('HEAD', path)) : [];
  });
}

/** Everything the gate says about a repository; `since` replaces the start of the rules. */
export async function checkCommits(root, since) {
  const config = JSON.parse(await readFile(resolve(root, LIST), 'utf8'));
  let history;
  try {
    history = readHistory(root, since ?? config.since);
  } catch (error) {
    if (!(error instanceof HistoryError)) throw error;
    const { code, message, fix } = error;
    return { checked: 0, uncommitted: 0, problems: [{ code, files: [], reason: message, fix }] };
  }
  const invalid = inspectList(config, history.files);
  // A broken list would misjudge every commit, so it is reported alone.
  const problems = invalid.length
    ? invalid
    : [
        ...withoutAccepted(inspectCommits(config, withParts(config, history)), config.accepted),
        ...frozenProblems(config, history),
      ];
  return { checked: history.commits.length, uncommitted: history.uncommitted, problems };
}

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [option, since] = process.argv.slice(2);
  if (option !== undefined && (option !== '--since' || !since || since.startsWith('-')))
    throw new Error('Usage: node scripts/check-commits.mjs [--since <commit or tag>]');
  const result = await checkCommits(root, since);
  await mkdir(resolve(root, 'test-results'), { recursive: true });
  await writeFile(
    resolve(root, 'test-results/commits.json'),
    JSON.stringify(result, null, 2) + '\n',
  );
  if (result.uncommitted)
    process.stdout.write(
      `Not checked: ${result.uncommitted} uncommitted files. Commits are judged, so run the gate again after committing.\n`,
    );
  if (result.problems.length) {
    process.stderr.write(result.problems.map(describe).join('\n\n') + '\n');
    process.exitCode = 1;
  } else process.stdout.write(`Commits checked: ${result.checked}; none mixes code and checks.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
