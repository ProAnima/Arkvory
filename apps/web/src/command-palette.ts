import type { FoundItem } from './application.js';
import { element } from './dom.js';
import { fileIcon } from './file-kind.js';
import { message, t } from './i18n.js';
import { icon, type IconName } from './icons.js';
import type { MessageKey } from './messages.js';
import { openPages } from './sections.js';

interface Entry {
  readonly name: string;
  /** Where it is: the section of a page, the repository of a file. */
  readonly place: string;
  readonly icon: IconName;
  readonly run: () => void;
}

/** Actions of the console by the button that performs them; a hidden button offers nothing. */
const ACTIONS = [
  ['heading-upload', 'uploadFile', 'upload'],
  ['report-open', 'reportOpen', 'message'],
  ['logout', 'signOut', 'logout'],
] as const satisfies readonly (readonly [string, MessageKey, IconName])[];
const SEARCH_DELAY_MS = 200;
const PAGES_WITHOUT_QUERY = 12;

const matches = (entry: Entry, words: readonly string[]) => {
  const text = `${entry.name} ${entry.place}`.toLocaleLowerCase();
  return words.every((word) => text.includes(word));
};

function pagesAndActions(): Entry[] {
  const pages = openPages().map(({ section, tab }): Entry => {
    const name = tab.querySelector('[data-i18n]')?.textContent ?? '';
    return {
      name,
      place: name === section ? '' : section,
      icon: 'next',
      run: () => {
        tab.click();
      },
    };
  });
  const actions = ACTIONS.flatMap(([id, key, name]): Entry[] => {
    const button = element(id, HTMLButtonElement);
    const offered =
      id !== 'heading-upload' || document.documentElement.dataset['upload'] !== 'refused';
    return button.hidden || button.disabled || !offered
      ? []
      : [
          {
            name: t(key),
            place: '',
            icon: name,
            run: () => {
              button.click();
            },
          },
        ];
  });
  return [...pages, ...actions];
}

function option(entry: Entry, index: number) {
  const row = document.createElement('div');
  row.id = `palette-${String(index)}`;
  row.className = 'palette-item';
  row.setAttribute('role', 'option');
  const name = document.createElement('span');
  name.className = 'palette-name';
  name.textContent = entry.name;
  const place = document.createElement('small');
  place.textContent = entry.place;
  row.append(icon(entry.icon), name, place);
  return row;
}

/**
 * Quick search (Ctrl+K or Cmd+K; ProAnima Brand: CommandPalette): the pages and actions this person
 * has, and files of every repository they may read. The server decides what the search finds.
 */
export function installCommandPalette(
  find: (text: string) => Promise<readonly FoundItem[]>,
  signedIn: () => boolean,
) {
  const dialog = element('palette', HTMLDialogElement);
  const query = element('palette-query', HTMLInputElement);
  const list = element('palette-list', HTMLDivElement);
  const empty = element('palette-empty', HTMLParagraphElement);
  let entries: Entry[] = [];
  let found: Entry[] = [];
  let active = 0;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const select = (index: number) => {
    active = entries.length ? (index + entries.length) % entries.length : 0;
    [...list.children].forEach((row, at) => {
      row.setAttribute('aria-selected', String(at === active));
      if (at === active) row.scrollIntoView({ block: 'nearest' });
    });
    if (entries.length) query.setAttribute('aria-activedescendant', `palette-${String(active)}`);
    else query.removeAttribute('aria-activedescendant');
  };
  const run = (index: number) => {
    const entry = entries[index];
    if (!entry) return;
    dialog.close();
    entry.run();
  };
  const render = () => {
    const words = query.value.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const known = pagesAndActions().filter((entry) => matches(entry, words));
    entries = words.length ? [...found, ...known] : known.slice(0, PAGES_WITHOUT_QUERY);
    list.replaceChildren(
      ...entries.map((entry, index) => {
        const row = option(entry, index);
        row.onclick = () => {
          run(index);
        };
        return row;
      }),
    );
    empty.hidden = entries.length > 0;
    select(0);
  };
  const search = () => {
    const current = ++generation;
    clearTimeout(timer);
    const text = query.value.trim();
    found = [];
    render();
    if (!text) return;
    timer = setTimeout(() => {
      find(text).then(
        (items) => {
          if (current !== generation || !dialog.open) return;
          found = items.map((item) => ({ ...item, icon: fileIcon(item.name), run: item.open }));
          render();
        },
        () => {
          // Pages and actions stay: the list of files has its own search with its own errors.
        },
      );
    }, SEARCH_DELAY_MS);
  };
  const open = () => {
    if (dialog.open || !signedIn() || document.querySelector('dialog[open]')) return;
    query.value = '';
    search();
    dialog.showModal();
    query.focus();
  };
  query.addEventListener('input', search);
  query.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') select(active + 1);
    else if (event.key === 'ArrowUp') select(active - 1);
    else if (event.key === 'Enter' && !event.isComposing) run(active);
    // One press leaves the window; the field alone would only empty itself first.
    else if (event.key === 'Escape') dialog.close();
    else return;
    event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    generation++;
    clearTimeout(timer);
  });
  // A click beside the window closes it: the backdrop belongs to the dialog itself.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  element('palette-open', HTMLButtonElement).onclick = open;
  if (/Mac|iPhone|iPad/.test(navigator.userAgent))
    message(element('palette-shortcut', HTMLElement), 'paletteShortcutMac');
  document.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
}
