// What Git says about a range of commits. Everything a rule needs is read here, so that the rules
// (protected-files.mjs) stay functions of plain data. A gap in the history is an error, never an
// empty answer: a check that sees no commits must not look like a check that found nothing wrong.
import { execFileSync } from 'node:child_process';

/** The history cannot be judged; `code` names the reason, `fix` says what to do about it. */
export class HistoryError extends Error {
  constructor(code, message, fix) {
    super(message);
    this.code = code;
    this.fix = fix;
  }
}

const FULL_HISTORY =
  'Fetch it: git fetch --unshallow --tags. In a workflow: actions/checkout with fetch-depth: 0.';

const unreadable = (detail) =>
  new HistoryError(
    'history-unreadable',
    `Git did not list the changes of the commits: ${detail}`,
    'The gate needs Git 2.35 or later (git log --remerge-diff). Look for damage: git fsck.',
  );
/** The first line of what Git said, or why it did not start. */
const said = (error) => (String(error.stderr ?? '').trim() || error.message).split('\n')[0];

function gitIn(root) {
  // Replacement objects would show other commits than the ones that are pushed.
  const run = (args) =>
    execFileSync('git', ['--no-replace-objects', ...args], {
      cwd: root,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 512 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
    });
  return {
    run,
    /** Whether the command ends with 0; its failure is an answer here, not an error. */
    succeeds(args) {
      try {
        run(args);
        return true;
      } catch (error) {
        if (typeof error.status === 'number') return false;
        throw error;
      }
    },
  };
}

function requireHistory(git, since) {
  let shallow;
  try {
    shallow = git.run(['rev-parse', '--is-shallow-repository']).trim();
    git.run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  } catch (error) {
    throw new HistoryError(
      'history-missing',
      `There is no Git history to check: ${said(error)}`,
      'Run the gate in a clone of the repository with Git installed. An unpacked archive cannot be checked.',
    );
  }
  if (shallow !== 'false')
    throw new HistoryError(
      'history-shallow',
      'The clone is shallow: commits between the start of the rule and HEAD are missing.',
      FULL_HISTORY,
    );
  if (!git.succeeds(['rev-parse', '--verify', '--quiet', `${since}^{commit}`]))
    throw new HistoryError(
      'history-missing',
      `The commit the rule starts from is not in this clone: ${since}`,
      FULL_HISTORY,
    );
  if (!git.succeeds(['merge-base', '--is-ancestor', since, 'HEAD']))
    throw new HistoryError(
      'history-unrelated',
      `HEAD does not contain the commit the rule starts from: ${since}`,
      'The branch began before the rule. Merge origin/main into it and run the gate again.',
    );
}

/** Changed paths of every commit; of a merge only what it changed beyond the automatic merge. */
function readChanges(git, range) {
  const changes = new Map();
  const options = ['--no-show-signature', '--remerge-diff', '--no-renames', '--name-status'];
  let output;
  try {
    output = git.run(['log', '-z', ...options, '--format=%H', range]);
  } catch (error) {
    throw unreadable(said(error));
  }
  const tokens = output.split('\0').map((token) => token.replace(/^\n/, ''));
  let current;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === '') continue;
    if (/^[0-9a-f]{40,64}$/.test(token)) changes.set(token, (current = []));
    else if (/^[A-Z]$/.test(token) && current) {
      // The path belongs to the status before it, so no file name can pass for anything else.
      current.push({ status: token, path: tokens[++index] });
    } else throw unreadable(`unexpected ${JSON.stringify(token.slice(0, 80))}`);
  }
  return changes;
}

function readCommits(git, range) {
  const changes = readChanges(git, range);
  const commits = [];
  // A message cannot contain NUL, so it cannot imitate the next record.
  const output = git.run(['log', '-z', '--no-show-signature', '--format=%H%n%P%n%B', range]);
  for (const record of output.split('\0')) {
    if (record === '') continue;
    const [id, parents, ...message] = record.split('\n');
    if (!changes.has(id)) throw new Error(`git log lists ${id} only once`);
    commits.push({
      id,
      parents: parents.split(' ').filter(Boolean),
      subject: message[0] ?? '',
      message: message.join('\n'),
      changes: changes.get(id),
    });
  }
  return commits;
}

/**
 * The commits of `since..HEAD`, newest first, and the means to read files of any of them. Throws
 * HistoryError when the history is absent or incomplete.
 */
export function readHistory(root, since) {
  const git = gitIn(root);
  requireHistory(git, since);
  const releases = git
    .run([
      'tag',
      // The tag of HEAD itself is left out: a release build compares with the release before it.
      '--merged=HEAD',
      '--no-contains=HEAD',
      '--sort=-version:refname',
      '--list',
      'v[0-9]*',
    ])
    .split('\n')
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
  if (!releases.length)
    throw new HistoryError(
      'release-tags-missing',
      'No release tag is reachable from HEAD, so released migrations cannot be told from new ones.',
      'Fetch the tags: git fetch --tags. In a workflow: actions/checkout with fetch-depth: 0.',
    );
  const lines = (args) => git.run(args).split('\0').filter(Boolean);
  return {
    since,
    releases,
    commits: readCommits(git, `${since}..HEAD`),
    /** Files of the working copy; in a clean one exactly the files of HEAD. */
    files: lines(['ls-files', '-z', '--cached', '--others', '--exclude-standard']),
    uncommitted: lines(['status', '--porcelain', '-z', '--no-renames']).length,
    /** Text of a file in a commit, or null when the commit does not have the file. */
    read(revision, path) {
      const entry = git.run(['ls-tree', '-z', revision, '--', path]);
      const blob = /^\d+ blob ([0-9a-f]+)\t/.exec(entry)?.[1];
      return blob ? git.run(['cat-file', 'blob', blob]) : null;
    },
  };
}
