import { element } from './dom.js';

/** The window the question is open for, so that closing it closes the question too. */
let asking: HTMLDialogElement | undefined;

/**
 * "Close without saving?" (ProAnima Brand, rules dlg-keep and dlg-how). Resolves true only for
 * the explicit "Close without saving"; "Keep editing" has the focus, and Escape on the question
 * keeps the input as well.
 */
function askDiscard(owner: HTMLDialogElement): Promise<boolean> {
  const ask = element('unsaved-confirm', HTMLDialogElement);
  if (ask.open) return Promise.resolve(false);
  const keep = element('unsaved-keep', HTMLButtonElement),
    discard = element('unsaved-discard', HTMLButtonElement);
  return new Promise((resolve) => {
    let answer = false;
    keep.onclick = () => {
      ask.close();
    };
    discard.onclick = () => {
      answer = true;
      ask.close();
    };
    ask.addEventListener(
      'close',
      () => {
        keep.onclick = null;
        discard.onclick = null;
        asking = undefined;
        resolve(answer);
      },
      { once: true },
    );
    asking = owner;
    ask.showModal();
    keep.focus();
  });
}

/**
 * A modal window with fields the person types into. It is opened with showModal() and has no
 * `closedby`, so a click on the backdrop does nothing; its own Cancel or Close buttons close it at
 * once. Escape on a changed window (`dirty`) asks first, and `discarded` runs before the window
 * closes on "Close without saving". An unchanged window closes on Escape without a question.
 */
export function guardUnsaved(
  dialog: HTMLDialogElement,
  dirty: () => boolean,
  discarded: () => void = () => undefined,
) {
  dialog.addEventListener('cancel', (event) => {
    if (!dirty()) return;
    event.preventDefault();
    void askDiscard(dialog).then((discard) => {
      if (!discard || !dialog.open) return;
      discarded();
      dialog.close();
    });
  });
  // Closed for another reason (sign-out, another key): the question about it goes too.
  dialog.addEventListener('close', () => {
    if (asking === dialog) element('unsaved-confirm', HTMLDialogElement).close();
  });
}
