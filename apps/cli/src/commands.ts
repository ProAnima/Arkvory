import type { CliApplication } from './application.js';
import { query, timed, validateCommand, word } from './arguments.js';
import type { Arguments } from './arguments.js';
import { backupCommand } from './backup-commands.js';
import { CliError } from './errors.js';
import { eventsCommand } from './event-commands.js';
import { moduleCommand } from './modules/module-command.js';
import { loadClientModules } from './modules/module-loader.js';
import { activeProfile, connection, profiles } from './profiles.js';
import type { ConnectionExtras } from './profiles.js';
import { skillCommand } from './skill-command.js';

/** Commands of Core that need a connection; the others are commands of `applications`. */
const remoteCommands = ['doctor', 'operations', 'backup', 'events'];

/**
 * `--transfer auto|strict|core`: the transfer extensions of the client modules enabled for the
 * profile, used when the server offers them (`auto`, the default), required (`strict`), or not
 * loaded at all (`core`). A module that is enabled but refused is reported on stderr and left
 * out; the core transfer is always there in `auto`.
 */
async function transferExtras(
  args: Arguments,
  signal: AbortSignal,
  application: CliApplication | undefined,
): Promise<ConnectionExtras> {
  const mode = args.options.get('transfer') ?? 'auto';
  if (mode !== 'auto' && mode !== 'strict' && mode !== 'core')
    throw new CliError('invalid_transfer');
  // Commands of Core move no content: only an application's load client modules (ADR 0079, 5.11).
  if (mode === 'core' || !application?.movesContent(args)) return {};
  const modules = await loadClientModules(await activeProfile(args), signal);
  for (const refused of modules.refused)
    process.stderr.write(
      `arkvoryctl: client module ${refused.id} ${refused.version} not loaded (${refused.code})\n`,
    );
  return { transferExtensions: modules.extensions, transferMode: mode };
}

/**
 * Runs one command line. `applications` add their commands to those of Core; a word nobody has is
 * refused before the profile is read, and everything a command itself checks comes after it.
 */
export async function runCommand(
  args: Arguments,
  signal: AbortSignal,
  progress: (n: number, total: number) => void,
  applications: readonly CliApplication[],
): Promise<unknown> {
  const command = word(args, 0);
  if (command === 'profile') return profiles(args);
  if (command === 'skill') return skillCommand(args);
  if (command === 'module') return moduleCommand(args);
  const isCore = remoteCommands.includes(command);
  const application = isCore
    ? undefined
    : applications.find(({ commands }) => commands.includes(command));
  if (!isCore && !application) throw new CliError('unknown_command');
  const connected = await connection(args, signal, await transferExtras(args, signal, application));
  if (application) return application.run(args, connected, signal, progress);
  const { client, server, repository } = connected;
  switch (command) {
    case 'backup':
      return backupCommand(args, connected, timed(args, signal));
    case 'events':
      // A tail with --follow runs until Ctrl+C: each request keeps the client's own deadline.
      return eventsCommand(args, connected, signal);
    case 'doctor': {
      const bounded = timed(args, signal);
      validateCommand(args, 1);
      return {
        server,
        repository,
        capabilities: await client.capabilities(bounded),
        permissions: await client.permissions(bounded),
      };
    }
    case 'operations': {
      const bounded = timed(args, signal);
      validateCommand(args, 1, ['after']);
      return client.operations({ ...query(args, ['after']), repository }, bounded);
    }
  }
  throw new CliError('unknown_command');
}
