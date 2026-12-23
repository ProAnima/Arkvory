/** Who looks at the library and what each person may do. Rights live in one place, as in Files. */

export const PEOPLE = {
  owner: { name: 'Нина Орлова', note: 'Владелец библиотек', groups: [] },
  curator: { name: 'Вера Лис', note: 'Куратор', groups: [] },
  viewer: { name: 'Олег Тихий', note: 'Отдел рекламы', groups: ['Отдел рекламы'] },
  guest: { name: 'Лев Громов', note: 'Отдел продаж', groups: ['Отдел продаж'] },
};

/** People and groups of the organisation the owner may choose from. */
export const DIRECTORY = [
  { who: 'Отдел продаж', kind: 'Группа, 6 человек' },
  { who: 'Отдел рекламы', kind: 'Группа, 4 человека' },
  { who: 'Вера Лис', kind: 'Сотрудник' },
  { who: 'Павел Ким', kind: 'Сотрудник' },
];

/** Whom the library may still be opened to: those who have access are changed in the list. */
export const candidates = (state, library) =>
  DIRECTORY.filter(
    ({ who }) => !state.grants.some((grant) => grant.library === library.id && grant.who === who),
  );

export const ROLES = {
  owner: { name: 'Владелец', text: 'Всё, что доступно куратору, и выдача прав' },
  curator: {
    name: 'Куратор',
    text: 'Импорт, отбор, подборки, корзина. Оригиналы и выгрузка отдельно',
  },
  viewer: { name: 'Наблюдатель', text: 'Только превью и подписи, без оригиналов' },
};

const NOTHING = {
  see: false,
  work: false,
  originals: false,
  export: false,
  manage: false,
};

export const persona = (state) => PEOPLE[state.role];

export function grantOf(state, library) {
  const { name, groups } = persona(state);
  const mine = state.grants.filter(
    (grant) => grant.library === library && (grant.who === name || groups.includes(grant.who)),
  );
  const order = ['owner', 'curator', 'viewer'];
  return mine.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))[0];
}

/** Rights of the current person in a library. The interface asks only here. */
export function rights(state, library) {
  const grant = grantOf(state, library);
  if (!grant) return NOTHING;
  const owner = grant.role === 'owner';
  const work = owner || grant.role === 'curator';
  return {
    see: true,
    work,
    originals: owner || (work && grant.originals),
    export: owner || (work && grant.originals && grant.export),
    manage: owner,
  };
}

export const visibleLibraries = (state) =>
  state.mode === 'empty' ? [] : state.libraries.filter((item) => rights(state, item.id).see);
