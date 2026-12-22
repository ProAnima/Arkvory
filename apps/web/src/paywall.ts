import { element } from './dom.js';

/**
 * The Arkvory Pro window (ProAnima Brand: the Paywall component, rules pay-trigger, pay-screen,
 * pay-seller, pay-honest). It opens only from a button the person pressed: "What Pro adds" on the
 * Modules page and in Settings, never at start or over work. No seller is connected to Arkvory in
 * the hub, so the window sells nothing and names no price: it says what Pro adds, that buying is
 * not available here yet, how to ask the studio, and how a key is activated on the host.
 * Closing it is one plain step: the cross, "Not now" or Escape.
 */
export function installPaywall() {
  const dialog = element('paywall', HTMLDialogElement);
  const close = () => {
    dialog.close();
  };
  const open = () => {
    if (dialog.open) return;
    for (const details of dialog.querySelectorAll('details')) details.open = false;
    // The studio is asked through the feedback form, which needs a signed-in account.
    element('paywall-ask', HTMLButtonElement).hidden = element(
      'report-open',
      HTMLButtonElement,
    ).hidden;
    dialog.showModal();
    element('paywall-title', HTMLElement).focus();
  };
  element('paywall-title', HTMLElement).tabIndex = -1;
  element('paywall-close', HTMLButtonElement).onclick = close;
  element('paywall-later', HTMLButtonElement).onclick = close;
  // The feedback form goes to the hub (brand rule fb-hub): no mail program, no other form.
  element('paywall-ask', HTMLButtonElement).onclick = () => {
    close();
    element('report-open', HTMLButtonElement).click();
  };
  for (const id of ['pro-open', 'settings-pro'])
    element(id, HTMLButtonElement).addEventListener('click', open);
}
