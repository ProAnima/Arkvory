import { element } from './dom.js';
const fields = ['query', 'filter-label', 'filter-metadata-key', 'filter-metadata-value'];
export function catalogFilter() {
  const key = element('filter-metadata-key', HTMLInputElement).value;
  return {
    q: element('query', HTMLInputElement).value,
    label: element('filter-label', HTMLInputElement).value,
    ...(key
      ? {
          metadataKey: key,
          metadataValue: element('filter-metadata-value', HTMLInputElement).value,
        }
      : {}),
  };
}
const TYPING_MS = 250;
/** A button that shows the rarely used filters below the search field. */
export function installFilterToggle(buttonId: string, fieldsId: string) {
  const button = element(buttonId, HTMLButtonElement);
  const more = element(fieldsId, HTMLFieldSetElement);
  button.onclick = () => {
    more.hidden = !more.hidden;
    button.setAttribute('aria-expanded', String(!more.hidden));
    if (!more.hidden) more.querySelector<HTMLElement>('input, select')?.focus();
  };
}
/** Runs once typing stops, so that one word is one request. */
export function afterTyping(action: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
  };
  const start = () => {
    stop();
    timer = setTimeout(action, TYPING_MS);
  };
  return { start, stop };
}
/** The list follows the fields while a person types; `cancel` ends a search that has not begun. */
export function installCatalogFilter(search: () => void) {
  const clearSearch = element('search-clear', HTMLButtonElement);
  const updateSearch = () => {
    element('filter-metadata-key', HTMLInputElement).required = Boolean(
      element('filter-metadata-value', HTMLInputElement).value,
    );
    clearSearch.disabled = !fields.some((id) => element(id, HTMLInputElement).value);
  };
  const typing = afterTyping(() => {
    if (element('search', HTMLFormElement).checkValidity()) search();
  });
  for (const id of fields)
    element(id, HTMLInputElement).addEventListener('input', () => {
      updateSearch();
      typing.start();
    });
  installFilterToggle('filters-toggle', 'catalog-filters');
  clearSearch.onclick = () => {
    typing.stop();
    for (const id of fields) element(id, HTMLInputElement).value = '';
    updateSearch();
    search();
  };
  return { cancel: typing.stop };
}
