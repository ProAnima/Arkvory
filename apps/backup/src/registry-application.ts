import { registryBackup } from '@proanima/arkvory-infrastructure';
import type { BackupApplication } from './application.js';

/** Registry in the backup process: its tables in every point. */
export const registry: BackupApplication = { backup: registryBackup };
