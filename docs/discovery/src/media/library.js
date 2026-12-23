/** Rules of the library: search, decisions, versions, albums. No drawing here. */
import { matches, now } from '../shared/text.js';
import { passed } from '../shared/demo.js';
import { persona } from './people.js';

export const VERDICTS = {
  pick: { name: 'Отобран', tone: 'ok', sign: 'check' },
  reject: { name: 'Отклонён', tone: 'err', sign: 'x' },
  stale: { name: 'Нужно новое решение', tone: 'warn', sign: 'refresh-cw' },
  none: { name: 'Без решения', tone: 'idle', sign: 'circle' },
};

export const photoOf = (state, id) => state.photos.find((photo) => photo.id === id);
export const versionOf = (photo, number) => photo.versions.find((item) => item.number === number);
export const alive = (state, library) =>
  state.mode === 'empty'
    ? []
    : state.photos.filter((photo) => photo.library === library && !photo.trash);
export const trashed = (state, library) =>
  state.mode === 'empty'
    ? []
    : state.photos.filter((photo) => photo.library === library && photo.trash);
export const albumsOf = (state, library) =>
  state.mode === 'empty' ? [] : state.albums.filter((album) => album.library === library);

/** A decision belongs to one version: the next version waits for its own. */
export function verdict(photo) {
  if (!photo.decision) return 'none';
  return photo.decision.version === photo.current ? photo.decision.value : 'stale';
}

export function found(state, library) {
  const { query, decision, author, tag, folder } = state.filter;
  return alive(state, library)
    .filter((photo) => {
      const words = [photo.name, photo.caption, photo.folder, ...photo.tags].join(' ');
      const mark = verdict(photo);
      return (
        matches(words, query) &&
        (decision === 'all' || mark === decision || (decision === 'none' && mark === 'stale')) &&
        (author === 'all' || photo.author === author) &&
        (tag === 'all' || photo.tags.includes(tag)) &&
        (folder === 'all' || photo.folder === folder)
      );
    })
    .sort(
      (a, b) =>
        b.shot.slice(0, 10).localeCompare(a.shot.slice(0, 10)) || a.shot.localeCompare(b.shot),
    );
}

export const filtered = ({ filter }) =>
  filter.query !== '' ||
  ['decision', 'author', 'tag', 'folder'].some((key) => filter[key] !== 'all');

export function decide(state, ids, value) {
  for (const id of ids) {
    const photo = photoOf(state, id);
    const record = { value, version: photo.current, by: persona(state).name, at: now() };
    photo.decision = value ? record : null;
    photo.history = [record, ...photo.history];
  }
  passed(state, 'pick');
}

/** Albums where a version of the photo is pinned: they hold it from being erased. */
export const holders = (state, id) =>
  state.albums.filter((album) => album.items.some((item) => item.photo === id && item.pinned));
export const members = (state, id) =>
  state.albums.filter((album) => album.items.some((item) => item.photo === id));

export function toAlbum(state, album, ids) {
  const target = state.albums.find((item) => item.id === album);
  const fresh = ids.filter((id) => !target.items.some((item) => item.photo === id));
  target.items.push(...fresh.map((photo) => ({ photo, pinned: null })));
  passed(state, 'album');
  return fresh.length;
}

/** What goes out of the library: exact versions with captions and hashes. */
export function manifest(state, entries) {
  return entries.map(({ photo: id, pinned }) => {
    const photo = photoOf(state, id);
    const version = versionOf(photo, pinned ?? photo.current);
    const { number, mb, hash } = version;
    return { id, name: photo.name, caption: photo.caption, number, mb, hash, mark: verdict(photo) };
  });
}
