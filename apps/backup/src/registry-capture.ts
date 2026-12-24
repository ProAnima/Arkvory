import type { CaptureDependencies } from '@proanima/arkvory-application';
import { BackupTables } from '@proanima/arkvory-infrastructure';
import type { FileVault } from '@proanima/arkvory-infrastructure';
import { runAgent as runAgentWith } from './agent.js';
import type { AgentOptions as AgentOptionsWith } from './agent.js';
import { registry } from './registry-application.js';
import { captureDependencies as captureDependenciesWith } from './source.js';
import type { CaptureOptions, CaptureSource } from './source.js';

/**
 * The composition this app exports to tests. Only `main.ts` may take the list of applications, so
 * these two name Registry themselves.
 */
const tables = new BackupTables([registry.backup]);

export type AgentOptions = Omit<AgentOptionsWith, 'tables'>;

export const runAgent = (options: AgentOptions): Promise<void> =>
  runAgentWith({ ...options, tables });

export const captureDependencies = (
  source: CaptureSource,
  vault: FileVault,
  options: Omit<CaptureOptions, 'tables'>,
): CaptureDependencies => captureDependenciesWith(source, vault, { ...options, tables });
