import type { CliApplication } from './application.js';
import { registry } from './registry-application.js';

export const applications: readonly CliApplication[] = [registry];
