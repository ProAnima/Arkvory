/** Dialogs over files and folders. Each says beforehand what will change and for whom. */
import { h } from '../shared/dom.js';
import { button, cancel, closeDialog, dialogFrame, edit, toast } from '../shared/overlay.js';
import { choice, facts, field } from '../shared/parts.js';
import { passed } from '../shared/demo.js';
import { now, plural, size } from '../shared/text.js';
import { accessDialog } from './access.js';
import { makeFolder } from './data.js';
import { persona } from './people.js';
import { programDialog, versionDialog } from './program.js';
import {
  access,
  countOf,
  FILES,
  freeName,
  inside,
  nodeOf,
  pathOf,
  rights,
  taken,
  visible,
  withSuffix,
} from './tree.js';
import { checkUpload, SOURCES, startUpload } from './upload.js';

const submit = (action) => (event) => {
  event.preventDefault();
  action();
};

/** One field with a name: a new folder, a rename, a return under another name. */
function nameDialog(app, { title, label, action, parent, except, help, save, before }) {
  const { name } = app.state.dialog;
  const clean = name.trim();
  const clash = clean && taken(app.state, parent, clean, except);
  const wrong = /[<>:"|?*\\/]/.test(clean);
  const problem = clash
    ? 'Такое имя в этой папке уже есть.'
    : wrong
      ? 'Уберите из имени знаки < > : " | ? * \\ /, иначе файл не откроется на Windows.'
      : null;
  return dialogFrame(app, {
    title,
    body: h('form', { class: 'stack', id: 'name-form', onSubmit: submit(() => save(clean)) }, [
      before,
      field(
        label,
        h('input', {
          class: 'pa-input pa-input--text',
          value: name,
          required: true,
          autofocus: true,
          'aria-invalid': problem ? 'true' : null,
          onInput: (event) => edit(app, (dialog) => (dialog.name = event.target.value)),
        }),
      ),
      problem
        ? h('p', { class: 'pa-help pa-help--err', role: 'alert' }, problem)
        : help && h('p', { class: 'note' }, help),
    ]),
    actions: [
      cancel(app),
      h(
        'button',
        {
          type: 'submit',
          form: 'name-form',
          class: 'pa-btn pa-btn--primary',
          disabled: !clean || Boolean(problem),
        },
        action,
      ),
    ],
  });
}

function folderDialog(app) {
  const { parent } = app.state.dialog;
  return nameDialog(app, {
    title: 'Новая папка',
    label: 'Название',
    action: 'Создать папку',
    parent,
    help: `Доступ будет такой же, как у «${nodeOf(app.state, parent).name}».`,
    save: (name) => {
      const folder = makeFolder(parent, name, now(), persona(app.state).name);
      app.update((state) => {
        state.nodes.push(folder);
        state.cursor = folder.id;
      });
      closeDialog(app);
      toast(app, `Папка «${name}» создана`);
    },
  });
}

function renameDialog(app) {
  const node = nodeOf(app.state, app.state.dialog.id);
  return nameDialog(app, {
    title: `Переименовать «${node.name}»`,
    label: 'Новое имя',
    action: 'Переименовать',
    parent: node.parent,
    except: node.id,
    help: 'Ссылки, версии и доступ сохранятся.',
    save: (name) => {
      app.update(() => (node.name = name));
      closeDialog(app);
      toast(app, 'Имя изменено', name);
    },
  });
}

function restoreDialog(app) {
  const node = nodeOf(app.state, app.state.dialog.id);
  const name =
    app.state.dialog.name ?? freeName(app.state, node.parent, withSuffix(node.name, 'возвращён'));
  app.state.dialog.name = name;
  return nameDialog(app, {
    title: `Вернуть «${node.name}»`,
    label: 'Вернуть под именем',
    action: 'Вернуть',
    parent: node.parent,
    except: node.id,
    before: h(
      'p',
      null,
      `Пока файл был в корзине, в папке «${nodeOf(app.state, node.parent).name}» появился другой с тем же именем. Он останется как есть.`,
    ),
    save: (chosen) => {
      app.update((state) => {
        node.name = chosen;
        node.trash = null;
        passed(state, 'trash');
      });
      closeDialog(app);
      toast(app, `«${chosen}» снова в папке`, 'Версии и доступ сохранились', {
        label: 'Показать',
        run: () => app.go('folder', node.parent),
      });
    },
  });
}

function trashDialog(app) {
  const { ids } = app.state.dialog;
  const [first] = ids;
  const folders = ids.some((id) => nodeOf(app.state, id).kind === 'folder');
  const remove = () => {
    const [place, open] = app.state.route.path;
    const { parent } = nodeOf(app.state, first);
    app.update((state) => {
      const { name: by } = persona(state);
      for (const id of ids) nodeOf(state, id).trash = { at: now(), by };
      state.selected.clear();
    });
    closeDialog(app);
    if (ids.includes(open) && place !== 'trash') app.go('folder', parent);
    toast(app, `В корзине: ${countOf(app.state, ids)}`, 'Вернуть можно в течение 30 дней', {
      label: 'Открыть корзину',
      run: () => app.go('trash'),
    });
  };
  return dialogFrame(app, {
    title:
      ids.length === 1
        ? `Удалить «${nodeOf(app.state, first).name}»?`
        : `Удалить ${countOf(app.state, ids)}?`,
    body: [
      h('p', null, `Удалённое уйдёт в корзину на 30 дней${folders ? ', папка целиком' : ''}.`),
      h('p', null, 'Ссылки перестанут открываться сразу у всех, кому открыт доступ.'),
    ],
    actions: [cancel(app), button('Удалить в корзину', remove, { look: 'danger' })],
  });
}

/** Folders the items may go to, with the way to each. */
function targets(state, ids) {
  const parents = new Set(ids.map((id) => nodeOf(state, id).parent));
  return state.nodes.filter(
    (node) =>
      node.kind !== 'file' &&
      visible(state, node) &&
      rights(state, node).edit &&
      !(parents.size === 1 && parents.has(node.id)) &&
      !ids.some((id) => inside(state, node, id)),
  );
}

/** People who will see the items after the move and do not see them now. */
function newcomers(state, ids, target) {
  const before = new Set(ids.flatMap((id) => access(state, nodeOf(state, id)).map((g) => g.who)));
  return access(state, nodeOf(state, target))
    .map((grant) => grant.who)
    .filter((who) => !before.has(who));
}

function moveNote(state, ids, target) {
  const names = ids.map((id) => nodeOf(state, id));
  const clash = names.find((node) => taken(state, target, node.name));
  if (clash) return { stop: true, text: `В этой папке уже есть «${clash.name}».` };
  const extra = newcomers(state, ids, target);
  if (!extra.length) return { text: 'Новых читателей не появится.' };
  const allowed = names.every((node) => rights(state, node).manage);
  return allowed
    ? { text: `После переноса это увидят ещё: ${extra.join(', ')}.` }
    : {
        stop: true,
        text: `Это увидят ещё: ${extra.join(', ')}. Перенести может только владелец.`,
      };
}

function moveDialog(app) {
  const { state } = app;
  const { ids, target } = state.dialog;
  const verdict = target ? moveNote(state, ids, target) : null;
  const move = () => {
    app.update((next) => {
      for (const id of ids) nodeOf(next, id).parent = target;
      next.selected.clear();
    });
    closeDialog(app);
    toast(app, `Перемещено: ${countOf(state, ids)}`, `Теперь в «${nodeOf(state, target).name}»`, {
      label: 'Показать',
      run: () => app.go('folder', target),
    });
  };
  return dialogFrame(app, {
    title: `Переместить ${countOf(state, ids)}`,
    body: [
      h(
        'div',
        { class: 'targets', role: 'radiogroup', 'aria-label': 'Куда' },
        targets(state, ids).map((node) =>
          choice('radio', {
            name: 'target',
            label: node.name,
            note: pathOf(state, node) || (node.personal ? 'Личные' : 'Пространство'),
            checked: node.id === target,
            onChange: () => app.update((next) => (next.dialog.target = node.id)),
          }),
        ),
      ),
      verdict
        ? h(
            'p',
            { class: verdict.stop ? 'pa-help pa-help--err' : 'note', role: 'status' },
            verdict.text,
          )
        : null,
    ],
    actions: [
      cancel(app),
      button('Переместить', move, { look: 'primary', disabled: !verdict || verdict.stop }),
    ],
  });
}

const POLICIES = [
  ['both', 'Сохранить оба', 'Новый файл получит номер в имени'],
  ['version', 'Сделать новой версией', 'Прежнее содержимое останется в истории'],
  ['skip', 'Пропустить', 'На сервере ничего не изменится'],
];

function clashChoice(app, clashes, policy) {
  const names = clashes.map((file) => `«${file.name}»`);
  const shown = names.slice(0, 2).join(', ');
  const rest = names.length > 2 ? ` и ещё ${names.length - 2}` : '';
  return h('fieldset', { class: 'clash' }, [
    h('legend', null, `Уже есть в папке: ${shown}${rest}`),
    POLICIES.map(([id, label, note]) =>
      choice('radio', {
        name: 'policy',
        label,
        note,
        checked: id === policy,
        onChange: () => app.update((state) => (state.dialog.policy = id)),
      }),
    ),
  ]);
}

function uploadCheck(app, check, policy) {
  if (!check.files.length)
    return h(
      'p',
      { class: 'pa-help pa-help--warn', role: 'status' },
      'В папке нет файлов. Выберите другую.',
    );
  return [
    facts([
      ['Объём', `${plural(check.files.length, FILES)}, ${size(check.mb)}`],
      ['Место', 'Хватит: свободно 286 ГБ'],
      check.known && ['Папка', 'Уже есть, файлы добавятся в неё'],
      check.renamed.length && [
        'Имена',
        `«${check.renamed[0].was}» сохраним как «${check.renamed[0].name}»: с двоеточием файл не откроется на Windows`,
      ],
    ]),
    check.clashes.length ? clashChoice(app, check.clashes, policy) : null,
  ];
}

function uploadDialog(app) {
  const { parent, source = 'networks', policy = 'both' } = app.state.dialog;
  const chosen = SOURCES.find((item) => item.id === source);
  const check = checkUpload(app.state, parent, chosen);
  const count = check.files.length - (policy === 'skip' ? check.clashes.length : 0);
  const start = () => {
    closeDialog(app);
    startUpload(app, parent, chosen, policy);
    app.go('transfers');
  };
  return dialogFrame(app, {
    title: `Загрузить в «${nodeOf(app.state, parent).name}»`,
    body: [
      h(
        'p',
        { class: 'demo-aside' },
        'В макете источник выбирается из списка. В продукте откроется выбор на компьютере, файлы можно и перетащить.',
      ),
      h(
        'div',
        { class: 'stack', role: 'radiogroup', 'aria-label': 'Что загрузить' },
        SOURCES.map((item) =>
          choice('radio', {
            name: 'source',
            label: item.label,
            checked: item.id === source,
            onChange: () => app.update((state) => (state.dialog.source = item.id)),
          }),
        ),
      ),
      uploadCheck(app, check, policy),
    ],
    actions: [
      cancel(app),
      button(count ? `Загрузить ${plural(count, FILES)}` : 'Загрузить', start, {
        look: 'primary',
        disabled: !count,
      }),
    ],
  });
}

const KEYS = [
  ['↑ ↓', 'Идти по списку'],
  ['Enter', 'Открыть папку или файл'],
  ['Пробел', 'Выбрать, со стрелками и Shift несколько'],
  ['F2', 'Переименовать'],
  ['Delete', 'Удалить в корзину'],
  ['/', 'Поиск по имени'],
  ['Backspace', 'На папку выше'],
  ['Ctrl + S', 'Сохранить в открытой программе'],
  ['Esc', 'Снять выбор или закрыть окно'],
];

const keysDialog = (app) =>
  dialogFrame(app, {
    title: 'Клавиши',
    body: h(
      'dl',
      { class: 'keys' },
      KEYS.map(([key, text]) =>
        h('div', { key }, [h('dt', null, h('kbd', { class: 'pa-kbd' }, key)), h('dd', null, text)]),
      ),
    ),
    actions: [cancel(app, 'Закрыть')],
  });

const DIALOGS = {
  folder: folderDialog,
  rename: renameDialog,
  restore: restoreDialog,
  trash: trashDialog,
  move: moveDialog,
  upload: uploadDialog,
  access: accessDialog,
  program: programDialog,
  version: versionDialog,
  keys: keysDialog,
};

export const dialogOf = (app) => (app.state.dialog ? DIALOGS[app.state.dialog.kind](app) : null);
