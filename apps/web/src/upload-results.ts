import { ArkvoryHttpError } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { errorKey } from './feedback.js';
import { bytesMessage, message } from './i18n.js';

interface UploadedFile {
  readonly name: string;
  readonly size: number;
  readonly open: () => void;
}
export interface RegisteredPackage {
  readonly name: string;
  readonly version: string;
}

export function clearUploadResults() {
  element('upload-results', HTMLUListElement).replaceChildren();
}

/** The files uploaded from this page, the newest first: what became of each and how to open it. */
export function addUploadResult(file: UploadedFile) {
  const row = document.createElement('li');
  row.className = 'upload-result';
  const text = document.createElement('div');
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'link-button';
  name.textContent = file.name;
  name.onclick = file.open;
  const state = document.createElement('p');
  state.className = 'hint';
  message(state, 'uploadedFile');
  const size = document.createElement('span');
  size.className = 'hint';
  bytesMessage(size, file.size);
  text.append(name, state);
  row.append(text, size);
  element('upload-results', HTMLUListElement).prepend(row);
  return {
    registered(value: RegisteredPackage) {
      message(state, 'uploadedPackage', { name: value.name, version: value.version });
    },
    /** The file is stored; only its place among the packages is missing, with the reason. */
    unregistered(error: unknown) {
      if (error instanceof ArkvoryHttpError && error.code === 'invalid_input') {
        message(state, 'uploadedPlain');
        return;
      }
      const reason = document.createElement('span');
      message(reason, errorKey(error));
      const line = document.createElement('span');
      message(line, 'uploadedNotPackage');
      delete state.dataset['i18n'];
      state.replaceChildren(line, ' ', reason);
      state.dataset['tone'] = 'error';
    },
  };
}
