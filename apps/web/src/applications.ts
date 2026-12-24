import type { WebApplication } from './application.js';
import { registry } from './registry-application.js';

export const applications: readonly WebApplication[] = [registry];
