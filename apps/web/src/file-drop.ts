import { element } from './dom.js';
import { feedback } from './feedback.js';
import { message } from './i18n.js';
import { openView } from './shell.js';

/** Files of the computer; text and links dragged on the page are left alone. */
const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;

/** A folder arrives as an entry without bytes: an upload of it could only fail. */
function dropped(transfer: DataTransfer) {
  const items = [...transfer.items].filter((item) => item.kind === 'file');
  const files = items.filter((item) => item.webkitGetAsEntry()?.isDirectory !== true);
  return {
    files: files.map((item) => item.getAsFile()).filter((file) => file !== null),
    folders: files.length < items.length,
  };
}

/** Another file field and a dialog take their files themselves. */
function hasOwnField(event: DragEvent) {
  if (event.defaultPrevented) return true;
  const { target } = event;
  return target instanceof HTMLInputElement && target.type === 'file' && target.id !== 'file';
}

/**
 * A file dropped anywhere in the console is uploaded to the chosen repository. Beside every target it
 * does nothing: the browser would leave the console to show it, and an upload would be lost.
 */
export function installFileDrop(repository: HTMLInputElement, send: (files: File[]) => void) {
  const veil = element('drop-veil', HTMLDivElement);
  // A picture of the console itself is dragged as a file as well.
  let own = false;
  document.addEventListener('dragstart', () => {
    own = true;
  });
  document.addEventListener('dragend', () => {
    own = false;
  });
  const ready = () =>
    !own &&
    document.documentElement.dataset['session'] === 'active' &&
    repository.value !== '' &&
    document.documentElement.dataset['upload'] !== 'refused' &&
    document.documentElement.dataset['mirror'] !== 'true' &&
    !element('file', HTMLInputElement).disabled &&
    document.querySelector('dialog[open]') === null;
  const hide = () => {
    veil.hidden = true;
  };
  window.addEventListener('dragover', (event) => {
    if (!carriesFiles(event) || !event.dataTransfer) return;
    if (hasOwnField(event)) {
      hide();
      return;
    }
    event.preventDefault();
    const accepted = ready();
    event.dataTransfer.dropEffect = accepted ? 'copy' : 'none';
    if (accepted && veil.hidden)
      message(element('drop-veil-text', HTMLElement), 'uploadDropHere', {
        repository: repository.value,
      });
    veil.hidden = !accepted;
  });
  // Out of the window there is no other element to enter.
  window.addEventListener('dragleave', (event) => {
    if (event.relatedTarget === null) hide();
  });
  window.addEventListener('drop', (event) => {
    hide();
    if (!carriesFiles(event) || !event.dataTransfer || hasOwnField(event)) return;
    event.preventDefault();
    if (!ready()) return;
    const { files, folders } = dropped(event.dataTransfer);
    if (files.length) {
      openView('upload');
      send(files);
    }
    if (folders) feedback(element('status', HTMLOutputElement), 'uploadFolder', {}, 'error');
  });
}
