/** Import and export as they look to a person: file by file, with a break and a retry. */
import { createJob, send } from '../shared/jobs.js';
import { toast } from '../shared/overlay.js';
import { fakeHash, now, plural } from '../shared/text.js';
import { passed } from '../shared/demo.js';
import { ceramicFiles } from './data.js';
import { persona } from './people.js';

export const SHOTS = ['снимок', 'снимка', 'снимков'];
export const ORIGINALS = ['оригинал', 'оригинала', 'оригиналов'];

export const FOLDERS = [
  { id: 'ceramics', name: 'Керамика, осенний каталог', files: 20 },
  { id: 'empty', name: 'Новая папка', files: 0 },
];

/** Where the link breaks and which file is cut short, once each. */
const BREAK_AT = 8;
const CUT_FILE = 15;

export function checkFolder(state, library, folder) {
  if (folder !== 'ceramics') return { total: 0, fresh: [], known: 0, mb: 0 };
  const files = ceramicFiles(library);
  const names = new Set(
    state.photos.filter((photo) => photo.library === library).map((photo) => photo.name),
  );
  const fresh = files.filter((file) => !names.has(file.name));
  const mb = fresh.reduce((sum, file) => sum + file.versions[0].mb, 0);
  return { total: files.length, fresh, known: files.length - fresh.length, mb };
}

function receive(app, photo) {
  const ready = photo.preview === 'ready';
  photo.preview = ready ? 'preparing' : photo.preview;
  photo.added = now();
  app.state.photos.push(photo);
  if (ready) setTimeout(() => app.update(() => (photo.preview = 'ready')), 900);
}

function importAll(app, job) {
  send(app, job, {
    breakAt: BREAK_AT,
    cutAt: CUT_FILE,
    reason: 'Файл изменился во время передачи, поэтому не принят',
    accept: ({ photo }) => {
      receive(app, photo);
      return photo.format === 'TIFF' ? 'Принят. Превью для TIFF нет' : 'Принят';
    },
    finish: (failed) => {
      passed(app.state, 'import');
      toast(
        app,
        failed ? 'Импорт завершён не полностью' : 'Импорт завершён',
        `Принято: ${plural(job.files.length - failed, SHOTS)}`,
        { label: 'Показать', run: () => app.go('library', job.library, 'photos') },
      );
    },
  });
}

export function startImport(app, library, files, title) {
  const job = createJob(app, {
    kind: 'import',
    library,
    title,
    by: persona(app.state).name,
    files: files.map((photo) => ({
      photo,
      name: photo.name,
      mb: photo.versions[0].mb,
      state: 'wait',
    })),
  });
  importAll(app, job);
}

export const resume = (app, job) => app.update(() => importAll(app, job));

export function startExport(app, library, title, files) {
  const job = createJob(app, {
    kind: 'export',
    library,
    title,
    by: persona(app.state).name,
    files: files.map((file) => ({ ...file, state: 'wait' })),
  });
  send(app, job, {
    accept: () => 'Готов',
    finish: () => {
      passed(app.state, 'export');
      toast(app, 'Выгрузка готова', `${plural(files.length, ORIGINALS)} и опись`);
    },
  });
}

/** A processed file comes back as the next version of the same photo. */
export function addVersion(app, photo) {
  app.update((state) => {
    const number = photo.versions.length + 1;
    photo.versions.push({
      number,
      look: number % 2 ? 'cool' : 'warm',
      at: now(),
      by: persona(state).name,
      mb: Math.round(photo.versions[0].mb * 10.7) / 10,
      hash: fakeHash(`${photo.name} v${number}`),
      note: 'Загружена обработка',
    });
    photo.current = number;
    state.shown = number;
  });
  toast(app, `Версия ${photo.current} загружена`, 'Прежнее решение к ней не относится');
}
