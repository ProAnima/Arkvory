import { message } from './i18n.js';
import type { MessageKey } from './messages.js';

export type Tone = 'success' | 'warning' | 'error' | 'neutral';

/**
 * Licence states of the extension API (the contract with Arkvory Pro) in words: the states that
 * have a word in ProAnima Brand (`standard.licence.states`) show that word. Later servers may add
 * states; an unknown one is shown as not valid, as the contract says.
 */
export const LICENCE_STATES: Readonly<Record<string, readonly [MessageKey, Tone]>> = {
  valid: ['licenseValid', 'success'],
  'offline-grace': ['licenseOfflineGrace', 'warning'],
  grace: ['licenseGrace', 'warning'],
  mismatch: ['licenseMismatch', 'warning'],
  expired: ['licenseExpired', 'error'],
  revoked: ['licenseRevoked', 'error'],
  invalid: ['licenseInvalid', 'error'],
};

/** The brand's status badge for a licence state; no state at all is "No licence". */
export function licenceBadge(node: HTMLElement, state: string | undefined) {
  const [key, tone]: readonly [MessageKey, Tone] =
    state === undefined
      ? ['licenseNoneState', 'neutral']
      : (LICENCE_STATES[state] ?? ['licenseUnknown', 'error']);
  node.className = 'badge';
  if (tone === 'neutral') delete node.dataset['tone'];
  else node.dataset['tone'] = tone;
  message(node, key, key === 'licenseUnknown' && state ? { state } : {});
}
