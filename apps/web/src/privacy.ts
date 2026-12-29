import type { UpdateSnapshot } from '@proanima/arkvory-contracts';
import { element } from './dom.js';
import { clearMessage, message } from './i18n.js';
import { InstallNumberView } from './privacy-install-number.js';
import { showView } from './shell.js';
import { afterTour } from './tour.js';

/** Queues an administrator's statistics answer with the host updater; failures go to `output`. */
export type StatisticsSender = (enabled: boolean, output: HTMLOutputElement) => Promise<void>;

const STALE_MS = 5 * 60000;

/**
 * The Privacy page and the statistics question (ADR 0092). The host updater keeps the answer and
 * reports it in the update snapshot: while nobody has answered, an administrator is asked with two
 * equal choices; the switch sends a change at once, without a Save button. Until the answer
 * arrives nothing is sent to the studio, so a closed console or a lost request changes nothing.
 */
export class PrivacyConsole {
  readonly nav = element('privacy-nav', HTMLButtonElement);
  private readonly toggle = element('privacy-statistics', HTMLInputElement);
  private readonly number = new InstallNumberView(this.toggle);
  private readonly output = element('privacy-status', HTMLOutputElement);
  private readonly dialog = element('statistics-consent', HTMLDialogElement);
  private answering = false;
  /** The question waits for a tour; render() must not queue it twice. */
  private asking = false;
  /** Nobody has answered yet, as the latest snapshot says. */
  private unanswered = false;
  constructor(private readonly send: StatisticsSender) {
    this.toggle.onchange = () => {
      void this.answer(this.toggle.checked);
    };
    element('statistics-consent-yes', HTMLButtonElement).onclick = () => {
      this.choose(true);
    };
    element('statistics-consent-no', HTMLButtonElement).onclick = () => {
      this.choose(false);
    };
    // Escape is not a third answer: the question stays until one of the two is chosen.
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
    });
  }
  private choose(enabled: boolean) {
    this.dialog.close();
    void this.answer(enabled);
  }
  private async answer(enabled: boolean) {
    this.answering = true;
    this.toggle.disabled = true;
    try {
      await this.send(enabled, this.output);
    } finally {
      this.answering = false;
    }
  }
  /** `pending`: a request of this or another console still waits for the host updater. */
  render(snapshot: UpdateSnapshot | null, pending: boolean) {
    // Updaters before ADR 0092 do not report the question: nothing to show or change.
    if (!snapshot || snapshot.statisticsAsked === undefined) {
      this.nav.hidden = true;
      this.number.render(null);
      this.close();
      return;
    }
    this.nav.hidden = false;
    const stale = Date.now() - Date.parse(snapshot.heartbeatAt) > STALE_MS;
    const waiting = pending || stale || this.answering;
    if (!this.answering) this.toggle.checked = snapshot.statistics === true;
    this.toggle.disabled = waiting;
    this.number.render(snapshot);
    if (stale) message(this.output, 'updateStale');
    else if (pending) message(this.output, 'updatePending');
    else clearMessage(this.output);
    this.unanswered = snapshot.statisticsAsked === null;
    if (snapshot.statisticsAsked === null && !waiting && !this.dialog.open && !this.asking)
      this.ask();
    else if (snapshot.statisticsAsked !== null) this.close();
  }
  /**
   * Focus starts on the question, not on either answer, so neither is the default. The question
   * is the last step of the first run (brand rule set-first-run): it waits for a tour to end.
   */
  private ask() {
    this.asking = true;
    afterTour(() => {
      this.asking = false;
      if (this.dialog.open || this.nav.hidden || !this.unanswered) return;
      this.dialog.showModal();
      element('statistics-consent-title', HTMLElement).focus();
    });
  }
  /** The updater cannot be reached: keep what is shown, change nothing. */
  disable() {
    this.toggle.disabled = true;
  }
  private close() {
    if (this.dialog.open) this.dialog.close();
  }
  clear() {
    this.unanswered = false;
    this.nav.hidden = true;
    this.close();
    this.toggle.checked = false;
    this.toggle.disabled = true;
    this.number.clear();
    clearMessage(this.output);
    if (!element('privacy-panel', HTMLElement).hidden) showView('catalog');
  }
}
