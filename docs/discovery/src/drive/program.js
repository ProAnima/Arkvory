/**
 * An imitation of the person's own program. In the product a small helper downloads the file,
 * opens it, watches for a save and sends the new version with the usual check for a conflict.
 */
import { h, icon } from '../shared/dom.js';
import {
  button,
  cancel,
  closeDialog,
  dialogFrame,
  edit,
  leave,
  openDialog,
  toast,
} from '../shared/overlay.js';
import { passed } from '../shared/demo.js';
import { clock, day, moment, now } from '../shared/text.js';
import { makeFile, version } from './data.js';
import { colleague, persona } from './people.js';
import { addVersion, current, freeName, nodeOf, remember, rights, withSuffix } from './tree.js';

export function openProgram(app, file, item) {
  const last = item.number === current(file).number;
  app.update((state) => remember(state, file.id));
  openDialog(app, 'program', {
    id: file.id,
    base: item.number,
    text: item.text,
    locked: !last || !rights(app.state, file).edit || !['text', 'sheet'].includes(file.type),
    saved: null,
  });
}

/** The colleague saves the same file while it is open here. */
function interfere(app) {
  app.update((state) => {
    const file = nodeOf(state, state.dialog.id);
    const by = colleague(state);
    const text = `${current(file).text}\nПриписка: проверить до пятницы.`;
    addVersion(file, { text, by, note: 'Сохранён из программы' });
    state.dialog.rival = by;
  });
}

function store(app) {
  const { dialog } = app.state;
  const file = nodeOf(app.state, dialog.id);
  if (current(file).number !== dialog.base) {
    app.update(() => (dialog.clash = true));
    return;
  }
  app.update((state) => {
    dialog.base = addVersion(file, {
      text: dialog.text,
      by: persona(state).name,
      note: 'Сохранён из программы',
    });
    dialog.dirty = false;
    dialog.saved = now();
    passed(state, 'edit');
  });
}

/** Both edits stay: this one becomes a file of its own next to the first. */
function keepBoth(app) {
  const { dialog } = app.state;
  let name;
  app.update((state) => {
    const file = nodeOf(state, dialog.id);
    const by = persona(state).name;
    name = freeName(state, file.parent, withSuffix(file.name, `${by}, ${day(now())}`));
    const first = version(name, 1, {
      at: now(),
      by,
      mb: current(file).mb,
      text: dialog.text,
      note: 'Правка, сохранённая отдельно',
    });
    state.nodes.push(makeFile(file.parent, name, null, [first]));
    passed(state, 'conflict');
  });
  const { parent } = nodeOf(app.state, dialog.id);
  closeDialog(app);
  toast(app, 'Сохранены оба файла', `Ваша правка: «${name}»`, {
    label: 'Показать',
    run: () => app.go('folder', parent),
  });
}

function overtake(app) {
  const { dialog } = app.state;
  app.update((state) => {
    const file = nodeOf(state, dialog.id);
    dialog.base = addVersion(file, {
      text: dialog.text,
      by: persona(state).name,
      note: 'Сохранён поверх чужой правки',
    });
    dialog.clash = false;
    dialog.rival = null;
    dialog.dirty = false;
    dialog.saved = now();
    passed(state, 'conflict');
  });
}

function sheet(app, { text, locked }) {
  const rows = text.split('\n').map((line) => line.split(';'));
  const change = (line, cell) => (event) => {
    rows[line][cell] = event.target.value.replace(/[;\n]/g, ' ');
    edit(app, (dialog) => (dialog.text = rows.map((cells) => cells.join(';')).join('\n')));
  };
  return h('table', { class: 'program-sheet' }, [
    h(
      'thead',
      null,
      h(
        'tr',
        null,
        rows[0].map((name) => h('th', { scope: 'col' }, name)),
      ),
    ),
    h(
      'tbody',
      null,
      rows.slice(1).map((cells, line) =>
        h(
          'tr',
          null,
          cells.map((value, cell) =>
            h('td', null, [
              h('input', {
                value,
                readonly: locked,
                'aria-label': `${rows[0][cell]}, строка ${line + 1}`,
                onInput: change(line + 1, cell),
              }),
            ]),
          ),
        ),
      ),
    ),
  ]);
}

const WALLS =
  'M10 10H190V120H10ZM10 62H78M100 62H190M78 10V40M78 54V62M120 62V84M120 98V120M150 10V62';

const drawing = () =>
  h(
    'svg',
    { class: 'program-plan', viewBox: '0 0 200 130', role: 'img', 'aria-label': 'План этажа' },
    [
      h('path', { d: WALLS, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }),
      h('path', {
        d: 'M78 40a14 14 0 0 1 14 14M120 84a14 14 0 0 1 14 14M30 10h24M30 120h24M160 120h20',
        fill: 'none',
        stroke: 'var(--pa-accent)',
        'stroke-width': 1,
      }),
    ],
  );

function paper(app, file, dialog) {
  if (file.type === 'sheet') return sheet(app, dialog);
  if (file.type === 'drawing') return drawing();
  if (file.type === 'page')
    return h(
      'div',
      { class: 'program-page', role: 'img', 'aria-label': `Страница: ${file.name}` },
      [h('b', null, file.name.replace(/\.pdf$/, '')), ...Array.from({ length: 9 }, () => h('i'))],
    );
  return h('textarea', {
    class: 'program-text',
    'aria-label': `Текст документа «${file.name}»`,
    value: dialog.text,
    readonly: dialog.locked,
    autofocus: true,
    onInput: (event) => edit(app, (next) => (next.text = event.target.value)),
  });
}

function status(state, file, { base, locked, dirty, saved }) {
  if (locked && base !== current(file).number) return `Прошлая версия ${base}, только просмотр`;
  if (locked && !rights(state, file).edit) return `Версия ${base}, только чтение`;
  if (locked) return `Версия ${base}. В макете этот файл можно только посмотреть`;
  if (dirty) return 'Есть несохранённая правка';
  return saved ? `Версия ${base} на сервере, ${clock(saved)}` : `Открыта версия ${base}`;
}

/** One side of the conflict: the lines the other side does not have are marked and in sight. */
function side(title, text, other) {
  const known = new Set(other.split('\n'));
  return h('section', null, [
    h('h4', null, title),
    h(
      'pre',
      {
        tabindex: '0',
        onMount: (element) => {
          const first = element.querySelector('mark');
          if (first) element.scrollTop = first.offsetTop - element.offsetTop - 60;
        },
      },
      text.split('\n').map((line) => [known.has(line) ? line : h('mark', null, line), '\n']),
    ),
  ]);
}

function clashBody({ state }, file, { base, rival }) {
  const last = current(file);
  return [
    h('p', { role: 'alert' }, [
      h('b', null, `${rival ?? last.by}: версия ${last.number}, ${clock(last.at)}. `),
      `Вы начали с версии ${base}, поэтому сохранить поверх без вашего решения нельзя.`,
    ]),
    h('div', { class: 'compare' }, [
      side(`На сервере, версия ${last.number}`, last.text, state.dialog.text),
      side(`Ваша правка, ${persona(state).name}`, state.dialog.text, last.text),
    ]),
    h('p', null, 'Ваша правка цела: она остаётся на компьютере, пока вы не выберете.'),
  ];
}

function clashDialog(app, file) {
  const { dialog } = app.state;
  return dialogFrame(app, {
    title: `«${file.name}» уже изменён на сервере`,
    wide: true,
    body: clashBody(app, file, dialog),
    actions: [
      button('Вернуться к правке', () => app.update(() => (dialog.clash = false)), {
        look: 'ghost',
      }),
      button(`Сделать мою версией ${current(file).number + 1}`, () => overtake(app)),
      button('Сохранить обе', () => keepBoth(app), { look: 'primary' }),
    ],
  });
}

function presenterNote(app, file, dialog) {
  if (file.type === 'drawing')
    return h(
      'p',
      { class: 'demo-aside' },
      'Открывается один файл. Чертёж со ссылками на соседние файлы потребует синхронизации папки, в первой версии её нет. Спросите, есть ли такие.',
    );
  if (dialog.locked) return null;
  return h('div', { class: 'demo-aside' }, [
    h(
      'span',
      { class: 'grow' },
      dialog.rival
        ? `${dialog.rival}: новая версия уже на сервере. Сохраните свою правку.`
        : 'Так макет изображает вашу программу. В продукте откроется она сама.',
    ),
    dialog.rival
      ? null
      : button('Пусть коллега сохранит раньше', () => interfere(app), { small: true }),
  ]);
}

export function programDialog(app) {
  const { dialog } = app.state;
  const file = nodeOf(app.state, dialog.id);
  if (dialog.clash) return clashDialog(app, file);
  return dialogFrame(app, {
    title: file.name,
    look: 'is-program',
    onKeydown: (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyS') return;
      event.preventDefault();
      if (!dialog.locked && dialog.dirty) store(app);
    },
    body: [presenterNote(app, file, dialog), paper(app, file, dialog)],
    actions: [
      h('span', { class: 'grow program-status', role: 'status' }, [
        icon(dialog.saved && !dialog.dirty ? 'check' : 'file', 14),
        status(app.state, file, dialog),
      ]),
      button('Закрыть', () => leave(app), { look: 'ghost' }),
      dialog.locked
        ? null
        : button('Сохранить', () => store(app), {
            look: 'primary',
            disabled: !dialog.dirty,
            'aria-keyshortcuts': 'Control+S',
          }),
    ],
  });
}

/** What will happen when an old version comes back: nothing is lost, one more version appears. */
export function versionDialog(app) {
  const { id, number } = app.state.dialog;
  const file = nodeOf(app.state, id);
  const old = file.versions.find((item) => item.number === number);
  const next = current(file).number + 1;
  const bring = () => {
    app.update((state) => {
      addVersion(file, {
        text: old.text,
        mb: old.mb,
        by: persona(state).name,
        note: `Возвращена версия ${number}`,
      });
      passed(state, 'version');
    });
    closeDialog(app);
    toast(app, `Версия ${number} снова текущая`, `Она записана как версия ${next}`);
  };
  return dialogFrame(app, {
    title: `Вернуть версию ${number}?`,
    body: [
      h('p', null, `Версия от ${moment(old.at)}. Автор: ${old.by}.`),
      h('p', null, `Её содержимое станет версией ${next}. Все прежние версии останутся в истории.`),
    ],
    actions: [cancel(app), button('Вернуть версию', bring, { look: 'primary' })],
  });
}
