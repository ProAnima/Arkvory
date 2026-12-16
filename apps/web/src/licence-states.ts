import type { SystemLicenses } from '@proanima/arkvory-contracts';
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
      : (Object.hasOwn(LICENCE_STATES, state) && LICENCE_STATES[state]) || [
          'licenseUnknown',
          'error',
        ];
  node.className = 'badge';
  if (tone === 'neutral') delete node.dataset['tone'];
  else node.dataset['tone'] = tone;
  message(node, key, key === 'licenseUnknown' && state ? { state } : {});
}

/** Show what the installation has verified. Each module still checks its own permissions. */
export function licenceSummary(node: HTMLElement, { licenses, effectiveTime }: SystemLicenses) {
  node.replaceChildren();
  if (!licenses.length) {
    const empty = document.createElement('span');
    licenceBadge(empty, undefined);
    node.append(empty);
    return;
  }
  const counts = new Map<string, number>();
  const features = new Set<string>();
  const now = Date.parse(effectiveTime);
  for (const licence of licenses) {
    const { state, offlineGraceUntil, graceUntil, notAfter } = licence;
    counts.set(state, (counts.get(state) ?? 0) + 1);
    // Compare both deadlines with server time, never the browser clock.
    if (!offlineGraceUntil || !(Date.parse(offlineGraceUntil) > now)) continue;
    if (state === 'grace') {
      if (!graceUntil || !(Date.parse(graceUntil) > now)) continue;
    } else if (state === 'valid' || state === 'offline-grace') {
      if (notAfter !== null && !(Date.parse(notAfter) > now)) continue;
    } else continue;
    for (const feature of licence.features) features.add(feature);
  }
  const total = document.createElement('span');
  message(total, 'settingsActivationCount', { count: licenses.length });
  const states = document.createElement('div');
  states.className = 'licence-counts';
  for (const state of [...Object.keys(LICENCE_STATES), ...[...counts.keys()].sort()]) {
    const count = counts.get(state);
    if (!count) continue;
    counts.delete(state);
    const group = document.createElement('span');
    const badge = document.createElement('span');
    licenceBadge(badge, state);
    group.append(badge, ' × ', String(count));
    states.append(group);
  }
  const label = document.createElement('span');
  message(label, 'settingsLicensedFeatures');
  const list = document.createElement('bdi');
  list.textContent = [...features].sort().join(', ') || '—';
  const details = document.createElement('div');
  details.append(label, ' ', list);
  node.append(total, states, details);
}
