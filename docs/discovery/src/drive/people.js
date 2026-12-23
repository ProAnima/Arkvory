/** People of the invented organisation and the roles of Files. */

export const PEOPLE = {
  employee: { name: 'Ольга Белова', note: 'Проектный отдел', groups: ['Проектный отдел'] },
  owner: { name: 'Сергей Котов', note: 'Владелец пространства', groups: ['Проектный отдел'] },
  reader: { name: 'Ирина Соколова', note: 'Отдел закупок', groups: ['Отдел закупок'] },
  guest: { name: 'Лев Громов', note: 'Отдел продаж', groups: ['Отдел продаж'] },
};

/** Whom the owner of a space or of a personal folder may choose. */
export const DIRECTORY = [
  { who: 'Отдел продаж', kind: 'Группа, 6 человек' },
  { who: 'Отдел закупок', kind: 'Группа, 3 человека' },
  { who: 'Проектный отдел', kind: 'Группа, 12 человек' },
  { who: 'Ольга Белова', kind: 'Сотрудник' },
  { who: 'Ирина Соколова', kind: 'Сотрудник' },
  { who: 'Сергей Котов', kind: 'Сотрудник' },
];

export const ROLES = {
  owner: { name: 'Владелец', text: 'Всё, что может редактор, и выдача прав' },
  editor: { name: 'Редактор', text: 'Загружает, меняет, удаляет, видит прошлые версии' },
  reader: { name: 'Читатель', text: 'Открывает и скачивает текущую версию' },
};

export const ORDER = ['owner', 'editor', 'reader'];

export const persona = (state) => PEOPLE[state.role];

/** The person who saves the same document at the same time. */
export const colleague = (state) =>
  state.role === 'owner' ? PEOPLE.employee.name : PEOPLE.owner.name;
