// The author of a change does not weaken the check of that change unnoticed (ADR 0105). The lists
// are data, config/protected-files.json; the commits come from history.mjs; the rules are here.
// A rule for commits is one more function in COMMIT_RULES.

export const LIST = 'config/protected-files.json';
export const REASON_LINE = 'Protected-change';
const SHORTEST_REASON = 15;
/** Without these the rule could be switched off next to the code it judges. */
const OWN_FILES = [
  LIST,
  'config/gates.json',
  'scripts/check-commits.mjs',
  'scripts/gates.mjs',
  'scripts/policy/history.mjs',
  'scripts/policy/protected-files.mjs',
  'tests/protected-files.test.mjs',
  '.github/workflows/check.yml',
];

/** `**` crosses folders, `*` does not; everything else is literal, a leading dot included. */
function matcher(pattern) {
  const source = pattern
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) =>
      part === '**/'
        ? '(?:.*/)?'
        : part === '**'
          ? '.*'
          : part === '*'
            ? '[^/]*'
            : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  const expression = new RegExp(`^${source}$`);
  return (path) => expression.test(path);
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTexts = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);
const isCommit = (value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The parts of the list in the order in which they claim a path; the rest is product code. */
export function readList(config) {
  const groups = (kind) =>
    config[kind].map((group) => ({
      kind,
      name: group.name,
      what: group.what,
      patterns: group.paths.map((pattern) => ({ pattern, matches: matcher(pattern) })),
    }));
  const claims = [
    ...groups('separate'),
    ...groups('explained'),
    {
      kind: 'neutral',
      name: 'neutral',
      patterns: config.neutral.map((pattern) => ({ pattern, matches: matcher(pattern) })),
    },
  ];
  const known = new Map();
  /** An unlisted path is product code, so a new folder is under the rule from its first commit. */
  const classify = (path) => {
    if (!known.has(path)) {
      const claim = claims.find((c) => c.patterns.some((p) => p.matches(path)));
      known.set(path, claim ?? { kind: 'product', name: 'product' });
    }
    return known.get(path);
  };
  return { claims, classify };
}

/** Mistakes in the list itself: its shape, patterns that protect nothing, its own protection. */
export function inspectList(config, files) {
  const problem = (reason, fix) => ({ code: 'list-invalid', files: [LIST], reason, fix });
  const shape = [];
  const expect = (correct, reason) => {
    if (!correct) shape.push(problem(reason, `Correct ${LIST}.`));
  };
  expect(isCommit(config.since), 'since must be a full commit id');
  for (const kind of ['separate', 'explained'])
    expect(
      Array.isArray(config[kind]) &&
        config[kind].every((g) => isText(g?.name) && isText(g?.what) && isTexts(g?.paths)),
      `${kind} must list groups with name, what and paths`,
    );
  expect(isTexts(config.neutral), 'neutral must list paths');
  expect(isTexts(config.frozen), 'frozen must list files');
  expect(
    Array.isArray(config.accepted) &&
      config.accepted.every((a) => isCommit(a?.commit) && isText(a?.owner) && isText(a?.reason)),
    'accepted must list full commit ids with owner and reason',
  );
  if (shape.length) return shape;
  const { claims, classify } = readList(config);
  const names = (pattern) => pattern.split('#')[0];
  const stale = claims
    .filter((claim) => claim.kind !== 'neutral')
    .flatMap((claim) => claim.patterns)
    .filter(({ pattern }) => !files.some(matcher(names(pattern))))
    .map(({ pattern }) => pattern);
  const lost = config.frozen.filter((path) => !files.includes(path));
  const open = OWN_FILES.filter((path) => classify(path).kind !== 'separate');
  return [
    ...[...stale, ...lost].map((path) =>
      problem(
        `${path} matches no file, so it protects nothing`,
        'If the file moved, write its new path; if it is gone, remove the line.',
      ),
    ),
    ...open.map((path) =>
      problem(
        `${path} belongs to the check of commits and is no longer listed under separate`,
        'Put it back.',
      ),
    ),
  ];
}

const SPLIT =
  'Make two commits: git reset --soft HEAD~1, git restore --staged <product code>, git commit, then commit the product code.';
const SPLIT_MERGE =
  'The merge resolves conflicts in both. Undo it, bring the protected files to the state of the other side in a commit of their own, and merge again.';
const IN_MAIN = `A commit that is already in main stays there; the owner accepts it with an entry in accepted of ${LIST}.`;

function mixedChange(commit, { classify }) {
  const guarded = commit.changes.filter(({ path }) => classify(path).kind === 'separate');
  const product = commit.changes.filter(({ path }) => classify(path).kind === 'product');
  if (!guarded.length || !product.length) return [];
  const groups = [...new Set(guarded.map(({ path }) => classify(path).what))];
  return [
    {
      code: 'mixed-change',
      files: guarded.map(({ path }) => path),
      with: product.map(({ path }) => path),
      reason: `One commit changes product code and what judges it: ${groups.join('; ')}.`,
      fix: `${commit.parents.length > 1 ? SPLIT_MERGE : SPLIT} ${IN_MAIN}`,
    },
  ];
}

/** The reason given in the message, or null. It may stand on any line of its own. */
export function statedReason(message) {
  const line = new RegExp(`^${REASON_LINE}:[ \\t]*(.*)$`, 'im').exec(message);
  const reason = line?.[1].trim() ?? '';
  return reason.length >= SHORTEST_REASON ? reason : null;
}

function unexplainedChange(commit, { classify }) {
  // A new file adds an expectation and takes none away.
  const changed = commit.changes.filter(
    ({ path, status }) => status !== 'A' && classify(path).kind === 'explained',
  );
  if (!changed.length || statedReason(commit.message) !== null) return [];
  const groups = [...new Set(changed.map(({ path }) => classify(path).what))];
  return [
    {
      code: 'unexplained-change',
      files: changed.map(({ path }) => path),
      reason: `The commit changes ${groups.join('; ')} and does not say why.`,
      fix: `If the change was not intended, fix the code. If it was, add a line to the commit message: "${REASON_LINE}: <what changed and why it is right>" (${SHORTEST_REASON} characters or more).`,
    },
  ];
}

function unreadableMerge(commit) {
  if (commit.parents.length <= 2) return [];
  return [
    {
      code: 'merge-unreadable',
      files: [],
      reason: `A merge of ${commit.parents.length} parents: Git cannot show what the merge itself changed.`,
      fix: 'Merge the branches one after another.',
    },
  ];
}

const COMMIT_RULES = [mixedChange, unexplainedChange, unreadableMerge];

/** Problems of every commit by every rule. */
export function inspectCommits(config, commits) {
  const list = readList(config);
  return commits.flatMap((commit) =>
    COMMIT_RULES.flatMap((rule) => rule(commit, list)).map((problem) => ({
      ...problem,
      commit: commit.id,
      subject: commit.subject,
    })),
  );
}

/** Removes what the owner accepted; an entry that accepts nothing is a problem of its own. */
export function withoutAccepted(problems, accepted) {
  const used = new Set();
  const left = problems.filter(({ commit }) => {
    const entry = accepted.find((a) => a.commit === commit);
    if (entry) used.add(entry);
    return !entry;
  });
  const idle = accepted.filter((entry) => !used.has(entry));
  return [
    ...left,
    ...idle.map((entry) => ({
      code: 'accepted-unused',
      files: [LIST],
      reason: `accepted names ${entry.commit}, and no rule refuses that commit.`,
      fix: 'Remove the entry.',
    })),
  ];
}

/** Entries of a released record that `current` lost or changed; both are JSON text or null. */
export function inspectFrozen(path, released, current) {
  const now = current === null ? {} : JSON.parse(current);
  const changed = Object.entries(JSON.parse(released.text)).flatMap(([name, value]) =>
    now[name] === value ? [] : [`${name} ${name in now ? 'changed' : 'removed'}`],
  );
  if (!changed.length) return [];
  return [
    {
      code: 'released-changed',
      files: [path],
      reason: `Released migrations differ from ${released.from}: ${changed.join(', ')}. Installed databases already ran them, so new and updated installations would diverge.`,
      fix: 'Restore the released migration and its record. Put the change into a new migration with the next version.',
    },
  ];
}

/** What a gate prints: the rule, the place, the reason and the way out of every problem. */
export function describe(problem) {
  const shown = (paths) =>
    paths.length > 6
      ? `${paths.slice(0, 6).join(', ')} and ${plural(paths.length - 6, 'more file')}`
      : paths.join(', ');
  return [
    `${problem.code}${problem.commit ? `: ${problem.commit.slice(0, 12)} ${problem.subject}` : ''}`,
    ...(problem.files.length ? [`  files:   ${shown(problem.files)}`] : []),
    ...(problem.with ? [`  product: ${shown(problem.with)}`] : []),
    `  why:     ${problem.reason}`,
    `  fix:     ${problem.fix}`,
  ].join('\n');
}
