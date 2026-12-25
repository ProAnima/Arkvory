import { element } from './dom.js';

/** Own the interaction lock, including navigation away while bytes are still in flight. */
export function installUploadControls(active: () => boolean) {
  window.addEventListener('beforeunload', (event) => {
    if (active()) event.preventDefault();
  });
  return (busy: boolean) => {
    for (const id of ['connection-fields', 'key-fields'])
      element(id, HTMLFieldSetElement).disabled = busy;
    element('repository-select', HTMLSelectElement).disabled = busy;
    element('logout', HTMLButtonElement).disabled = busy;
    for (const formId of ['login', 'change-password'])
      for (const input of element(formId, HTMLFormElement).querySelectorAll<
        HTMLInputElement | HTMLButtonElement
      >('input, button'))
        input.disabled = busy;
    element('upload-submit', HTMLButtonElement).disabled = busy;
    element('cancel', HTMLButtonElement).disabled = !busy;
    for (const id of ['file', 'upload-id', 'idempotency'])
      element(id, HTMLInputElement).disabled = busy;
    element('new-upload', HTMLButtonElement).disabled = busy;
  };
}
