/** Dialogs of the library. Each checks what it needs and says what will happen. */
import { h, icon } from '../shared/dom.js';
import { now, plural, size } from '../shared/text.js';
import { button, cancel, closeDialog, dialogFrame, edit, toast } from '../shared/overlay.js';
import { choice, facts, field, select } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { albumsOf, holders, manifest, members, photoOf, toAlbum } from './library.js';
import { grantDialog, keysDialog, revokeDialog } from './dialogs-access.js';
import { persona } from './people.js';
import { checkFolder, FOLDERS, ORIGINALS, SHOTS, startExport, startImport } from './transfer.js';

const input = (app, name, rest) =>
  h('input', {
    class: 'pa-input pa-input--text',
    value: app.state.dialog[name],
    onInput: (event) => edit(app, (dialog) => (dialog[name] = event.target.value)),
    ...rest,
  });

let created = 0;

function libraryDialog(app) {
  const { name, curator } = app.state.dialog;
  const create = () => {
    const id = `library-${++created}`;
    app.update((state) => {
      state.mode = 'normal';
      state.libraries.push({ id, name: name.trim(), created: now() });
      const owner = { library: id, who: persona(state).name, kind: 'Сотрудник', role: 'owner' };
      const helper = { library: id, who: curator, kind: 'Сотрудник', role: 'curator' };
      state.grants.push(owner);
      if (curator !== 'none') state.grants.push({ ...helper, originals: true, export: true });
      passed(state, 'library');
    });
    closeDialog(app);
    app.go('library', id, 'photos');
    toast(app, `Библиотека «${name.trim()}» создана`);
  };
  return dialogFrame(app, {
    title: 'Новая библиотека',
    body: h('form', { class: 'stack', id: 'library-form', onSubmit: submit(create) }, [
      field(
        'Название',
        input(app, 'name', {
          required: true,
          placeholder: 'Например, Осенний каталог',
          autofocus: true,
        }),
      ),
      field(
        'Кто ведёт библиотеку',
        select(
          'Кто ведёт библиотеку',
          [
            ['Вера Лис', 'Вера Лис'],
            ['Павел Ким', 'Павел Ким'],
            ['none', 'Пока никто'],
          ],
          curator,
          (value) => edit(app, (dialog) => (dialog.curator = value)),
        ),
        'Куратор сможет импортировать, отбирать, открывать оригиналы и выгружать их. Остальные ничего не увидят, пока вы не выдадите доступ.',
      ),
    ]),
    actions: [cancel(app), submitButton('Создать библиотеку', 'library-form', !name.trim())],
  });
}

const submit = (action) => (event) => {
  event.preventDefault();
  action();
};
const submitButton = (label, form, disabled) =>
  h('button', { type: 'submit', form, class: 'pa-btn pa-btn--primary', disabled }, label);

function importDialog(app, library) {
  const { folder = 'ceramics' } = app.state.dialog;
  const check = checkFolder(app.state, library.id, folder);
  const title = FOLDERS.find((item) => item.id === folder).name;
  const raw = check.fresh.filter((photo) => photo.format === 'RAW').length;
  const start = () => {
    closeDialog(app);
    startImport(app, library.id, check.fresh, title);
    app.go('library', library.id, 'transfers');
  };
  return dialogFrame(app, {
    title: `Импорт в библиотеку «${library.name}»`,
    body: [
      h(
        'p',
        { class: 'demo-aside' },
        'В макете папка выбирается из списка. В продукте откроется выбор папки на компьютере.',
      ),
      h(
        'div',
        { class: 'stack', role: 'radiogroup', 'aria-label': 'Папка' },
        FOLDERS.map((item) =>
          choice('radio', {
            name: 'folder',
            label: item.name,
            checked: item.id === folder,
            onChange: () => app.update((state) => (state.dialog.folder = item.id)),
          }),
        ),
      ),
      check.fresh.length
        ? facts([
            ['Объём', `${plural(check.fresh.length, SHOTS)}, ${size(check.mb)}`],
            ['Форматы', `RAW: ${raw}, TIFF: ${check.fresh.length - raw}`],
            ['Превью', `Возьмём готовое из RAW. У TIFF превью не будет, сам файл доступен`],
            check.known && ['Уже есть', `${check.known}, повторно не загружаются`],
            ['Место', 'Хватит: свободно 1,2 ТБ'],
          ])
        : h(
            'p',
            { class: 'pa-help pa-help--warn', role: 'status' },
            check.known
              ? `Все ${plural(check.known, SHOTS)} из этой папки уже в библиотеке.`
              : 'В папке нет файлов. Выберите другую.',
          ),
      h(
        'p',
        null,
        'Файлы в исходной папке не меняются. Если связь оборвётся, импорт продолжится с того же места.',
      ),
    ],
    actions: [
      cancel(app),
      button(
        check.fresh.length ? `Импортировать ${plural(check.fresh.length, SHOTS)}` : 'Импортировать',
        start,
        {
          look: 'primary',
          disabled: !check.fresh.length,
        },
      ),
    ],
  });
}

function albumDialog(app, library) {
  const { name, ids = [] } = app.state.dialog;
  const create = () => {
    const id = `album-${++created}`;
    app.update((state) => {
      const { note } = state.dialog;
      state.albums.push({
        id,
        library: library.id,
        name: name.trim(),
        note: note.trim(),
        items: [],
      });
      if (ids.length) toAlbum(state, id, ids);
      state.selected.clear();
    });
    closeDialog(app);
    app.go('library', library.id, 'albums', id);
    toast(app, `Подборка «${name.trim()}» создана`, ids.length ? plural(ids.length, SHOTS) : '');
  };
  return dialogFrame(app, {
    title: 'Новая подборка',
    body: h('form', { class: 'stack', id: 'album-form', onSubmit: submit(create) }, [
      field(
        'Название',
        input(app, 'name', {
          required: true,
          placeholder: 'Например, Разворот каталога',
          autofocus: true,
        }),
      ),
      field('Для чего', input(app, 'note', { placeholder: 'Необязательно' })),
      ids.length ? h('p', null, `Сразу добавим ${plural(ids.length, SHOTS)}.`) : null,
    ]),
    actions: [cancel(app), submitButton('Создать подборку', 'album-form', !name.trim())],
  });
}

function toAlbumDialog(app, library) {
  const { ids } = app.state.dialog;
  const albums = albumsOf(app.state, library.id);
  const add = (album) => () => {
    let fresh = 0;
    app.update((state) => {
      fresh = toAlbum(state, album.id, ids);
      state.selected.clear();
    });
    closeDialog(app);
    queueMicrotask(() =>
      toast(
        app,
        `Подборка «${album.name}»`,
        fresh ? `Добавлено: ${plural(fresh, SHOTS)}` : 'Эти снимки в ней уже есть',
        {
          label: 'Открыть',
          run: () => app.go('library', library.id, 'albums', album.id),
        },
      ),
    );
  };
  return dialogFrame(app, {
    title: `В подборку: ${plural(ids.length, SHOTS)}`,
    body: [
      h('div', { class: 'choices' }, [
        albums.map((album) =>
          h(
            'button',
            { key: album.id, type: 'button', class: 'pa-menu-item', onClick: add(album) },
            [
              icon('layers'),
              h('span', { class: 'grow' }, album.name),
              h('span', { class: 'muted' }, album.items.length),
            ],
          ),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'pa-menu-item',
            onClick: () =>
              app.update((state) => (state.dialog = { kind: 'album', name: '', note: '', ids })),
          },
          [icon('plus'), 'Новая подборка'],
        ),
      ]),
      h(
        'p',
        null,
        'Файлы не копируются. Подборка показывает текущую версию, точную версию можно закрепить внутри неё.',
      ),
    ],
    actions: [cancel(app)],
  });
}

function tagsDialog(app) {
  const { ids, text } = app.state.dialog;
  const tag = text.trim().toLocaleLowerCase('ru');
  const add = () => {
    app.update((state) => {
      for (const id of ids) {
        const photo = photoOf(state, id);
        if (!photo.tags.includes(tag)) photo.tags.push(tag);
      }
    });
    closeDialog(app);
    toast(app, `Тег «${tag}» добавлен`, plural(ids.length, SHOTS));
  };
  return dialogFrame(app, {
    title: `Добавить тег: ${plural(ids.length, SHOTS)}`,
    body: h('form', { id: 'tag-form', onSubmit: submit(add) }, [
      field(
        'Тег',
        input(app, 'text', { required: true, placeholder: 'Например, обложка', autofocus: true }),
      ),
    ]),
    actions: [cancel(app), submitButton('Добавить тег', 'tag-form', !tag)],
  });
}

function trashDialog(app, library) {
  const { ids } = app.state.dialog;
  const albums = [...new Set(ids.flatMap((id) => members(app.state, id)))];
  const held = ids.some((id) => holders(app.state, id).length);
  const names = albums.map((album) => `«${album.name}»`).join(', ');
  const remove = () => {
    const open = app.state.route.path[3];
    app.update((state) => {
      for (const id of ids) photoOf(state, id).trash = { at: now(), by: persona(state).name };
      state.selected.clear();
    });
    closeDialog(app);
    if (open) app.go('library', library.id, 'photos');
    toast(app, `В корзине: ${plural(ids.length, SHOTS)}`, 'Вернуть можно в течение 30 дней', {
      label: 'Открыть корзину',
      run: () => app.go('library', library.id, 'trash'),
    });
  };
  return dialogFrame(app, {
    title:
      ids.length === 1
        ? `Удалить ${photoOf(app.state, ids[0]).name}?`
        : `Удалить ${plural(ids.length, SHOTS)}?`,
    body: [
      h('p', null, 'Снимок уйдёт в корзину на 30 дней. Место он занимает, пока не стёрт.'),
      albums.length
        ? h('p', null, `Пропадёт из подборок: ${names}. После возврата появится в них снова.`)
        : null,
      held ? h('p', null, 'Закреплённая версия не сотрётся, пока её держит подборка.') : null,
    ],
    actions: [cancel(app), button('Удалить в корзину', remove, { look: 'danger' })],
  });
}

const NUMBERS = new Set(['Версия', 'Размер']);

function manifestTable(files) {
  return h(
    'div',
    { class: 'pa-table-wrap is-boxed', tabindex: '0', role: 'region', 'aria-label': 'Опись' },
    [
      h('table', { class: 'pa-table pa-table--dense' }, [
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            ['Файл', 'Версия', 'Размер', 'SHA-256', 'Подпись'].map((name) =>
              h('th', { scope: 'col', class: NUMBERS.has(name) ? 'num' : null }, name),
            ),
          ),
        ),
        h(
          'tbody',
          null,
          files.map((file) =>
            h('tr', { key: file.id }, [
              h('td', { class: 'mono' }, file.name),
              h('td', { class: 'num' }, file.number),
              h('td', { class: 'num' }, size(file.mb)),
              h('td', { class: 'mono' }, `${file.hash.slice(0, 12)}…`),
              h('td', null, file.caption || 'Без подписи'),
            ]),
          ),
        ),
      ]),
    ],
  );
}

function exportDialog(app, library) {
  const { title, entries, all = false } = app.state.dialog;
  const files = manifest(app.state, entries);
  const rejected = files.filter((file) => file.mark === 'reject').length;
  const chosen = all ? files : files.filter((file) => file.mark !== 'reject');
  const mb = chosen.reduce((sum, file) => sum + file.mb, 0);
  const start = () => {
    closeDialog(app);
    startExport(app, library.id, title, chosen);
    app.go('library', library.id, 'transfers');
  };
  return dialogFrame(app, {
    title: `Выгрузить: ${title}`,
    wide: true,
    body: [
      h(
        'p',
        null,
        `${plural(chosen.length, ORIGINALS)}, ${size(mb)}. Рядом с файлами ляжет опись: имена, версии, подписи и контрольные суммы.`,
      ),
      rejected
        ? choice('checkbox', {
            label: `Включить отклонённые: ${rejected}`,
            note: 'Обычно в выгрузку они не нужны',
            checked: all,
            onChange: () => app.update((state) => (state.dialog.all = !all)),
          })
        : null,
      manifestTable(chosen),
    ],
    actions: [
      cancel(app),
      button(`Выгрузить ${plural(chosen.length, ORIGINALS)}`, start, {
        look: 'primary',
        disabled: !chosen.length,
      }),
    ],
  });
}

const manifestDialog = (app) => {
  const { job } = app.state.dialog;
  return dialogFrame(app, {
    title: `Опись: ${job.title}`,
    wide: true,
    body: [
      h('p', null, 'По контрольной сумме получатель проверит, что файл дошёл без изменений.'),
      manifestTable(job.files),
    ],
    actions: [cancel(app, 'Закрыть')],
  });
};

const DIALOGS = {
  library: libraryDialog,
  import: importDialog,
  album: albumDialog,
  'to-album': toAlbumDialog,
  tags: tagsDialog,
  trash: trashDialog,
  export: exportDialog,
  manifest: manifestDialog,
  grant: grantDialog,
  revoke: revokeDialog,
  keys: keysDialog,
};

export const dialogOf = (app, library) =>
  app.state.dialog ? DIALOGS[app.state.dialog.kind](app, library) : null;
