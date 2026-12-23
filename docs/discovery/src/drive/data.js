/** Invented folders and documents the mockup opens with. */
import { fakeHash } from '../shared/text.js';
import { NOTE_VERSIONS, ROOMS, TEXTS } from './texts.js';

const OLGA = 'Ольга Белова';
const SERGEY = 'Сергей Котов';
const all = { who: 'Вся компания', kind: 'Группа, 48 человек', role: 'reader' };

const TYPES = {
  docx: 'text',
  txt: 'text',
  xlsx: 'sheet',
  dwg: 'drawing',
  pdf: 'page',
};

let count = 0;
const nextId = (prefix) => `${prefix}-${++count}`;
export const typeOf = (name) => TYPES[name.split('.').at(-1).toLowerCase()] ?? 'page';

export function version(name, number, { at, by, mb, text, note }) {
  return { number, at, by, mb, text, note, hash: fakeHash(`${name} v${number}`) };
}

export function makeFile(parent, name, details, versions) {
  const list = versions ?? [
    version(name, 1, { note: 'Загружен', text: TEXTS[name] ?? '', ...details }),
  ];
  return {
    id: nextId('file'),
    kind: 'file',
    type: typeOf(name),
    parent,
    name,
    versions: list,
    grants: [],
    closed: false,
    trash: null,
  };
}

export function makeFolder(parent, name, at, by, rest) {
  return {
    id: nextId('folder'),
    kind: 'folder',
    parent,
    name,
    at,
    by,
    grants: [],
    closed: false,
    trash: null,
    ...rest,
  };
}

const space = (id, name, grants, rest) => ({
  id,
  kind: 'space',
  parent: null,
  name,
  grants,
  closed: false,
  trash: null,
  ...rest,
});

const own = (id, who) =>
  space(id, 'Мои файлы', [{ who, kind: 'Сотрудник', role: 'owner' }], { personal: who });

function library(dept) {
  const project = makeFolder(dept, 'Библиотека, реконструкция', '2026-12-21T17:40', OLGA, {
    id: 'project',
  });
  const plans = makeFolder(project.id, 'Чертежи', '2026-12-18T12:05', SERGEY);
  const papers = makeFolder(project.id, 'Согласования', '2026-12-22T10:30', OLGA);
  const note = makeFile(project.id, 'Пояснительная записка.docx', null, NOTE_VERSIONS);
  const rooms = makeFile(project.id, 'Ведомость помещений.xlsx', null, ROOMS);
  note.id = 'note';
  const lost = makeFile(papers.id, 'Протокол 14.docx', {
    at: '2026-12-16T15:20',
    by: OLGA,
    mb: 0.21,
    text: 'Протокол 14, черновик\n\nБез подписи заказчика.',
  });
  lost.trash = { at: '2026-12-19T09:12', by: OLGA };
  return [
    project,
    plans,
    papers,
    note,
    rooms,
    makeFile(project.id, 'Титульный лист.pdf', { at: '2026-11-30T11:15', by: SERGEY, mb: 0.4 }),
    makeFile(plans.id, 'План первого этажа.dwg', { at: '2026-12-18T12:05', by: SERGEY, mb: 48.2 }),
    makeFile(plans.id, 'План второго этажа.dwg', { at: '2026-12-17T16:48', by: SERGEY, mb: 45.7 }),
    makeFile(plans.id, 'Разрез А-А.dwg', { at: '2026-12-11T10:02', by: OLGA, mb: 21.3 }),
    makeFile(papers.id, 'Протокол 14.docx', { at: '2026-12-22T10:30', by: OLGA, mb: 0.24 }),
    makeFile(papers.id, 'Замечания заказчика.docx', {
      at: '2026-12-15T18:21',
      by: SERGEY,
      mb: 0.18,
    }),
    lost,
  ];
}

function department() {
  const dept = 'dept';
  const garden = makeFolder(dept, 'Детский сад, эскиз', '2026-10-14T13:30', OLGA);
  const contracts = makeFolder(dept, 'Договоры', '2026-12-09T09:50', SERGEY, { closed: true });
  const samples = makeFolder(dept, 'Шаблоны', '2026-03-02T11:00', SERGEY);
  return [
    space(dept, 'Проектный отдел', [
      { who: SERGEY, kind: 'Сотрудник', role: 'owner' },
      { who: 'Проектный отдел', kind: 'Группа, 12 человек', role: 'editor' },
      { who: 'Отдел закупок', kind: 'Группа, 3 человека', role: 'reader' },
    ]),
    ...library(dept),
    garden,
    contracts,
    samples,
    makeFile(dept, 'График работ.xlsx', { at: '2026-12-22T09:05', by: SERGEY, mb: 0.09 }),
    makeFile(garden.id, 'Эскизный проект.pdf', { at: '2026-10-14T13:30', by: OLGA, mb: 63.5 }),
    makeFile(garden.id, 'Концепция участка.docx', { at: '2026-10-02T16:10', by: OLGA, mb: 1.8 }),
    makeFile(contracts.id, 'Договор с подрядчиком.docx', {
      at: '2026-12-09T09:50',
      by: SERGEY,
      mb: 0.3,
    }),
    makeFile(samples.id, 'Бланк письма.docx', { at: '2026-03-02T11:00', by: SERGEY, mb: 0.1 }),
    makeFile(samples.id, 'Титул альбома.docx', { at: '2026-03-02T11:04', by: SERGEY, mb: 0.12 }),
  ];
}

function company() {
  const orders = makeFolder('company', 'Приказы', '2026-12-01T10:00', 'Канцелярия');
  return [
    space('company', 'Компания', [
      { who: 'Канцелярия', kind: 'Группа, 2 человека', role: 'owner' },
      all,
    ]),
    orders,
    makeFile(orders.id, 'Приказ о графике отпусков.pdf', {
      at: '2026-12-01T10:00',
      by: 'Канцелярия',
      mb: 0.5,
    }),
    makeFile('company', 'Телефонный справочник.xlsx', {
      at: '2026-11-18T14:44',
      by: 'Канцелярия',
      mb: 0.07,
    }),
    makeFile('company', 'Порядок пропусков.pdf', {
      at: '2026-06-05T09:20',
      by: 'Канцелярия',
      mb: 0.9,
    }),
  ];
}

export function initialState() {
  const nodes = [
    ...department(),
    ...company(),
    own('own-employee', OLGA),
    own('own-owner', SERGEY),
    own('own-reader', 'Ирина Соколова'),
    own('own-guest', 'Лев Громов'),
  ];
  const draft = makeFile('own-employee', 'Заметки к совещанию.docx', {
    at: '2026-12-23T09:40',
    by: OLGA,
    mb: 0.05,
  });
  return {
    role: 'employee',
    mode: 'normal',
    theme: 'system',
    panel: false,
    passed: new Set(),
    nodes: [...nodes, draft],
    marked: {
      employee: new Set(['project']),
      owner: new Set(),
      reader: new Set(),
      guest: new Set(),
    },
    recent: { employee: [draft.id, 'note'], owner: ['note'], reader: [], guest: [] },
    jobs: [],
    query: '',
    selected: new Set(),
    cursor: null,
    dialog: null,
    toasts: [],
  };
}
