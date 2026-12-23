/** A photo on the page: a tile of the grid, a cover, a frame of the strip. */
import { h, icon } from '../shared/dom.js';
import { picture } from './scenes/develop.js';
import { photoOf, verdict, VERDICTS } from './library.js';

export const TILE = 560;
export const LARGE = 1500;
export const FULL = 2800;

export const ratio = (photo) => photo.width / photo.height;

/** The picture, or an honest reason why it is absent. `alt` is empty where the name is near. */
export function shot(app, photo, { width = TILE, version = photo.current, alt = '' } = {}) {
  const style = `--ratio: ${ratio(photo).toFixed(4)}`;
  if (photo.preview === 'none')
    return h('div', { key: 'none', class: 'shot is-absent', style }, [
      icon('file-image', 20),
      h('span', null, `${photo.format}, превью нет`),
    ]);
  const drawn = (size) => picture(photo, version, size, () => app.update());
  // The small picture stands in until the large one is ready.
  const address = photo.preview === 'ready' && (drawn(width) ?? drawn(TILE));
  if (!address)
    return h(
      'div',
      { key: 'wait', class: 'shot is-waiting', style },
      h('span', null, 'Превью готовится'),
    );
  return h('img', { key: 'ready', class: 'shot', style, src: address, alt, draggable: 'false' });
}

export function mark(photo) {
  const state = verdict(photo);
  if (state === 'none') return null;
  const { name, tone, sign } = VERDICTS[state];
  return h('span', { class: 'mark', 'data-tone': tone, title: name }, [
    icon(sign, 12),
    h('span', { class: 'sr-only' }, name),
  ]);
}

/** Up to four frames of a library or an album. */
export function cover(app, ids) {
  const photos = ids
    .map((id) => photoOf(app.state, id))
    .filter((photo) => photo && !photo.trash && photo.preview !== 'none')
    .slice(0, 4);
  return h(
    'div',
    { class: 'cover', 'data-count': photos.length, 'aria-hidden': 'true' },
    photos.length
      ? photos.map((photo) => h('div', { key: photo.id, class: 'cover-cell' }, shot(app, photo)))
      : icon('image', 24),
  );
}
