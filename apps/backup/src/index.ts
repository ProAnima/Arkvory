// Composition used by the CLI; exported for argument and acceptance tests only.
export { parseArguments, exitCodeFor, usage } from './arguments.js';
export type { BackupCommand } from './arguments.js';
export { sourceConfig, agentConfig } from './config.js';
export type { SourceConfig, AgentConfig } from './config.js';
export { runAgent, captureDependencies } from './registry-capture.js';
export type { AgentOptions } from './registry-capture.js';
export { openCaptureSource, openVault } from './source.js';
export type { CaptureSource } from './source.js';
