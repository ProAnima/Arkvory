import type { McpServer } from '@modelcontextprotocol/server';
import type { Arguments } from './arguments.js';
import type { KeyActions, ToolContext } from './mcp/context.js';
import type { connection } from './profiles.js';

/**
 * What arkvoryctl knows of an application: its commands and its MCP tools, one entrance instead
 * of their separate parts (ADR 0106, step V2.3). `applications.ts` lists the applications.
 */
export interface CliApplication {
  /**
   * The first words of its commands. A command of Core with the same word goes first; a word
   * nobody has ends as `unknown_command` before the profile is read.
   */
  readonly commands: readonly string[];
  /**
   * Whether this command line moves content. Only then are the client modules of the profile
   * loaded, before the connection is made (ADR 0079, 5.11).
   */
  readonly movesContent: (args: Arguments) => boolean;
  /**
   * Runs one of `commands`. It checks its own subcommand, arguments and options before the first
   * request. The result is printed as JSON; a `Rendered` one has a text and an exit code as well.
   */
  readonly run: RunCommand;
  readonly tools: ApplicationTools;
}

/**
 * `signal` is the interruption by the user only: a command that is not a transfer sets its own
 * deadline from `--timeout`, see `timed`. `progress` tells how many bytes of a file are through.
 */
export type RunCommand = (
  args: Arguments,
  connected: Connection,
  signal: AbortSignal,
  progress: (bytes: number, total: number) => void,
) => Promise<unknown>;

/** The client for the server and repository of the command line, or of the profile. */
export type Connection = Awaited<ReturnType<typeof connection>>;

/**
 * The MCP tools of an application, in the order clients see them. Core puts its own tool between
 * `browse` and `fetch`, which is why there are groups. An application leaves out the tools the
 * rights of the key are plainly not enough for.
 */
export interface ApplicationTools {
  /** Tools that only answer: what there is and what is known of it. */
  readonly browse: RegisterTools;
  /** Tools that bring content into a file below `--root`; they change nothing on the server. */
  readonly fetch: RegisterTools;
  /**
   * Tools that change something on the server. Core calls this only with `--write`, so a tool
   * that writes belongs here and nowhere else (ADR 0081, stage M2).
   */
  readonly write: RegisterTools;
}

export type RegisterTools = (server: McpServer, context: ToolContext, actions: KeyActions) => void;
