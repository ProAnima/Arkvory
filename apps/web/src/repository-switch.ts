import { element } from './dom.js';

/**
 * The repository the pages of files work with, chosen from the ones this person may read. The
 * hidden field of the sign-in form keeps the value for every page; this list only shows and
 * changes it.
 */
export function installRepositorySwitch(choose: (repository: string) => void) {
  const field = element('repository', HTMLInputElement);
  const list = element('repository-select', HTMLSelectElement);
  const options = element('repository-options', HTMLDataListElement);
  const sync = () => {
    const names = [...options.options].map((option) => option.value);
    // A link may lead to a repository outside the list: it is shown while it is the chosen one.
    if (field.value && !names.includes(field.value)) names.push(field.value);
    list.replaceChildren(
      ...names.map((name) => {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        return option;
      }),
    );
    list.value = field.value;
  };
  list.onchange = () => {
    choose(list.value);
    // A running upload keeps its repository: the list goes back to it.
    if (field.value !== list.value) list.value = field.value;
    // The page was drawn anew; the arrows of the keyboard go on from the list.
    list.focus({ preventScroll: true });
  };
  field.addEventListener('input', sync);
  new MutationObserver(sync).observe(options, { childList: true });
  sync();
}
