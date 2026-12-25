import type { MessageKey } from './messages.js';
import { message } from './i18n.js';
import { describeError, errorReference } from './error-keys.js';
import type { Credential } from './error-keys.js';
import { clearReference, showReference } from './error-reference.js';
export { UiError } from './error-keys.js';
export type { Credential } from './error-keys.js';
// The page has exactly one active credential; 401 wording depends on how it was obtained.
let credential: Credential = 'none';
export function describeCredential(next: Credential) {
  credential = next;
}
export function errorKey(error: unknown): MessageKey {
  return describeError(error, credential);
}
/** How long a notice about something done stays; a failure stays until it is closed. */
const NOTICE_MS = 6000;
let leaving: ReturnType<typeof setTimeout> | undefined;
function raise(bar: HTMLElement, passing: boolean) {
  clearTimeout(leaving);
  bar.hidden = false;
  // In the sign-in card a notice says what to do next, so it waits with the form.
  if (!passing || bar.closest('.sign-in')) return;
  leaving = setTimeout(() => {
    if (bar.matches(':hover, :focus-within')) raise(bar, true);
    else bar.hidden = true;
  }, NOTICE_MS);
}
/** Any new message replaces the previous error reference of the same node. */
export function feedback(
  node: HTMLElement,
  key: MessageKey,
  params: Readonly<Record<string, string | number>> = {},
  tone: 'info' | 'success' | 'error' = 'info',
) {
  node.dataset['tone'] = tone;
  if (node.id === 'status' && node.parentElement) raise(node.parentElement, tone !== 'error');
  message(node, key, params);
  clearReference(node);
}
/**
 * Progress the screen already shows (a search running, rows loaded, an artifact opened): the
 * status text follows, but the bar is not raised for it. Results and failures use feedback.
 */
export function quietFeedback(
  node: HTMLElement,
  key: MessageKey,
  params: Readonly<Record<string, string | number>> = {},
) {
  node.dataset['tone'] = 'info';
  message(node, key, params);
  clearReference(node);
}
/** The one way to show a failure: localized text plus request ID and Retry-After if known. */
export function showFailure(node: HTMLElement, error: unknown, key = errorKey(error)) {
  feedback(node, key, {}, 'error');
  showReference(node, errorReference(error));
}
