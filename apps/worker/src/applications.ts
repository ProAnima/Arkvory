import type { WorkerApplication } from './application.js';
import { registry } from './registry-application.js';

export const applications: readonly WorkerApplication[] = [registry];
