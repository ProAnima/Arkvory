import { createInterface } from 'node:readline/promises';
import { hubSettings, recordStatistics } from './hub-settings.js';
import type { HubSettings } from './hub-settings.js';
import { report } from './output.js';
import { statisticsChoice, statisticsId } from './statistics-consent.js';

/** A terminal the question can be asked in; `question` gives null when the input has ended. */
export interface StatisticsTerminal {
  write(text: string): void;
  question(prompt: string): Promise<string | null>;
}

// The shared consent strings of ProAnima Brand (`consent.*`, English: the CLI speaks English),
// with Arkvory's own line about update checks: they send no install id without statistics.
const QUESTION = [
  '',
  'Help improve Arkvory?',
  'Arkvory can send anonymous statistics to the studio: version, system, architecture, update channel, launches and session length, with a random install number. Files, names and addresses are never sent. You can change this in settings.',
  'Update checks work separately and send the version, the system and the update channel. Without statistics a version arrives only when it is rolled out to everyone.',
  'Change it later in the console (Privacy) or with: arkvory configure --statistics on|off',
  '',
  '  1  Send statistics',
  '  2  Do not send',
  '',
].join('\n');

/**
 * Asks once, with two equal choices and no default: Enter alone asks again. Null when the input
 * ends first, so the question stays open and nothing is sent.
 */
export async function askStatistics(terminal: StatisticsTerminal): Promise<boolean | null> {
  terminal.write(QUESTION);
  for (;;) {
    const answer = await terminal.question('Answer 1 or 2: ');
    if (answer === null) return null;
    if (answer.trim() === '1') return true;
    if (answer.trim() === '2') return false;
  }
}

/** The process's terminal, or null when stdin or stdout is not one (scripts, services, CI). */
export function processTerminal(): StatisticsTerminal | null {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;
  return {
    write: (text) => process.stdout.write(`${text}\n`),
    question: async (prompt) => {
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      const closed = new Promise<null>((resolve) =>
        lines.once('close', () => {
          resolve(null);
        }),
      );
      try {
        return await Promise.race([lines.question(prompt), closed]);
      } finally {
        lines.close();
      }
    },
  };
}

const INSTALLING = new Set(['install', 'finish-install', 'apply-installer']);

/**
 * Settles `--statistics` before the installation lock is taken, so an administrator thinking
 * over the question never holds it. An install takes `--statistics` or `ARKVORY_STATISTICS` and
 * otherwise stays unanswered (nothing is sent); `configure` in a terminal asks while nobody has
 * answered yet. The answer is stored by `recordStatisticsOption` under the lock.
 */
export async function settleStatisticsOption(
  operation: string,
  root: string,
  options: Map<string, string>,
  environment: string | undefined,
  terminal: StatisticsTerminal | null,
): Promise<void> {
  const given = options.get('statistics');
  if (given !== undefined) {
    statisticsChoice(given, '--statistics');
    return;
  }
  if (INSTALLING.has(operation) && environment !== undefined && environment !== '') {
    statisticsChoice(environment, 'ARKVORY_STATISTICS');
    options.set('statistics', environment);
    return;
  }
  if (operation !== 'configure' || terminal === null) return;
  // Read before the installation lock is taken: never rewrite the file here.
  if ((await hubSettings(root, false)).statistics.asked !== null) return;
  const answer = await askStatistics(terminal);
  if (answer !== null) options.set('statistics', answer ? 'on' : 'off');
}

// The shared strings `settings.install_id.*` of ProAnima Brand, word for word (English).
const NUMBER_HINT =
  "The studio uses it to find this install's data if you ask for it to be deleted.";
const OLD_NUMBER_HINT =
  'To have the data already sent deleted, email this number to info@proanima.net. It will not be shown here again.';

/** Where a person sees a line and nothing keeps it. */
export type NumberTerminal = Pick<StatisticsTerminal, 'write'>;

/** The terminal of this command, or null when its output goes to a file, a pipe or a journal. */
export function numberTerminal(
  streams: readonly NodeJS.WriteStream[] = [process.stdout, process.stderr],
): NumberTerminal | null {
  const stream = streams.find((candidate) => candidate.isTTY);
  return stream ? { write: (text) => stream.write(`${text}\n`) } : null;
}

/**
 * An administrator's answer given on the command line. Turning statistics off forgets the install
 * number, and the studio finds the data already sent only by it, so the previous number is shown
 * here, once (brand rules stat-number, stat-number-old). It goes to a terminal directly, never
 * through `report`: a script's output may be a log, and no number is kept in one.
 */
export async function answerStatisticsCommand(
  root: string,
  enabled: boolean,
  terminal: NumberTerminal | null = numberTerminal(),
): Promise<HubSettings> {
  const before = statisticsId((await hubSettings(root)).statistics);
  const next = await recordStatistics(root, enabled);
  const current = statisticsId(next.statistics);
  if (before !== null && before !== current) {
    if (terminal) terminal.write(`Previous install number: ${before}\n${OLD_NUMBER_HINT}`);
    else
      report(
        'info',
        'The previous install number is not printed: this output is not a terminal and may be kept as a log',
      );
  }
  if (current !== null) terminal?.write(`Install number: ${current}\n${NUMBER_HINT}`);
  return next;
}

/** Stores the installer's answer, if one was given; `configure` stores its own. */
export async function recordStatisticsOption(
  root: string,
  options: Map<string, string>,
): Promise<void> {
  const value = options.get('statistics');
  if (value === undefined) return;
  const enabled = statisticsChoice(value, '--statistics');
  await answerStatisticsCommand(root, enabled);
  report('info', `Anonymous statistics ${enabled ? 'on' : 'off'}`);
}
