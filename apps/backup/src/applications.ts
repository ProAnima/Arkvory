import type { BackupApplication } from './application.js';
import { registry } from './registry-application.js';

export const applications: readonly BackupApplication[] = [registry];
