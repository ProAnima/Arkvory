import { clearAccount } from './account-view.js';
import { describeCredential } from './feedback.js';
import type { Credential } from './feedback.js';
import { showGuideConnection } from './guides.js';
import { arrangeShell } from './shell.js';

interface RepositoryStorage {
  connect: (repository: string) => Promise<void>;
  clear: () => void;
}

/**
 * Separates the credential (who is signed in) from the state of the chosen repository. Another
 * repository clears the list but keeps a valid sign-in.
 */
export function installConnectionState(storage: RepositoryStorage, repository: HTMLInputElement) {
  let credential: Credential = 'none';
  return {
    session(next: Credential) {
      const active = next !== 'none';
      credential = next;
      describeCredential(next);
      // Signed out, a screen with data is the sign-in page (sign-in.css reads this).
      document.documentElement.dataset['session'] = active ? 'active' : 'none';
      if (!active) {
        clearAccount();
        // The rights of the next person are not known yet (registry-rights.ts).
        delete document.documentElement.dataset['upload'];
      }
      arrangeShell();
      showGuideConnection(active);
    },
    repository(connected: boolean) {
      // Nobody waits here: the storage panels and the mirror badge keep their own state, and
      // the badge reads again after a failure.
      if (connected) void storage.connect(repository.value).catch(() => undefined);
      else storage.clear();
    },
    credential: () => credential,
  };
}
