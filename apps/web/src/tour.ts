import { element } from './dom.js';
import { message } from './i18n.js';
import type { MessageKey } from './messages.js';

/** One stop of a guided tour: the part of the screen it points at and what it says about it. */
export interface TourStep {
  /** CSS selector of the part; the first visible match is shown. */
  readonly target: string;
  /** Shown instead when the part is hidden, such as a menu item behind the menu button. */
  readonly fallback?: string;
  readonly title: MessageKey;
  readonly body: MessageKey;
}

export type TourEnd = 'done' | 'skipped';

function visible(node: Element): node is HTMLElement {
  if (!(node instanceof HTMLElement) || node.closest('[hidden]')) return false;
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function find(selector: string | undefined): HTMLElement | undefined {
  if (!selector) return undefined;
  return [...document.querySelectorAll(selector)].find(visible);
}

export function targetOf(step: TourStep): HTMLElement | undefined {
  return find(step.target) ?? find(step.fallback);
}

/*
 * The card stands beside the marked part through CSS anchor positioning (onboarding.css): the
 * part is the anchor, the browser places the card below, above or beside it inside the window
 * and follows scrolling and resizing. No position is computed or written here.
 */

interface Running {
  readonly steps: readonly TourStep[];
  readonly finish: (end: TourEnd) => void;
  readonly returnFocus: Element | null;
  index: number;
  target: HTMLElement | undefined;
}

let running: Running | undefined;
const waiting: (() => void)[] = [];
let pending = 0;

/** True while a tour is shown. */
export function tourShown() {
  return running !== undefined;
}

/** True while a tour is shown or about to start by itself. */
export function tourActive() {
  return running !== undefined || pending > 0;
}

/**
 * Runs `next` once no tour is shown or about to start. The statistics question waits here: it is
 * the last step of the first run (brand rule set-first-run), never on top of a tour.
 */
export function afterTour(next: () => void) {
  if (tourActive()) waiting.push(next);
  else next();
}

/** A tour will start by itself in a moment: what waits for tours keeps waiting until it ends. */
export function holdForTour(): () => void {
  pending++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    pending--;
    flush();
  };
}

function flush() {
  if (tourActive()) return;
  for (const next of waiting.splice(0)) next();
}

const card = () => element('tour', HTMLElement);

function mark(target: HTMLElement | undefined) {
  running?.target?.classList.remove('tour-target');
  if (running) running.target = target;
  target?.classList.add('tour-target');
}

function dots(count: number, index: number) {
  const list = element('tour-dots', HTMLElement);
  list.replaceChildren(
    ...Array.from({ length: count }, (_, at) => {
      const dot = document.createElement('span');
      dot.className = at <= index ? 'pa-step pa-step--done' : 'pa-step';
      return dot;
    }),
  );
}

function show(state: Running) {
  const step = state.steps[state.index];
  const target = step ? targetOf(step) : undefined;
  if (!step || !target) return;
  mark(target);
  const total = state.steps.length;
  message(element('tour-step', HTMLElement), 'tourStep', {
    n: state.index + 1,
    total,
  });
  message(element('tour-title', HTMLElement), step.title);
  message(element('tour-body', HTMLElement), step.body);
  dots(total, state.index);
  element('tour-back', HTMLButtonElement).hidden = state.index === 0;
  const last = state.index === total - 1;
  message(element('tour-next', HTMLButtonElement), last ? 'tourDone' : 'tourNext');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
    behavior: reduce ? 'auto' : 'smooth',
  });
  card().hidden = false;
  element('tour-next', HTMLButtonElement).focus({ preventScroll: true });
}

function end(result: TourEnd) {
  const state = running;
  if (!state) return;
  mark(undefined);
  running = undefined;
  card().hidden = true;
  if (state.returnFocus instanceof HTMLElement && state.returnFocus.isConnected)
    state.returnFocus.focus({ preventScroll: true });
  state.finish(result);
  flush();
}

function move(by: 1 | -1) {
  const state = running;
  if (!state) return;
  let index = state.index + by;
  // A part that disappeared meanwhile (a closed menu, a hidden section) is passed over.
  while (index >= 0 && index < state.steps.length) {
    const step = state.steps[index];
    if (step && targetOf(step)) break;
    index += by;
  }
  if (index >= state.steps.length) {
    end('done');
    return;
  }
  if (index < 0) return;
  state.index = index;
  show(state);
}

/**
 * Shows a tour over the screen. Steps whose part is not on this screen for this person (an
 * administrator's section, a narrow window) are left out; with nothing left, no tour is shown
 * and false is returned. Skip, Escape and Done end it; `finish` is told which one.
 */
export function startTour(steps: readonly TourStep[], finish: (end: TourEnd) => void) {
  if (running) end('skipped');
  const shown = steps.filter((step) => targetOf(step));
  if (shown.length === 0) return false;
  running = {
    steps: shown,
    finish,
    returnFocus: document.activeElement,
    index: 0,
    target: undefined,
  };
  show(running);
  return true;
}

export function stopTour() {
  end('skipped');
}

export function installTour() {
  element('tour-next', HTMLButtonElement).onclick = () => {
    move(1);
  };
  element('tour-back', HTMLButtonElement).onclick = () => {
    move(-1);
  };
  element('tour-skip', HTMLButtonElement).onclick = () => {
    end('skipped');
  };
  // Escape anywhere ends the tour, unless a window on top of it takes the key first.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && running && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      end('skipped');
    }
  });
}
