import type { BackupPart } from '@proanima/arkvory-infrastructure';

/**
 * What the backup process knows of an application: its part of a point instead of its tables
 * (ADR 0106, step V2.3). `applications.ts` lists the applications of the process.
 */
export interface BackupApplication {
  /** The tables a point holds or leaves out, and what a restore changes in their rows. */
  readonly backup: BackupPart;
}
