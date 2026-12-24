import type { ApiApplication } from './application.js';
import { registry } from './registry-application.js';

export const applications: readonly ApiApplication[] = [registry];
