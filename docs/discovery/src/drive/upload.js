/** Upload of files and folders: a check of names first, then a transfer file by file. */
import { createJob, send } from '../shared/jobs.js';
import { toast } from '../shared/overlay.js';
import { passed } from '../shared/demo.js';
import { now, plural } from '../shared/text.js';
import { makeFile, makeFolder, version } from './data.js';
import { persona } from './people.js';
import { TEXTS } from './texts.js';
import { addVersion, FILES, freeName, nodeOf, taken } from './tree.js';

const FROM_NEIGHBOURS = 'Файлы от смежников';

/** What the browser would give after a choice on the computer. */
export const SOURCES = [
  {
    id: 'networks',
    label: 'Папка «Инженерные сети»',
    folder: 'Инженерные сети',
    files: [
      ['Вентиляция.dwg', 32.4],
      ['Водоснабжение.dwg', 24.6],
      ['Отопление.dwg', 28.1],
      ['Электрика.dwg', 36.9],
      ['Узел ввода: вариант 2.pdf', 3.1],
      ['Спецификация оборудования.xlsx', 0.2],
      ['Схема сетей.pdf', 5.4],
    ],
  },
  {
    id: 'files',
    label: 'Два файла от смежников',
    files: [
      ['Ведомость помещений.xlsx', 0.08],
      ['Исходные данные.docx', 0.6],
    ],
  },
  { id: 'empty', label: 'Папка «Фото с площадки»', folder: 'Фото с площадки', files: [] },
];

/** Windows cannot open names with these signs, so they are replaced on the way in. */
const cleaned = (name) => name.replace(/: ?/g, ', ').replace(/[<>"|?*\\/]/g, '_');

export function checkUpload(state, parent, source) {
  const known = source.folder && taken(state, parent, source.folder);
  const target = source.folder ? known?.id : parent;
  const files = source.files.map(([name, mb]) => {
    const clean = cleaned(name);
    return {
      name: clean,
      was: clean === name ? null : name,
      mb,
      clash: target ? taken(state, target, clean) : undefined,
    };
  });
  return {
    files,
    known,
    clashes: files.filter((file) => file.clash),
    renamed: files.filter((file) => file.was),
    mb: files.reduce((sum, file) => sum + file.mb, 0),
  };
}

function receive(state, job, file) {
  const { name: by } = persona(state);
  const clash = taken(state, job.target, file.name);
  const text = TEXTS[file.name] ?? '';
  if (clash && job.policy === 'version') {
    const number = addVersion(clash, { by, mb: file.mb, text, note: 'Загружен поверх' });
    return `Принят. Теперь это версия ${number}`;
  }
  const name = freeName(state, job.target, file.name);
  const first = version(name, 1, { at: now(), by, mb: file.mb, text, note: 'Загружен' });
  state.nodes.push(makeFile(job.target, name, null, [first]));
  if (name !== file.name) return `Принят под именем «${name}»`;
  return file.was ? 'Принят. Двоеточие в имени заменено' : 'Принят';
}

function transmit(app, job) {
  const { state } = app;
  send(app, job, {
    breakAt: job.files.length > 3 ? 2 : undefined,
    cutAt: job.files.length > 3 ? 5 : undefined,
    reason: 'Файл открыт в другой программе. Закройте её и повторите',
    delay: 320,
    accept: (file) => receive(state, job, file),
    finish: (failed) => {
      passed(state, 'upload');
      toast(
        app,
        failed ? 'Загрузка завершена не полностью' : 'Загрузка завершена',
        `Принято: ${plural(job.files.length - failed, FILES)}`,
        { label: 'Показать', run: () => app.go('folder', job.target) },
      );
    },
  });
}

export const resume = (app, job) => app.update(() => transmit(app, job));

export function startUpload(app, parent, source, policy) {
  const { state } = app;
  const { files, known } = checkUpload(state, parent, source);
  const chosen = policy === 'skip' ? files.filter((file) => !file.clash) : files;
  let target = parent;
  if (source.folder) {
    const folder = known ?? makeFolder(parent, source.folder, now(), persona(state).name);
    if (!known) state.nodes.push(folder);
    target = folder.id;
  }
  const job = createJob(app, {
    title: source.folder ?? FROM_NEIGHBOURS,
    owner: state.role,
    by: persona(state).name,
    place: nodeOf(state, parent).name,
    target,
    policy,
    files: chosen.map(({ name, was, mb }) => ({ name, was, mb, state: 'wait' })),
  });
  transmit(app, job);
}
