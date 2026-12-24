// The ceiling on links between owners (ADR 0102, V1). config/coupling.json lists every link that
// exists and their number by kind. The list may only become shorter, so a link cannot be exchanged
// for another unseen; `npm run map` removes what is gone and lowers the numbers.
import { KINDS } from './links.mjs';

export const COUPLING = 'config/coupling.json';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isInteger(value) && value >= 0;
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const keyOf = (link) => `${link.file} ${link.target}`;
const nameOf = (target) => target.split('#')[1] ?? target;

/** How many links of every kind there are. */
export function countKinds(links) {
  return Object.fromEntries(
    KINDS.map((kind) => [kind, links.filter((link) => link.kind === kind).length]),
  );
}

/** The content of config/coupling.json for these links; equal links give equal content. */
export function listLinks(links, ceiling = countKinds(links)) {
  const byFile = new Map();
  for (const { file, target } of links) byFile.set(file, [...(byFile.get(file) ?? []), target]);
  return {
    ceiling,
    links: Object.fromEntries(
      [...byFile]
        .sort(([a], [b]) => compare(a, b))
        .map(([file, targets]) => [file, targets.sort(compare)]),
    ),
  };
}

function shapeProblem(config) {
  const { ceiling, links } = isRecord(config) ? config : {};
  if (!isRecord(ceiling) || Object.keys(ceiling).join() !== KINDS.join())
    return `ceiling must give a number for ${KINDS.join(', ')}, in this order`;
  if (!Object.values(ceiling).every(isCount)) return 'the numbers of ceiling must be 0 or more';
  const valid = (targets) =>
    Array.isArray(targets) &&
    targets.every((target) => typeof target === 'string') &&
    new Set(targets).size === targets.length;
  if (!isRecord(links) || !Object.values(links).every(valid))
    return 'links must list the targets of every file, each once';
  return null;
}

/** What `config` lists and the code no longer has, and what the code has and `config` does not. */
function difference(config, links) {
  const listed = Object.entries(config.links).flatMap(([file, targets]) =>
    targets.map((target) => ({ file, target })),
  );
  const known = new Set(listed.map(keyOf));
  const present = new Set(links.map(keyOf));
  return {
    added: links.filter((link) => !known.has(keyOf(link))),
    gone: listed.filter((link) => !present.has(keyOf(link))),
  };
}

const WHY = {
  code: (from, to) =>
    `${from} has to work on a server without ${to} (ADR 0102), so the number of these links only goes down.`,
  table: (from, to) =>
    `The table belongs to ${to}. ${from} has to work on a server without it (ADR 0102).`,
};

/** The ways out, by what the link is made of. */
function fixOf({ file, target, kind, declared }, from, to) {
  const name = nameOf(target);
  const source = target.split('#')[0];
  if (kind === 'types' && declared)
    return `Import ${name} from the file that declares it: ${declared}.`;
  if (kind === 'types')
    return `${name} belongs to ${from} but still lives in a file of ${to}. Move it to a file of ${from} and let ${source} export it from there, so that nothing else changes; then import it from the new file.`;
  if (kind === 'tables')
    return `Query the table in a file of ${to} and pass the result through a port, or keep what ${from} needs in a table of ${from}.`;
  if (kind === 'migrations')
    return `Released migrations do not change. Put the new migration of the table into a file of ${to}.`;
  if (kind === 'wiring')
    return `Connect ${name} in a file of ${to} that ${file} already starts, so that ${from} knows one entrance and not every part.`;
  return `Do this in a file of ${to}, or declare a port in ${from} and implement it in ${to}. If the file of ${from} is really about ${to}, or ${name} is shared, correct the owner in config/ownership.json.`;
}

const EXCEPTION = `If the link has to stay, for example one entrance in place of several, the owner of the repository decides: add it to links in ${COUPLING} by hand, in a commit of its own.`;

function newLink(link, ownership) {
  const from = ownership.owner(link.file);
  const [path] = link.target.split('#');
  const isTable = !link.target.includes('#');
  const owners = isTable ? (ownership.tables.get(path) ?? []) : [ownership.owner(path)];
  // A name of Registry in a file of Core: the file says nothing about the owner of the link.
  const named = isTable ? null : ownership.nameOwner(path, nameOf(link.target));
  const to = owners.includes(from) ? named : owners.join(' and ');
  return {
    code: 'new-link',
    file: link.file,
    line: link.line,
    target: link.target,
    kind: link.kind,
    from,
    to,
    reason: (isTable ? WHY.table : WHY.code)(from, to),
    fix: `${fixOf(link, from, to)} ${EXCEPTION}`,
  };
}

/** Refusals of the gate: links that are new, links that are gone and numbers that are not true. */
export function inspectCoupling(config, links, ownership) {
  const invalid = shapeProblem(config);
  if (invalid)
    return [
      { code: 'coupling-invalid', file: COUPLING, reason: invalid, fix: 'Correct the file.' },
    ];
  const { added, gone } = difference(config, links);
  const lower = 'Run npm run map and commit the result, so that they cannot come back.';
  const problems = added.map((link) => newLink(link, ownership));
  if (gone.length)
    problems.push({
      code: 'gone-link',
      file: COUPLING,
      reason: `The code no longer has these links: ${gone.map(({ file, target }) => `${file} -> ${target}`).join('; ')}.`,
      fix: lower,
    });
  // While the lists differ, so do the numbers; saying it twice would only hide the reason.
  if (problems.length) return problems;
  const counts = countKinds(links);
  const wrong = KINDS.filter((kind) => counts[kind] !== config.ceiling[kind]);
  if (wrong.length)
    problems.push({
      code: 'ceiling',
      file: COUPLING,
      reason: `ceiling is not the number of links: ${wrong.map((kind) => `${kind} ${config.ceiling[kind]}, in the code ${counts[kind]}`).join('; ')}.`,
      fix: wrong.every((kind) => counts[kind] < config.ceiling[kind])
        ? lower
        : `Fewer links are lowered by npm run map. More links are a decision of the owner of the repository: write the number by hand.`,
    });
  return problems;
}

/**
 * New links that are old ones after a file was renamed or split: the same target from another
 * file, or the same name used by the same file. Each old link answers for one new link.
 */
function withoutMoved(added, gone) {
  const left = [...gone];
  return added.filter((link) => {
    const index = left.findIndex(
      (old) =>
        old.target === link.target ||
        (old.file === link.file && nameOf(old.target) === nameOf(link.target)),
    );
    if (index !== -1) left.splice(index, 1);
    return index === -1;
  });
}

/**
 * The next config/coupling.json: without what is gone, with what only moved. Anything that would
 * raise the ceiling is refused, so the command cannot be used to accept a new link.
 */
export function lowerCeiling(config, links, ownership) {
  const invalid = shapeProblem(config);
  if (invalid) return { problems: inspectCoupling(config, links, ownership), config: null };
  const { added, gone } = difference(config, links);
  const fresh = withoutMoved(added, gone);
  if (fresh.length)
    return { problems: fresh.map((link) => newLink(link, ownership)), config: null };
  const counts = countKinds(links);
  if (KINDS.some((kind) => counts[kind] > config.ceiling[kind]))
    return { problems: inspectCoupling(listLinks(links, config.ceiling), links), config: null };
  return { problems: [], config: listLinks(links) };
}

/** What a gate prints: the rule, the place, the reason and the way out of a refusal. */
export function describeCoupling(problem) {
  const place = problem.line ? `${problem.file}:${problem.line}` : problem.file;
  const where = problem.target ? `${place} -> ${problem.target}` : place;
  return [
    `${problem.code}: ${where}`,
    ...(problem.kind ? [`  owners:  ${problem.from} -> ${problem.to} (${problem.kind})`] : []),
    `  why:     ${problem.reason}`,
    `  fix:     ${problem.fix}`,
  ].join('\n');
}
