/** Pages around the photos: libraries, transfers, trash and access. */
import { h, icon } from '../shared/dom.js';
import { day, daysLater, moment, plural } from '../shared/text.js';
import { button, iconButton, openDialog, toast } from '../shared/overlay.js';
import { counts, jobCard } from '../shared/jobs.js';
import { emptyState } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { alive, holders, trashed } from './library.js';
import { candidates, persona, rights, ROLES, visibleLibraries } from './people.js';
import { cover, shot } from './shots.js';
import { ORIGINALS, resume, SHOTS } from './transfer.js';

/** How long the trash keeps a photo: a rule of the space, shown before anything is erased. */
export const KEEP_DAYS = 30;

export function homePage(app) {
  const { state } = app;
  const libraries = visibleLibraries(state);
  const owner = state.role === 'owner';
  const create = button(
    'Создать библиотеку',
    () => openDialog(app, 'library', { name: '', curator: 'Вера Лис' }),
    {
      look: 'primary',
      sign: 'plus',
    },
  );
  if (!libraries.length)
    return {
      title: 'Библиотеки',
      content: emptyState({
        sign: 'image',
        title: owner ? 'Медиатека пуста' : 'Вам пока не открыли ни одной библиотеки',
        text: owner
          ? 'Начните с библиотеки: в ней живут снимки, подборки и права. Например, «Съёмки» или «Каталог».'
          : 'Доступ выдаёт владелец библиотеки. Скажите ему, какая съёмка вам нужна.',
        actions: owner ? [create] : null,
      }),
    };
  return {
    title: 'Библиотеки',
    tools: owner ? [create] : null,
    content: h(
      'ul',
      { class: 'cards' },
      libraries.map((library) => {
        const photos = alive(state, library.id);
        const role = rights(state, library.id);
        const name = role.manage
          ? ROLES.owner.name
          : role.work
            ? ROLES.curator.name
            : ROLES.viewer.name;
        return h(
          'li',
          { key: library.id },
          h('a', { class: 'pa-card pa-card--link', href: `#/library/${library.id}/photos` }, [
            cover(
              app,
              photos.map((photo) => photo.id),
            ),
            h('b', null, library.name),
            h(
              'span',
              { class: 'muted' },
              `${plural(photos.length, SHOTS)}. Вы здесь ${name.toLowerCase()}`,
            ),
          ]),
        );
      }),
    ),
  };
}

function jobText(job, { total, done, failed }) {
  if (job.kind === 'export')
    return job.state === 'done'
      ? `${plural(total, ORIGINALS)} и опись. Ссылка на архив живёт до завтра`
      : `Готовится ${done} из ${total}`;
  if (job.state === 'stopped')
    return `Связь прервалась. Принято ${done} из ${total}, эти снимки уже в библиотеке`;
  if (failed) return `Принято ${done} из ${total}, не принято ${failed}`;
  return `Принято ${done} из ${total}`;
}

function jobActions(app, job, { failed }) {
  const act = (label, sign, look, run) => [button(label, run, { small: true, look, sign })];
  const ready = job.state === 'done';
  if (job.kind === 'export')
    return ready
      ? [
          act('Опись', 'list-plus', 'secondary', () => openDialog(app, 'manifest', { job })),
          act('Скачать архив', 'download', 'secondary', () =>
            toast(app, 'Это макет', 'Файл не скачивается, в продукте начнётся загрузка'),
          ),
        ]
      : [];
  if (job.state === 'stopped') return act('Продолжить', 'play', 'primary', () => resume(app, job));
  if (failed) return act('Повторить непринятые', 'refresh-cw', 'primary', () => resume(app, job));
  if (ready)
    return act('Показать снимки', 'image', 'secondary', () =>
      app.go('library', job.library, 'photos'),
    );
  return [];
}

function card(app, job) {
  const tally = counts(job);
  return jobCard(job, {
    sign: job.kind === 'import' ? 'upload' : 'download',
    title: `${job.kind === 'import' ? 'Импорт' : 'Выгрузка'}: ${job.title}`,
    text: jobText(job, tally),
    actions: jobActions(app, job, tally),
  });
}

export function transfersPage(app, library) {
  const can = rights(app.state, library.id);
  const jobs = app.state.jobs.filter((job) => job.library === library.id);
  return {
    title: 'Импорт и выгрузка',
    tools:
      can.work && jobs.length
        ? [button('Импорт', () => openDialog(app, 'import'), { sign: 'upload' })]
        : null,
    content: jobs.length
      ? h(
          'ul',
          { class: 'jobs' },
          jobs.map((job) => card(app, job)),
        )
      : emptyState({
          sign: 'arrow-down-up',
          title: 'Передач ещё не было',
          text: 'Здесь видно каждый файл: принят, пропущен или требует повтора.',
          actions: [
            button('Импортировать папку', () => openDialog(app, 'import'), {
              look: 'primary',
              sign: 'upload',
            }),
          ],
        }),
  };
}

export function trashPage(app, library) {
  const list = trashed(app.state, library.id);
  const restore = (photo) => () => {
    app.update((state) => {
      photo.trash = null;
      passed(state, 'restore');
    });
    toast(app, `${photo.name} снова в библиотеке`, 'Подборки, подпись и решение сохранились', {
      label: 'Показать',
      run: () => app.go('library', library.id, 'photos', photo.id),
    });
  };
  return {
    title: 'Корзина',
    content: list.length
      ? [
          h(
            'p',
            { class: 'note' },
            `Снимки хранятся здесь ${KEEP_DAYS} дней и занимают место, пока не стёрты.`,
          ),
          h(
            'ul',
            { class: 'trash' },
            list.map((photo) => {
              const held = holders(app.state, photo.id);
              return h('li', { key: photo.id, class: 'pa-panel' }, [
                h('div', { class: 'trash-shot' }, shot(app, photo)),
                h('div', { class: 'grow' }, [
                  h('b', { class: 'tile-name' }, photo.name),
                  h(
                    'p',
                    { class: 'note' },
                    `Кто удалил: ${photo.trash.by}, ${moment(photo.trash.at)}`,
                  ),
                  h(
                    'p',
                    { class: 'note' },
                    held.length
                      ? `Не сотрётся: версия закреплена в подборке «${held[0].name}»`
                      : `Сотрётся ${day(daysLater(photo.trash.at, KEEP_DAYS))}`,
                  ),
                ]),
                button('Вернуть', restore(photo), { sign: 'undo-2' }),
              ]);
            }),
          ),
        ]
      : emptyState({
          sign: 'trash',
          title: 'Корзина пуста',
          text: `Удалённый снимок можно вернуть в течение ${KEEP_DAYS} дней.`,
        }),
  };
}

function grantRow(app, grant) {
  const self = grant.who === persona(app.state).name;
  const extra = grant.role === 'curator' && [
    grant.originals ? 'оригиналы' : null,
    grant.export ? 'выгрузка' : null,
  ];
  return h('li', { key: grant.who, class: 'access-row' }, [
    h(
      'span',
      { class: 'person', 'aria-hidden': 'true' },
      icon(grant.kind === 'Сотрудник' ? 'user' : 'boxes', 14),
    ),
    h('div', null, [
      h('b', null, self ? `${grant.who}, это вы` : grant.who),
      h('p', { class: 'note' }, grant.kind),
    ]),
    h('div', { class: 'access-role' }, [
      h('b', null, ROLES[grant.role].name),
      h(
        'p',
        { class: 'note' },
        grant.role === 'curator'
          ? `Плюс: ${extra.filter(Boolean).join(', ') || 'ничего'}`
          : ROLES[grant.role].text,
      ),
    ]),
    self
      ? null
      : h('div', { class: 'row' }, [
          iconButton(`Изменить доступ: ${grant.who}`, 'pencil', () =>
            openDialog(app, 'grant', { ...grant, editing: true }),
          ),
          iconButton(`Закрыть доступ: ${grant.who}`, 'x', () =>
            openDialog(app, 'revoke', { grant }),
          ),
        ]),
  ]);
}

export function accessPage(app, library) {
  const grants = app.state.grants.filter((grant) => grant.library === library.id);
  const free = candidates(app.state, library);
  return {
    title: 'Доступ',
    tools: [
      button(
        'Выдать доступ',
        () =>
          openDialog(app, 'grant', {
            who: free[0].who,
            role: 'viewer',
            originals: false,
            export: false,
          }),
        { look: 'primary', sign: 'plus', disabled: !free.length },
      ),
    ],
    content: [
      h('p', { class: 'note' }, `Кто видит библиотеку «${library.name}» и что может в ней делать.`),
      h(
        'ul',
        { class: 'pa-panel access' },
        grants.map((grant) => grantRow(app, grant)),
      ),
      h('section', { class: 'stack' }, [
        h('h2', { class: 'block-title' }, 'Что изменил администратор'),
        grants.some((grant) => grant.who === 'Отдел рекламы')
          ? h('div', { class: 'pa-panel access' }, [
              h('div', { class: 'access-row is-event' }, [
                h('span', { class: 'person', 'aria-hidden': 'true' }, icon('bell', 14)),
                h('div', null, [
                  h('b', null, 'Новый участник группы «Отдел рекламы»: Олег Тихий'),
                  h('p', { class: 'note' }, 'Администратор сервера, 20 декабря 2026, 12:10'),
                ]),
              ]),
            ])
          : h('p', { class: 'note' }, 'Изменений пока нет.'),
        h(
          'p',
          { class: 'note' },
          'Администратор ведёт группы и пароли, но файлы через Arkvory не открывает. О каждом изменении состава группы вы узнаёте здесь, скрыть запись он не может.',
        ),
      ]),
    ],
  };
}
