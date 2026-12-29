import type { UpdateSnapshot } from '@proanima/arkvory-contracts';
import { copyText, element } from './dom.js';
import { clearMessage, message } from './i18n.js';

/** What the page knows of the numbers statistics were sent with; only in this tab's memory. */
export interface InstallNumbers {
  /** The number of the latest snapshot that named one: the next one to become previous. */
  readonly known: string | null;
  /** Numbers that are no longer used and that nobody has closed yet, the latest first. */
  readonly previous: readonly string[];
}
export const noNumbers: InstallNumbers = { known: null, previous: [] };

/**
 * What a snapshot says about the numbers. A number is previous once the updater has confirmed
 * that statistics are off or use another one, whoever changed that: this console, another
 * administrator or `configure`. A request that failed or still waits changes nothing here.
 */
export function followNumbers(
  numbers: InstallNumbers,
  snapshot: Pick<UpdateSnapshot, 'statistics' | 'statisticsInstallId'>,
): InstallNumbers {
  const { known, previous } = numbers;
  const reported = snapshot.statisticsInstallId ?? null;
  // An updater that does not report the number (an older release came back) still says whether
  // statistics are on: while they are, the number it keeps is the one known here.
  if (reported === null && snapshot.statistics !== false) return numbers;
  if (known === null || known === reported) return { known: reported, previous };
  return { known: reported, previous: [known, ...previous] };
}

/** Unchanged text is not written again: the person may have selected it. */
function write(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

/** The button says "copied" this long, as the blocks of commands do. */
const COPIED_MS = 2000;
/** Long enough to be read out; then the text is not there twice for a screen reader. */
const SAID_MS = 7000;

/**
 * The install number on the Privacy page (brand rules stat-number, stat-number-old; ADR 0092):
 * the row under the switch while statistics have a number, and in its place the previous number
 * after they were turned off, until a person closes it. The two never stand together: they are
 * easy to mix up. A previous number is kept nowhere else, so a reload or signing out drops it.
 */
export class InstallNumberView {
  private readonly row = element('install-number', HTMLElement);
  private readonly value = element('install-number-value', HTMLElement);
  private readonly copy = element('install-number-copy', HTMLButtonElement);
  private readonly old = element('install-number-old', HTMLElement);
  private readonly oldValue = element('install-number-old-value', HTMLElement);
  private readonly oldCopy = element('install-number-old-copy', HTMLButtonElement);
  private readonly oldLabel = element('install-number-old-label', HTMLElement);
  private readonly oldHint = element('install-number-old-hint', HTMLElement);
  /** For a screen reader only: what appeared or was copied. The page itself shows both. */
  private readonly said = element('install-number-said', HTMLElement);
  private readonly failure = element('install-number-failure', HTMLOutputElement);
  private numbers = noNumbers;
  private current: string | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private saidTimer: ReturnType<typeof setTimeout> | undefined;

  /** `toggle`: the switch above the numbers, focused after the last message was closed. */
  constructor(private readonly toggle: HTMLInputElement) {
    this.copies(this.copy, this.value);
    this.copies(this.oldCopy, this.oldValue);
    element('install-number-old-close', HTMLButtonElement).onclick = (event) => {
      // The second click of a double click would close the next number before it was read.
      if (event.detail < 2) this.close();
    };
  }

  /** `null`: no updater reports a number; a previous one that was not closed stays. */
  render(snapshot: UpdateSnapshot | null) {
    if (snapshot) this.numbers = followNumbers(this.numbers, snapshot);
    this.current = snapshot?.statisticsInstallId ?? null;
    this.show();
  }

  /** Another person may sign in next: nothing of these numbers stays in the page. */
  clear() {
    this.numbers = noNumbers;
    this.current = null;
    this.show();
    this.say();
  }

  private show() {
    const [previous] = this.numbers.previous;
    const appeared = previous !== undefined && previous !== this.oldValue.textContent;
    const focused = this.row.contains(document.activeElement);
    write(this.oldValue, previous ?? '');
    write(this.value, this.current ?? '');
    this.old.hidden = previous === undefined;
    this.row.hidden = previous !== undefined || this.current === null;
    if (!appeared) return;
    this.settle();
    this.say(this.oldLabel, this.oldHint);
    if (focused) this.oldCopy.focus();
  }

  private close() {
    this.numbers = { ...this.numbers, previous: this.numbers.previous.slice(1) };
    this.settle();
    this.show();
    // The next number takes the same place, and the focus stays on its close button.
    if (!this.old.hidden) return;
    const heading = element('page-title', HTMLElement);
    (this.row.hidden ? (this.toggle.disabled ? heading : this.toggle) : this.copy).focus();
  }

  private copies(button: HTMLButtonElement, value: HTMLElement) {
    button.onclick = () => {
      copyText(value.textContent).then(
        () => {
          this.settle();
          message(button, 'installNumberCopied');
          this.say(button);
          this.copiedTimer = setTimeout(() => {
            this.settle();
          }, COPIED_MS);
        },
        () => {
          // Without HTTPS there is no clipboard: the number is selected for Ctrl+C.
          getSelection()?.selectAllChildren(value);
          message(this.failure, 'copyFailed');
        },
      );
    };
  }

  /** Reads out what these parts of the page say, already in its language. */
  private say(...parts: readonly HTMLElement[]) {
    clearTimeout(this.saidTimer);
    this.said.replaceChildren(
      ...parts.map((part) => {
        const line = document.createElement('p');
        line.textContent = part.textContent;
        return line;
      }),
    );
    this.saidTimer = setTimeout(() => {
      this.said.replaceChildren();
    }, SAID_MS);
  }

  /** Both buttons say "Copy" again, and what an earlier copy failed with is over. */
  private settle() {
    clearTimeout(this.copiedTimer);
    message(this.copy, 'installNumberCopy');
    message(this.oldCopy, 'installNumberCopy');
    clearMessage(this.failure);
  }
}
