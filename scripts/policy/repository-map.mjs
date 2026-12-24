// docs/REPOSITORY_MAP.md, the first part of the map of the repository (ADR 0103): who owns what
// and how far Core still depends on Registry. It is made of config/ownership.json and
// config/coupling.json only, so it changes together with them and with nothing else.
import { assemblyFile } from './assembly.mjs';
import { KINDS } from './links.mjs';

export const MAP = 'docs/REPOSITORY_MAP.md';
const SHOWN = 12;

const KIND_TEXT = {
  types: 'Имена ядра, которые лежат в файлах Registry или берутся через них',
  wiring: 'Подключение маршрутов, служб, команд, страниц и миграций',
  logic: 'Логика: остальной код ядра пользуется кодом Registry',
  tables: 'Таблицы Registry в запросах и списках ядра',
  migrations: 'Таблицы Registry в выпущенных миграциях. Не уменьшится: миграции не меняются',
};

const code = (text) => `\`${text}\``;
const codes = (list) => list.map(code).join(', ');
const cell = (text) => String(text).replaceAll('|', '\\|');

/** A table padded the way Prettier pads it, so that formatting never changes the page. */
function table(head, rows, numeric = []) {
  const lines = [head, ...rows].map((row) => row.map(cell));
  const width = head.map((_, index) => Math.max(3, ...lines.map((row) => row[index].length)));
  const pad = (text, index) =>
    numeric.includes(index) ? text.padStart(width[index]) : text.padEnd(width[index]);
  const rule = width.map((size, index) =>
    numeric.includes(index) ? `${'-'.repeat(size - 1)}:` : '-'.repeat(size),
  );
  const [first, ...rest] = lines.map((row) => `| ${row.map(pad).join(' | ')} |`);
  return [first, `| ${rule.join(' | ')} |`, ...rest];
}

/** The largest groups first; equal ones by name, so the order never depends on the input. */
function largest(counts) {
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .slice(0, SHOWN)
    .map(([name, count]) => [code(name), count]);
}

const section = (title, lines) => (lines.length ? [title, '', ...lines, ''] : []);

/** Folders of one owner in one line, then every folder that owners share. */
function folderLines(folders, owners) {
  const rules = Object.entries(folders);
  const whole = Object.keys(owners).flatMap((owner) => {
    const list = rules.flatMap(([folder, rule]) => (rule === owner ? [folder] : []));
    return list.length ? [`- ${owner}: ${codes(list)}`] : [];
  });
  const shared = rules.flatMap(([folder, rule]) => {
    if (typeof rule === 'string') return [];
    // The owner with the most patterns is the background; naming the others is enough to read.
    const [[main], ...others] = Object.entries(rule).sort(([, a], [, b]) => b.length - a.length);
    const parts = others.map(([owner, patterns]) => `${owner} — ${codes(patterns)}`);
    return [`- ${code(folder)}: ${[...parts, `остальное ${main}`].join('; ')}`];
  });
  return [...whole, ...shared];
}

function assemblyLines(assembly) {
  const lines = Object.entries(assembly).map(
    ([process, importer]) =>
      `- ${code(assemblyFile(process))} импортирует только ${code(importer)}`,
  );
  if (!lines.length) return [];
  const text =
    'Файл сборки перечисляет приложения процесса: по одному входу на приложение, и больше в нём ничего нет. Его ссылки на приложения связями не считаются. Здесь все места, где такой файл разрешён, даже если его ещё нет.';
  return [text, '', ...lines];
}

function linkSection({ ceiling, links }) {
  const files = new Map(Object.entries(links).map(([file, targets]) => [file, targets.length]));
  const targets = new Map();
  for (const target of Object.values(links).flat())
    targets.set(target, (targets.get(target) ?? 0) + 1);
  const total = Object.values(ceiling).reduce((sum, count) => sum + count, 0);
  return [
    '## Связи ядра с Registry',
    '',
    `Связь — это файл ядра и одно имя или одна таблица Registry, на которые он ссылается. Сейчас их ${total}, файлов с ними ${files.size}. Новая связь не проходит гейт. Когда связь уходит, потолок опускается. Полный список — в ${code('config/coupling.json')}.`,
    '',
    ...table(
      ['Вид', 'Что это', 'Связей'],
      KINDS.map((kind) => [code(kind), KIND_TEXT[kind], ceiling[kind]]),
      [2],
    ),
    '',
    '**Больше всего связей у файлов:**',
    '',
    ...table(['Файл', 'Связей'], largest(files), [1]),
    '',
    '**Чаще всего ядру нужны:**',
    '',
    ...table(['Имя или таблица', 'Файлов ядра'], largest(targets), [1]),
    '',
  ];
}

/** The text of the page. Equal data gives equal bytes. */
export function renderMap(ownership, coupling) {
  const { owners, folders, exceptions, names, tables, sharedTables, assembly } = ownership;
  return [
    '# Карта репозитория',
    '',
    `Кому принадлежит код и насколько ядро ещё зависит от Registry. Страницу создаёт ${code('npm run map')} из ${code('config/ownership.json')} и ${code('config/coupling.json')}. Не правьте её руками: гейт ${code('policy')} сверяет её с данными. Как определить владельца и что делать с отказом, написано в [гейтах](ENGINEERING_GATES.md#владельцы-и-связи). Решения по каталогам — в [списке ADR](adr/DECISIONS.md).`,
    '',
    '## Владельцы',
    '',
    ...Object.entries(owners).map(
      ([name, { what, uses }]) =>
        `- **${name}.** ${what}. ${uses.length ? `Может ссылаться на ${codes(uses)}` : 'Ни на кого не ссылается'}`,
    ),
    '',
    '## Каталоги',
    '',
    'Действует правило ближайшего каталога: у вложенного может быть своё. Звёздочка заменяет любую часть имени.',
    '',
    ...folderLines(folders, owners),
    '',
    ...section(
      '**Исключения из правила каталога:**',
      exceptions.map(({ path, owner, reason }) => `- ${code(path)}: ${owner}. ${reason}`),
    ),
    ...section(
      '**Имена, у которых владелец не тот, что у файла.** Их место — в файле своего владельца:',
      names.map(
        ({ file, owner, names: list, reason }) =>
          `- ${code(file)}, ${owner}: ${codes(list)}. ${reason}`,
      ),
    ),
    '## Таблицы',
    '',
    ...Object.entries(tables).map(([owner, patterns]) => `- ${owner}: ${codes(patterns)}`),
    ...sharedTables.map(
      ({ table: name, owners: list, reason }) => `- ${list.join(' и ')}: ${code(name)}. ${reason}`,
    ),
    '',
    ...section('## Файлы сборки', assemblyLines(assembly)),
    ...linkSection(coupling),
  ].join('\n');
}
