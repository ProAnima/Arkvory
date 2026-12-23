/** The page of one file: open, versions, who sees it. A direct link leads here. */
import { h, icon } from '../shared/dom.js';
import { button, menuButton, openDialog, toast } from '../shared/overlay.js';
import { facts } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { day, moment, size } from '../shared/text.js';
import { link } from '../shared/shell.js';
import { actions, copyLink, markButton, signOf } from './list.js';
import { openProgram } from './program.js';
import { ROLES } from './people.js';
import { audience, current, pathOf, rights, trail } from './tree.js';

const KINDS = { text: 'Документ', sheet: 'Таблица', drawing: 'Чертёж', page: 'Документ PDF' };

function versionRow(app, file, item) {
  const now = item.number === current(file).number;
  return h('li', { key: item.number }, [
    h('div', { class: 'version-head' }, [
      h('b', null, `Версия ${item.number}`),
      now ? h('span', { class: 'pa-tag' }, 'текущая') : null,
      h('span', { class: 'mono muted' }, size(item.mb)),
    ]),
    h('p', { class: 'note' }, `${item.note}. ${item.by}, ${moment(item.at)}`),
    now
      ? null
      : h('div', { class: 'row' }, [
          button('Посмотреть', () => openProgram(app, file, item), { small: true }),
          button(
            'Вернуть эту версию',
            () => openDialog(app, 'version', { id: file.id, number: item.number }),
            { small: true, sign: 'rotate-ccw' },
          ),
        ]),
  ]);
}

function versions(app, file, can) {
  if (!can.history)
    return h('section', { class: 'pa-panel side-block' }, [
      h('h2', null, 'Прошлые версии'),
      h('p', { class: 'note' }, 'Читателю открыта только текущая версия.'),
    ]);
  return h('section', { class: 'pa-panel side-block' }, [
    h('h2', null, `Версии: ${file.versions.length}`),
    h(
      'ol',
      { class: 'history' },
      file.versions.toReversed().map((item) => versionRow(app, file, item)),
    ),
  ]);
}

function people(state, node) {
  return h(
    'ul',
    { class: 'audience' },
    audience(state, node).map((grant) =>
      h('li', { key: grant.who }, [
        icon(grant.kind === 'Сотрудник' ? 'user' : 'boxes', 14),
        h('span', { class: 'grow' }, grant.who),
        h('span', { class: 'muted' }, ROLES[grant.role].name),
      ]),
    ),
  );
}

function about(app, file) {
  const { state } = app;
  const last = current(file);
  const place = trail(state, file).at(-2);
  return h('section', { class: 'pa-panel side-block' }, [
    h('h2', null, 'Сведения'),
    facts([
      ['Вид', KINDS[file.type]],
      ['Размер', size(last.mb)],
      ['Изменён', `${moment(last.at)}, ${last.by}`],
      place && [
        'Где лежит',
        h('a', { href: link('folder', place.id) }, pathOf(state, file) || place.name),
      ],
      ['SHA-256', h('code', { class: 'mono' }, `${last.hash.slice(0, 16)}…`)],
    ]),
  ]);
}

export function filePage(app, file) {
  const { state } = app;
  const can = rights(state, file);
  const last = current(file);
  const place = trail(state, file).at(-2);
  if (state.role === 'guest') passed(state, 'link');
  return {
    title: file.name,
    back: place ? link('folder', place.id) : '#/',
    tools: [
      markButton(app, file),
      menuButton({ id: 'file-menu', label: 'Действия с файлом', items: actions(app, file) }),
    ],
    look: 'is-file',
    content: [
      h('div', { class: 'stack' }, [
        h('section', { class: 'pa-panel opener' }, [
          h('span', { class: `sign is-${file.type}` }, icon(signOf(file), 32)),
          h('div', { class: 'grow' }, [
            h('b', null, `Версия ${last.number}`),
            h('p', { class: 'note' }, `Изменён ${day(last.at)}. ${last.by}`),
          ]),
          h('div', { class: 'row' }, [
            button(
              can.edit ? 'Открыть' : 'Открыть для чтения',
              () => openProgram(app, file, last),
              {
                look: 'primary',
                sign: 'app-window',
              },
            ),
            button(
              'Скачать',
              () => toast(app, 'Это макет', 'Файл не скачивается, в продукте начнётся загрузка'),
              { sign: 'download' },
            ),
          ]),
          h(
            'p',
            { class: 'note' },
            can.edit
              ? 'Файл откроется в вашей программе. Сохраните его как обычно, и на сервере появится новая версия.'
              : 'Файл откроется в вашей программе. Ваши правки на сервер не попадут.',
          ),
        ]),
        versions(app, file, can),
      ]),
      h('div', { class: 'stack' }, [
        about(app, file),
        h('section', { class: 'pa-panel side-block' }, [
          h('h2', null, 'Кто видит'),
          people(state, file),
          h('div', { class: 'row' }, [
            button(
              can.manage ? 'Изменить доступ' : 'Подробнее',
              () => openDialog(app, 'access', { id: file.id }),
              { small: true },
            ),
            button('Скопировать ссылку', () => copyLink(app, file), { small: true, sign: 'link' }),
          ]),
        ]),
      ]),
    ],
  };
}
