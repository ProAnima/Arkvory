import type { Arguments } from './arguments.js';
import { runCommand } from './commands.js';
import { registry } from './registry-application.js';

/**
 * The public `execute` of this package: the commands of Core and Registry, for callers that know
 * nothing of applications. arkvoryctl itself runs `runCommand` with the list of `applications.ts`.
 */
export function execute(
  args: Arguments,
  signal: AbortSignal,
  progress: (n: number, total: number) => void,
): Promise<unknown> {
  return runCommand(args, signal, progress, [registry]);
}
