import { message } from './i18n.js';

/** Keep the real file input and native picker, but localize its in-page presentation. */
export function initializeFileInputs() {
  // A hidden input is driven by its own button (feedback screenshots): nothing to present.
  for (const input of document.querySelectorAll<HTMLInputElement>(
    'input[type="file"]:not([hidden])',
  )) {
    const control = document.createElement('span');
    control.className = 'file-control';
    const action = document.createElement('span');
    action.className = 'file-control-action';
    action.setAttribute('aria-hidden', 'true');
    message(action, 'fileBrowse');
    const selection = document.createElement('span');
    selection.className = 'file-control-selection';
    selection.setAttribute('aria-live', 'polite');
    const refresh = () => {
      const [file, ...others] = input.files ?? [];
      if (others.length) message(selection, 'filesSelected', { count: others.length + 1 });
      else if (file) {
        delete selection.dataset['i18n'];
        selection.textContent = file.name;
      } else message(selection, 'fileNotSelected');
    };
    input.replaceWith(control);
    control.append(input, action, selection);
    input.addEventListener('change', refresh);
    input.form?.addEventListener('reset', (event) => {
      // The reset event precedes the browser's clearing of FileList.
      queueMicrotask(() => {
        if (!event.defaultPrevented) refresh();
      });
    });
    refresh();
  }
}
