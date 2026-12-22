import { element } from './dom.js';
import { readPreference, savePreference } from './preferences.js';
import { isView, type View } from './routes.js';
import { holdForTour, installTour, startTour, stopTour, tourShown } from './tour.js';
import { TOURS, tourOf, type TourId } from './tours.js';

/** The tour of the screen that was in front when the person asked; nothing if it changed. */
type Settled = () => boolean;

// The brand's setting `tours` (standard.settings): on unless the person turned it off.
export function toursEnabled() {
  return readPreference('tours') !== 'false';
}
export function setToursEnabled(enabled: boolean) {
  savePreference('tours', String(enabled));
}

/** Tours this browser has finished or skipped: they no longer open by themselves. */
export function seenTours(): ReadonlySet<TourId> {
  try {
    const value: unknown = JSON.parse(readPreference('toursSeen') ?? '[]');
    if (!Array.isArray(value)) return new Set();
    return new Set(
      value.filter((id): id is TourId => typeof id === 'string' && Object.hasOwn(TOURS, id)),
    );
  } catch {
    return new Set();
  }
}
function markSeen(id: TourId) {
  savePreference('toursSeen', JSON.stringify([...new Set([...seenTours(), id])]));
}
/** "Show tours again": every tour opens by itself once more, the first run included. */
export function forgetTours() {
  savePreference('toursSeen', '[]');
}

function currentView(): View | undefined {
  const screen = document.documentElement.dataset['screen'] ?? '';
  return isView(screen) ? screen : undefined;
}
function signedIn() {
  return document.documentElement.dataset['session'] === 'active';
}

function run(id: TourId) {
  return startTour(TOURS[id], () => {
    markSeen(id);
  });
}

/** Lists, rows and sections arrive after the screen: the tour waits for the page to settle. */
const SETTLE_MS = 600;

/**
 * Tours open by themselves once per browser: the first run on the first screen after sign-in, a
 * screen's own tour the first time it is opened later. Never over an open window, never when the
 * person turned tours off; "Show the tour" opens the tour of the screen at any time.
 */
export function installTours() {
  installTour();
  const button = element('tour-start', HTMLButtonElement);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let release: (() => void) | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    release?.();
    release = undefined;
  };
  const schedule = (view: View, settled: Settled) => {
    cancel();
    const seen = seenTours();
    const id: TourId | undefined = !seen.has('console') ? 'console' : tourOf(view);
    if (!id || seen.has(id) || !toursEnabled()) return;
    // Until it starts, the statistics question and other waiting steps hold back.
    release = holdForTour();
    timer = setTimeout(() => {
      timer = undefined;
      if (settled() && !tourShown() && !document.querySelector('dialog[open]')) run(id);
      release?.();
      release = undefined;
    }, SETTLE_MS);
  };
  let shown: View | undefined;
  const sync = () => {
    const view = currentView();
    const active = signedIn();
    // Another screen: a tour of the previous one has nothing left to point at.
    if (view !== shown) stopTour();
    shown = view;
    button.hidden = !active || !view || !tourOf(view);
    if (!active) {
      cancel();
      stopTour();
      return;
    }
    if (!view) return;
    schedule(view, () => currentView() === view && signedIn());
  };
  button.onclick = () => {
    const view = currentView();
    const id = view ? tourOf(view) : undefined;
    if (id) run(id);
  };
  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-screen', 'data-session'],
  });
  sync();
}
