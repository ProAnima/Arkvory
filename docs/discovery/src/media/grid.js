/** The grid of photos: rows of one height, groups by day, full work from the keyboard. */
import { h, icon } from '../shared/dom.js';
import { day, plural, weekday } from '../shared/text.js';
import { openDialog } from '../shared/overlay.js';
import { keepCursor } from '../shared/parts.js';
import { decide, verdict } from './library.js';
import { rights } from './people.js';
import { mark, ratio, shot } from './shots.js';
import { SHOTS } from './transfer.js';

export const HEIGHTS = [112, 150, 240];

/** P, X, U work in any keyboard layout: the place of the key counts, not the letter. */
export const DECISION_KEYS = { KeyP: 'pick', KeyX: 'reject', KeyU: null };

export function openPhoto(app, library, photo, reel, back) {
  app.update((state) => {
    state.reel = { ids: reel.map((item) => item.id), back };
    state.cursor = photo.id;
    state.shown = null;
    state.full = false;
  });
  app.go('library', library, 'photos', photo.id);
}

function toggle(state, id) {
  if (!state.selected.delete(id)) state.selected.add(id);
}

/** The tile straight above or below: the nearest centre in the next row. */
function neighbour(tiles, at, direction) {
  const from = tiles[at].getBoundingClientRect();
  const centre = from.left + from.width / 2;
  const rows = tiles
    .map((tile, index) => ({ index, box: tile.getBoundingClientRect() }))
    .filter(({ box }) => (direction > 0 ? box.top > from.top + 8 : box.top < from.top - 8));
  if (!rows.length) return at;
  const edge = direction > 0 ? Math.min : Math.max;
  const top = edge(...rows.map(({ box }) => box.top));
  const row = rows.filter(({ box }) => Math.abs(box.top - top) < 8);
  const distance = ({ box }) => Math.abs(box.left + box.width / 2 - centre);
  return row.sort((a, b) => distance(a) - distance(b))[0].index;
}

const MOVES = {
  ArrowRight: (tiles, at) => Math.min(tiles.length - 1, at + 1),
  ArrowLeft: (tiles, at) => Math.max(0, at - 1),
  ArrowDown: (tiles, at) => neighbour(tiles, at, 1),
  ArrowUp: (tiles, at) => neighbour(tiles, at, -1),
  Home: () => 0,
  End: (tiles) => tiles.length - 1,
};

function keys(app, library, photos, open) {
  const can = rights(app.state, library);
  return (event) => {
    const tiles = [...event.currentTarget.querySelectorAll('[role=option]')];
    const at = tiles.indexOf(document.activeElement);
    if (at < 0 || event.ctrlKey || event.metaKey || event.altKey) {
      if (at >= 0 && event.ctrlKey && event.code === 'KeyA') {
        event.preventDefault();
        app.update((state) => photos.forEach((photo) => state.selected.add(photo.id)));
      }
      return;
    }
    const id = tiles[at].dataset.id;
    const targets = () => (app.state.selected.size ? [...app.state.selected] : [id]);
    const move = MOVES[event.key];
    if (move) {
      const next = tiles[move(tiles, at)];
      app.update((state) => {
        state.cursor = next.dataset.id;
        if (event.shiftKey) state.selected.add(id).add(next.dataset.id);
      });
      next.focus();
    } else if (event.key === 'Enter') open(photos[at]);
    else if (event.key === ' ') app.update((state) => toggle(state, id));
    else if (event.key === 'Escape' && app.state.selected.size)
      app.update((state) => state.selected.clear());
    else if (can.work && event.code in DECISION_KEYS)
      app.update((state) => decide(state, targets(), DECISION_KEYS[event.code]));
    else if (can.work && event.key === 'Delete') openDialog(app, 'trash', { ids: targets() });
    else if (can.work && event.code === 'KeyA') openDialog(app, 'to-album', { ids: targets() });
    else return;
    event.preventDefault();
  };
}

function tile(app, photo, height, open) {
  const { state } = app;
  const selected = state.selected.has(photo.id);
  return h(
    'div',
    {
      key: photo.id,
      class: 'tile',
      role: 'option',
      'data-id': photo.id,
      'data-verdict': verdict(photo),
      'aria-selected': String(selected),
      'aria-label': `${photo.name}${photo.caption ? `, ${photo.caption}` : ''}`,
      tabindex: photo.id === state.cursor ? '0' : '-1',
      style: `--ratio: ${ratio(photo).toFixed(4)}; --height: ${height}px`,
      onClick: (event) => {
        if (event.target.closest('.tile-pick') || state.selected.size)
          app.update((next) => {
            toggle(next, photo.id);
            next.cursor = photo.id;
          });
        else open(photo);
      },
    },
    [
      h('div', { class: 'tile-image' }, [
        shot(app, photo),
        h('span', { class: 'tile-pick', 'aria-hidden': 'true' }, icon('check', 14)),
      ]),
      h('div', { class: 'tile-foot' }, [
        h('span', { class: 'tile-name' }, photo.name),
        photo.current > 1 ? h('span', { class: 'mono muted' }, `v${photo.current}`) : null,
        mark(photo),
      ]),
    ],
  );
}

export function grid(app, library, photos) {
  const { state } = app;
  const back = `#/library/${library}/photos`;
  const open = (photo) => openPhoto(app, library, photo, photos, back);
  keepCursor(
    state,
    photos.map((photo) => photo.id),
  );
  const days = Map.groupBy(photos, (photo) => photo.shot.slice(0, 10));
  return h(
    'div',
    {
      class: 'days',
      role: 'listbox',
      'aria-multiselectable': 'true',
      'aria-label': 'Снимки. Enter открывает, пробел выбирает',
      onKeydown: keys(app, library, photos, open),
    },
    [...days].map(([date, group]) =>
      h('section', { key: date, class: 'day', role: 'group', 'aria-label': day(group[0].shot) }, [
        h('div', { class: 'day-head' }, [
          h('h2', null, day(group[0].shot)),
          h('span', null, `${weekday(group[0].shot)}, ${plural(group.length, SHOTS)}`),
        ]),
        h(
          'div',
          { class: 'tiles' },
          group.map((photo) => tile(app, photo, HEIGHTS[state.zoom], open)),
        ),
      ]),
    ),
  );
}
