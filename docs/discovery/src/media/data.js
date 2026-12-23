/** The invented library the mockup opens with. */
import { fakeHash } from '../shared/text.js';
import { CERAMICS, COAST, HOUSES } from './frames.js';

const WIDE = [6000, 4000];
const TALL = [4000, 6000];
const EXTENSION = { RAW: 'RAW', JPEG: 'jpg', TIFF: 'tif' };
const VOLUME = { RAW: 38, JPEG: 11, TIFF: 142 };

function photograph(frame, details) {
  const [width, height] = frame.tall ? TALL : WIDE;
  const { name, format, shot, added, library, author } = details;
  const mb = Math.round((VOLUME[format] + ((frame.scene.seed * 7) % 9)) * 10) / 10;
  const file = `${name}.${EXTENSION[format]}`;
  return {
    id: name.toLowerCase(),
    library,
    name: file,
    format,
    width,
    height,
    scene: frame.scene,
    blurred: frame.blurred,
    author,
    camera: details.camera,
    folder: details.folder,
    shot,
    added,
    caption: frame.caption ?? '',
    tags: [...details.tags],
    preview: format === 'TIFF' ? 'none' : 'ready',
    current: 1,
    versions: [
      {
        number: 1,
        look: frame.look,
        at: added,
        by: author,
        mb,
        hash: fakeHash(file),
        note: 'Импорт',
      },
    ],
    decision: null,
    history: [],
    trash: null,
  };
}

const minutes = (start, index, step) => {
  const [date, time] = start.split('T');
  const [hour, minute] = time.split(':').map(Number);
  const total = hour * 60 + minute + index * step;
  const pad = (value) => String(value).padStart(2, '0');
  return `${date}T${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

const coast = COAST.map((scene, index) =>
  photograph(
    { scene },
    {
      name: `BRG_${2207 + index * 3}`,
      format: 'JPEG',
      library: 'archive',
      folder: 'Северный берег',
      author: 'Павел Ким',
      camera: 'Камера 2, 24–70 мм',
      shot: minutes(index < 5 ? '2026-09-18T06:40' : '2026-09-19T11:05', index, 37),
      added: '2026-09-22T10:15',
      tags: ['берег', index % 3 === 2 ? 'штиль' : 'облака'],
    },
  ),
);

const houses = HOUSES.map((scene, index) =>
  photograph(
    { scene },
    {
      name: `FSD_${1103 + index * 2}`,
      format: index % 4 === 1 ? 'JPEG' : 'RAW',
      library: 'archive',
      folder: 'Фасады, новый квартал',
      author: 'Вера Лис',
      camera: 'Камера 1, 35 мм',
      shot: minutes('2026-10-07T09:10', index, 22),
      added: '2026-10-08T09:30',
      tags: ['фасад', index % 2 ? 'вечер' : 'день'],
    },
  ),
);

/** Files of the folder that is imported during the scenario. */
export function ceramicFiles(library) {
  return CERAMICS.map((frame, index) =>
    photograph(frame, {
      name: `KRM_0${412 + index}`,
      format: frame.format ?? 'RAW',
      library,
      folder: 'Керамика, осенний каталог',
      author: 'Вера Лис',
      camera: 'Камера 1, 90 мм макро',
      shot: minutes('2026-12-21T11:20', index, 6),
      added: '2026-12-23T14:20',
      tags: ['керамика'],
    }),
  );
}

function settle(photo, value, version = 1) {
  const record = { value, version, by: 'Вера Лис', at: '2026-10-12T15:40' };
  photo.decision = record;
  photo.history = [record];
}

function prepare() {
  const photos = [...houses, ...coast];
  const by = (name) => photos.find((photo) => photo.id === name);
  for (const name of ['fsd_1103', 'fsd_1107', 'fsd_1115', 'brg_2207', 'brg_2231'])
    settle(by(name), 'pick');
  for (const name of ['fsd_1119', 'brg_2219']) settle(by(name), 'reject');
  const corner = by('fsd_1103');
  corner.caption = 'Угловой дом, утренний свет';
  corner.versions.push({
    number: 2,
    look: 'warm',
    at: '2026-11-02T17:25',
    by: 'Павел Ким',
    mb: 41.2,
    hash: fakeHash('FSD_1103 v2'),
    note: 'Теплее, поднят контраст',
  });
  corner.current = 2;
  by('brg_2207').caption = 'Рассвет, камни у воды';
  by('brg_2234').trash = { at: '2026-12-20T16:05', by: 'Вера Лис' };
  return photos;
}

export function initialState() {
  return {
    role: 'owner',
    mode: 'normal',
    theme: 'system',
    panel: false,
    passed: new Set(),
    libraries: [{ id: 'archive', name: 'Архив 2026', created: '2026-09-22T10:00' }],
    photos: prepare(),
    albums: [
      {
        id: 'quarter',
        library: 'archive',
        name: 'Квартал для буклета',
        note: 'Согласованные кадры к печати',
        items: [
          { photo: 'fsd_1103', pinned: 1 },
          { photo: 'fsd_1107', pinned: 1 },
          { photo: 'fsd_1115', pinned: null },
        ],
      },
    ],
    grants: [
      { library: 'archive', who: 'Нина Орлова', kind: 'Сотрудник', role: 'owner' },
      {
        library: 'archive',
        who: 'Вера Лис',
        kind: 'Сотрудник',
        role: 'curator',
        originals: true,
        export: true,
      },
      { library: 'archive', who: 'Отдел рекламы', kind: 'Группа, 4 человека', role: 'viewer' },
    ],
    jobs: [],
    filter: { query: '', decision: 'all', author: 'all', tag: 'all', folder: 'all' },
    zoom: 1,
    selected: new Set(),
    cursor: null,
    reel: null,
    follow: true,
    full: false,
    dialog: null,
    toasts: [],
  };
}
