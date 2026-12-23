/** Albums: an ordered choice of photos, each by its current or by a pinned version. */
import { h, icon } from '../shared/dom.js';
import { plural } from '../shared/text.js';
import { button, iconButton, menuButton, openDialog, toast } from '../shared/overlay.js';
import { emptyState, select } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { openPhoto } from './grid.js';
import { albumsOf, photoOf, verdict, VERDICTS } from './library.js';
import { rights } from './people.js';
import { cover, shot } from './shots.js';
import { SHOTS } from './transfer.js';

export function albumsPage(app, library) {
  const { state } = app;
  const can = rights(state, library.id);
  const albums = albumsOf(state, library.id);
  const create = (look) =>
    button('Создать подборку', () => openDialog(app, 'album', { name: '', note: '' }), {
      look,
      sign: 'plus',
    });
  return {
    title: 'Подборки',
    tools: can.work && albums.length ? [create('primary')] : null,
    content: albums.length
      ? h(
          'ul',
          { class: 'cards' },
          albums.map((album) =>
            h(
              'li',
              { key: album.id },
              h(
                'a',
                {
                  class: 'pa-card pa-card--link',
                  href: `#/library/${library.id}/albums/${album.id}`,
                },
                [
                  cover(
                    app,
                    album.items.map((item) => item.photo),
                  ),
                  h('b', null, album.name),
                  h('span', { class: 'muted' }, plural(album.items.length, SHOTS)),
                ],
              ),
            ),
          ),
        )
      : emptyState({
          sign: 'layers',
          title: 'Подборок пока нет',
          text: 'Подборка собирает снимки для одной задачи. Файлы при этом не копируются.',
          actions: can.work ? [create('primary')] : null,
        }),
  };
}

function pinning(app, item, photo) {
  const options = [
    ['current', `Текущая, сейчас версия ${photo.current}`],
    ...photo.versions.map(({ number }) => [String(number), `Закреплена версия ${number}`]),
  ];
  return select(
    `Версия снимка ${photo.name} в подборке`,
    options,
    String(item.pinned ?? 'current'),
    (value) => {
      app.update((state) => {
        item.pinned = value === 'current' ? null : Number(value);
        if (item.pinned) passed(state, 'album');
      });
      toast(
        app,
        item.pinned ? `Закреплена версия ${item.pinned}` : 'Подборка следует за текущей версией',
        item.pinned ? 'Новая версия её не заменит. Из корзины снимок не сотрётся.' : undefined,
      );
    },
  );
}

function card(app, library, album, item, can) {
  const photo = photoOf(app.state, item.photo);
  const mark = VERDICTS[verdict(photo)];
  const reel = album.items.map((entry) => photoOf(app.state, entry.photo));
  const back = `#/library/${library.id}/albums/${album.id}`;
  return h('li', { key: photo.id, class: 'album-item' }, [
    h(
      'button',
      {
        type: 'button',
        class: 'album-shot',
        'data-id': photo.id,
        'aria-label': `Открыть ${photo.name}`,
        onClick: () => openPhoto(app, library.id, photo, reel, back),
      },
      shot(app, photo, { version: item.pinned ?? photo.current }),
    ),
    h('div', { class: 'album-foot' }, [
      h('div', null, [
        h('span', { class: 'tile-name' }, photo.name),
        h('span', { class: 'verdict is-small', 'data-tone': mark.tone }, [
          icon(mark.sign, 12),
          mark.name,
        ]),
      ]),
      can.work
        ? h('div', { class: 'row' }, [
            pinning(app, item, photo),
            iconButton('Убрать из подборки', 'x', () =>
              app.update(() => album.items.splice(album.items.indexOf(item), 1)),
            ),
          ])
        : h(
            'span',
            { class: 'muted' },
            item.pinned ? `Закреплена версия ${item.pinned}` : `Версия ${photo.current}`,
          ),
    ]),
  ]);
}

function albumTools(app, library, album, can, shown) {
  return [
    can.export && shown.length
      ? button(
          'Выгрузить',
          () => openDialog(app, 'export', { title: album.name, entries: shown }),
          { look: 'primary', sign: 'download' },
        )
      : null,
    can.work
      ? menuButton({
          id: 'album-menu',
          label: 'Действия с подборкой',
          items: [
            {
              label: 'Удалить подборку',
              sign: 'trash',
              danger: true,
              run: () => {
                app.update((state) => state.albums.splice(state.albums.indexOf(album), 1));
                app.go('library', library.id, 'albums');
                toast(app, 'Подборка удалена', 'Снимки остались в библиотеке');
              },
            },
          ],
        })
      : null,
  ];
}

export function albumPage(app, library, album) {
  const can = rights(app.state, library.id);
  const shown = album.items.filter((item) => !photoOf(app.state, item.photo).trash);
  const hidden = album.items.length - shown.length;
  return {
    title: album.name,
    back: `#/library/${library.id}/albums`,
    tools: albumTools(app, library, album, can, shown),
    content: [
      h('p', { class: 'note' }, [
        album.note ? `${album.note}. ` : null,
        plural(shown.length, SHOTS),
        hidden ? `. Ещё ${plural(hidden, SHOTS)} в корзине и здесь не показывается` : null,
      ]),
      shown.length
        ? h(
            'ul',
            { class: 'album' },
            shown.map((item) => card(app, library, album, item, can)),
          )
        : emptyState({
            sign: 'layers',
            title: 'В подборке пусто',
            text: 'Выберите снимки в библиотеке и нажмите «В подборку» или клавишу A.',
            actions: can.work
              ? [
                  button('К снимкам', () => app.go('library', library.id, 'photos'), {
                    look: 'primary',
                  }),
                ]
              : null,
          }),
    ],
  };
}
