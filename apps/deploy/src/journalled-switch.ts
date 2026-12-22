import { isUnconfirmedTermination } from './process.js';

/** One replacement under `journal.json` while the services are stopped: a release or Node.js. */
export interface JournalledSwitch {
  stop(): Promise<void>;
  /** Puts the new version in place; the services are stopped. */
  activate(): Promise<void>;
  /** Puts the previous version back; also called when `activate` never ran. */
  restore(): Promise<void>;
  /** Starts the services on whichever version is in place and waits until they are ready. */
  start(version: 'next' | 'previous'): Promise<void>;
  journal(phase: string): Promise<void>;
}
/** How the messages of a failed switch name it: "Update failed; previous release restored". */
export interface SwitchNames {
  readonly action: string;
  readonly previous: string;
}

/**
 * Stop, switch, start, prove readiness, commit; any failure puts the previous version back and
 * proves that it is ready. Everything that can fail without stopping the services (download,
 * verification, extraction) belongs before this call.
 */
export async function switchUnderJournal(
  port: JournalledSwitch,
  names: SwitchNames,
): Promise<void> {
  const settle = async (phase: string): Promise<boolean> => {
    try {
      await port.journal(phase);
      return true;
    } catch {
      return false;
    }
  };
  await port.journal('prepared');
  try {
    await port.stop();
    await port.journal('stopped');
    await port.activate();
    await port.start('next');
    await port.journal('committed');
  } catch (error) {
    // A timed-out command may still mutate the installation. Do not race it with rollback;
    // exclusive() retains the operation lock until the operator has fenced that process.
    if (isUnconfirmedTermination(error)) {
      await settle('recovery-required');
      throw error;
    }
    // A full/broken journal disk must not prevent restoring stopped services. The durable
    // prepared/stopped record already identifies the previous version for manual recovery.
    await settle('rolling-back');
    try {
      await port.stop();
      await port.restore();
      await port.start('previous');
    } catch (rollbackError) {
      await settle('recovery-required');
      if (isUnconfirmedTermination(rollbackError)) throw rollbackError;
      throw new Error(`${names.action} and rollback failed; inspect services and journal.json`, {
        cause: rollbackError,
      });
    }
    if (!(await settle('rolled-back')))
      throw new Error(
        `${names.action} failed; ${names.previous} restored but recovery journal could not be saved; inspect journal.json before retrying`,
        { cause: error },
      );
    throw new Error(`${names.action} failed; ${names.previous} restored`, { cause: error });
  }
}
