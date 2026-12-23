// Architecture decisions as data: the YAML header of every docs/adr/NNNN-name.md, the rules the
// headers keep, and DECISIONS.md, the list made of them (`npm run adr`). What the fields mean is
// written in docs/adr/README.md.
import { readdirSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

export const FOLDER = 'docs/adr';
export const LIST = 'DECISIONS.md';
const TEMPLATE = '0000-template.md';
const OTHER_FILES = [TEMPLATE, 'README.md', LIST];
const STATUSES = ['proposed', 'accepted', 'superseded'];
const IMPLEMENTED = ['full', 'partial', 'none'];
const REQUIRED = ['id', 'status', 'date', 'owner', 'affects', 'supersedes', 'implemented'];
const OPTIONAL = ['superseded_by'];
const UNKNOWN = 'unknown';
/** The last decision written before the header existed: only up to it may a value be unknown. */
const LAST_BEFORE_HEADERS = '0103';

/** The YAML header of a document and the text after it; `header` is null without one. */
export function splitHeader(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return { header: null, body: text };
  return { header: match[1], body: text.slice(match[0].length).replace(/^(?:[ \t]*\r?\n)+/, '') };
}

const isNumber = (value) => typeof value === 'string' && /^\d{4}$/.test(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
};
const isLink = (value) =>
  isNumber(value) ||
  (value !== null &&
    typeof value === 'object' &&
    Object.keys(value).sort().join() === 'id,part' &&
    isNumber(value.id) &&
    isText(value.part));
const linkId = (link) => (typeof link === 'string' ? link : link.id);
const repeated = (values) => values.filter((value, index) => values.indexOf(value) !== index);

function affectsProblems(header, exists) {
  const paths = header.affects;
  if (!Array.isArray(paths) || !paths.every(isText))
    return ['affects must list paths of the repository'];
  if (!paths.length && header.implemented !== 'none')
    return ['affects may be empty only when implemented is none'];
  return [
    ...repeated(paths).map((path) => `affects repeats ${path}`),
    ...paths.filter((path) => !exists(path)).map((path) => `affects names a missing path: ${path}`),
  ];
}

function linkListProblems(field, values, valid) {
  if (!Array.isArray(values) || !values.every(valid))
    return [`${field} must list decision numbers in quotes, such as '0045'`];
  return repeated(values.map(linkId)).map((id) => `${field} repeats ${id}`);
}

function fieldProblems(number, header, exists) {
  const known = [...REQUIRED, ...OPTIONAL];
  const shape = [
    ...REQUIRED.filter((field) => !(field in header)).map((field) => `no field ${field}`),
    ...Object.keys(header)
      .filter((field) => !known.includes(field))
      .map((field) => `unknown field ${field}`),
  ];
  if (shape.length) return shape;
  const problems = [];
  // A gap in the history is said openly; a new decision has no reason for one.
  const checked = (field, check) => {
    if (header[field] !== UNKNOWN) problems.push(...check());
    else if (number > LAST_BEFORE_HEADERS)
      problems.push(`${field} is unknown; only decisions up to ${LAST_BEFORE_HEADERS} may say so`);
  };
  const expect = (correct, message) => (correct ? [] : [message]);
  problems.push(
    ...expect(header.id === number, `id must be '${number}', as in the file name`),
    ...expect(STATUSES.includes(header.status), `status must be one of ${STATUSES.join(', ')}`),
  );
  checked('date', () => expect(isDate(header.date), 'date must be a day as YYYY-MM-DD'));
  checked('owner', () => expect(isText(header.owner), 'owner must be a name'));
  checked('affects', () => affectsProblems(header, exists));
  checked('implemented', () =>
    expect(
      IMPLEMENTED.includes(header.implemented),
      `implemented must be one of ${IMPLEMENTED.join(', ')}`,
    ),
  );
  problems.push(...linkListProblems('supersedes', header.supersedes, isLink));
  if ('superseded_by' in header)
    problems.push(...linkListProblems('superseded_by', header.superseded_by, isNumber));
  return problems;
}

function readDecision({ file, text }, exists) {
  const number = file.slice(0, 4);
  const { header: yaml, body } = splitHeader(text);
  const failed = (...problems) => ({ problems: problems.map((p) => `${FOLDER}/${file}: ${p}`) });
  if (yaml === null) return failed('no header; copy the fields from 0000-template.md');
  let header;
  try {
    header = parse(yaml);
  } catch (error) {
    return failed(`the header is not valid YAML: ${error.message.split('\n')[0]}`);
  }
  if (header === null || typeof header !== 'object' || Array.isArray(header))
    return failed('the header must consist of fields');
  const problems = fieldProblems(number, header, exists);
  const heading = /^# (.+)$/m.exec(body)?.[1];
  if (!heading) problems.push('no title');
  if (problems.length) return failed(...problems);
  const title = heading.replace(/^(?:ADR )?\d{4}\s*[.:—-]\s*/, '').trim();
  return {
    problems: [],
    decision: {
      ...header,
      file,
      title: title.replace(/^[а-яё]/, (letter) => letter.toUpperCase()),
      supersedes: header.supersedes.map((link) =>
        typeof link === 'string' ? { id: link, part: null } : link,
      ),
      superseded_by: header.superseded_by ?? [],
    },
  };
}

/** Both ends of every replacement, and statuses that agree with them. */
function linkProblems(decisions) {
  const byId = new Map(decisions.map((decision) => [decision.id, decision]));
  const problems = [];
  for (const decision of decisions) {
    const say = (problem) => problems.push(`${FOLDER}/${decision.file}: ${problem}`);
    for (const { id, part } of decision.supersedes) {
      const target = byId.get(id);
      if (!target) say(`supersedes ${id}, which does not exist`);
      // Also keeps a decision from replacing itself and two from replacing each other.
      else if (id >= decision.id) say(`supersedes ${id}, which is not an earlier decision`);
      else if (!target.superseded_by.includes(decision.id))
        say(`supersedes ${id}, but ${target.file} does not name '${decision.id}' in superseded_by`);
      else if (part === null && decision.status !== 'proposed' && target.status !== 'superseded')
        say(
          `supersedes ${id} as a whole, but ${target.file} is ${target.status}; make it superseded or name the replaced part`,
        );
    }
    for (const id of decision.superseded_by) {
      const source = byId.get(id);
      if (!source) say(`superseded_by ${id}, which does not exist`);
      else if (!source.supersedes.some((link) => link.id === decision.id))
        say(`superseded_by ${id}, but ${source.file} does not name '${decision.id}' in supersedes`);
    }
    // A proposal replaces nothing until it is accepted.
    const replaced = decision.superseded_by.some((id) => byId.get(id)?.status !== 'proposed');
    if (decision.status === 'superseded' && !replaced)
      say('status is superseded, but superseded_by names no accepted decision');
  }
  return problems;
}

/** Reads the decisions among `documents` ({ file, text }); `exists` answers for a repository path. */
export function inspectDecisions(documents, exists) {
  const problems = [];
  const decisions = [];
  const files = new Map();
  for (const document of documents) {
    const { file } = document;
    if (OTHER_FILES.includes(file)) continue;
    if (!/^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(file)) {
      problems.push(`${FOLDER}/${file}: a decision is named NNNN-short-name.md`);
      continue;
    }
    const number = file.slice(0, 4);
    if (files.has(number))
      problems.push(`${FOLDER}/${file}: number ${number} is taken by ${files.get(number)}`);
    files.set(number, file);
    const read = readDecision(document, exists);
    problems.push(...read.problems);
    if (read.decision) decisions.push(read.decision);
  }
  decisions.sort((a, b) => a.id.localeCompare(b.id));
  // Links are compared only between complete headers: one error would otherwise read as many.
  if (!problems.length) problems.push(...linkProblems(decisions));
  return { decisions, problems };
}

const inCode = (decision) => decision.implemented !== 'none';
const STATE = { partial: 'в коде частично', none: 'кода нет', unknown: 'наличие кода неизвестно' };

function replacements(decision, byId) {
  const parts = decision.superseded_by.map((id) => {
    const source = byId.get(id);
    const { part } = source.supersedes.find((link) => link.id === decision.id);
    return { proposed: source.status === 'proposed', text: part ? `${id} (${part})` : id };
  });
  const join = (proposed) =>
    parts.flatMap((p) => (p.proposed === proposed ? [p.text] : [])).join(', ');
  const verb = decision.status === 'superseded' ? 'заменено' : 'частично заменено';
  return [
    ...(join(false) ? [`${verb}: ${join(false)}`] : []),
    ...(join(true) ? [`предложена замена: ${join(true)}`] : []),
  ];
}

function line(decision, byId, showState = true) {
  const notes = [
    ...(showState && STATE[decision.implemented] ? [STATE[decision.implemented]] : []),
    ...replacements(decision, byId),
  ];
  const suffix = notes.length ? ` — ${notes.join('; ')}` : '';
  return `- [${decision.id}](${decision.file}) ${decision.title}${suffix}`;
}

function byPart(current) {
  const parts = new Map();
  for (const decision of current)
    for (const path of decision.affects === UNKNOWN ? [] : decision.affects)
      parts.set(path, [...(parts.get(path) ?? []), decision]);
  return [...parts]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, decisions]) => {
      const numbers = (status) =>
        decisions.flatMap((d) => (d.status === status ? [d.id] : [])).join(', ');
      const proposed = numbers('proposed');
      const groups = [numbers('accepted'), proposed && `не приняты ${proposed}`].filter(Boolean);
      return `- \`${path}\`: ${groups.join('; ')}`;
    });
}

/** The text of DECISIONS.md. It depends on the headers only, so equal headers give equal bytes. */
export function renderDecisions(decisions) {
  const byId = new Map(decisions.map((decision) => [decision.id, decision]));
  const accepted = decisions.filter((d) => d.status === 'accepted');
  const proposed = decisions.filter((d) => d.status === 'proposed');
  const superseded = decisions.filter((d) => d.status === 'superseded');
  const unknown = ['date', 'owner', 'affects', 'implemented'].flatMap((field) => {
    const ids = decisions.flatMap((d) => (d[field] === UNKNOWN ? [d.id] : []));
    return ids.length ? [`- \`${field}\`: ${ids.join(', ')}`] : [];
  });
  const section = (title, intro, lines) =>
    lines.length ? [`## ${title}`, '', intro, '', ...lines, ''] : [];
  return [
    '# Действующие решения',
    '',
    'Список создаёт `npm run adr` из заголовков ADR. Не правьте его руками: гейт `policy` сверяет его с заголовками. Что значат поля, написано в [правилах ADR](README.md).',
    '',
    ...section(
      'По частям кода',
      'Найдите здесь каталог, который меняете, и откройте решения по номерам: с номера начинается имя файла. Строка верхнего каталога относится и ко всем вложенным. Предложений без кода здесь нет.',
      byPart([...accepted, ...proposed.filter(inCode)]),
    ),
    ...section(
      'Действуют',
      'Приняты и обязательны.',
      accepted.map((d) => line(d, byId)),
    ),
    ...section(
      'В коде, но не приняты',
      'Код так уже работает, поэтому учитывайте эти решения. Принятие владелец ещё не записал, остальная часть текста — план.',
      proposed.filter(inCode).map((d) => line(d, byId)),
    ),
    ...section(
      'Только предложены',
      'Кода нет. Это планы, а не правила.',
      proposed.filter((d) => !inCode(d)).map((d) => line(d, byId, false)),
    ),
    ...section(
      'Заменены',
      'Не применяйте: читайте решение, которое указано как замена.',
      superseded.map((d) => line(d, byId, false)),
    ),
    ...section(
      'Неизвестные поля',
      'Значения нет ни в тексте, ни в истории Git, ни в коде.',
      unknown,
    ),
  ].join('\n');
}

/** Exact spelling: Windows would accept `apps/API`, the Linux lanes of CI would not. */
export function repositoryPaths(root) {
  const folders = new Map();
  const names = (folder) => {
    if (!folders.has(folder)) {
      let entries = [];
      try {
        entries = readdirSync(folder);
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      }
      folders.set(folder, new Set(entries));
    }
    return folders.get(folder);
  };
  // `..`, `.` and an empty part are in no listing, so a path cannot leave the repository.
  return (path) => {
    let folder = resolve(root);
    for (const part of path.split('/')) {
      if (!names(folder).has(part)) return false;
      folder = join(folder, part);
    }
    return true;
  };
}

/** The decisions of a repository: the problems of their headers and the list they give. */
export async function readDecisions(root, exists = repositoryPaths(root)) {
  const folder = resolve(root, FOLDER);
  const documents = [];
  for (const file of (await readdir(folder)).sort())
    documents.push({ file, text: await readFile(join(folder, file), 'utf8') });
  const { decisions, problems } = inspectDecisions(documents, exists);
  const current = documents.find((document) => document.file === LIST)?.text ?? null;
  return { problems, current, list: problems.length ? null : renderDecisions(decisions) };
}

/** The check of the `policy` gate: headers by the rules and a list that is up to date. */
export async function checkDecisions(root, exists) {
  const { problems, current, list } = await readDecisions(root, exists);
  if (list !== null && current?.replaceAll('\r\n', '\n') !== list)
    problems.push(`${FOLDER}/${LIST}: out of date; run npm run adr`);
  return problems;
}
