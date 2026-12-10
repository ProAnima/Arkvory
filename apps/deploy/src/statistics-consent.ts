/**
 * The administrator's answer about anonymous statistics to the ProAnimaStudio hub (ADR 0092;
 * brand rules stat-consent, stat-switch, stat-selfhosted). Pure rules: callers pass the time and
 * the id generator.
 */
export interface StatisticsConsent {
  /** True only after an administrator chose to send statistics. */
  readonly enabled: boolean;
  /** When an administrator last answered (ISO 8601); null until someone did. */
  readonly asked: string | null;
  /** The random id statistics are sent with (`install_id`); null while they are off. */
  readonly installId: string | null;
}
export const unanswered: StatisticsConsent = { enabled: false, asked: null, installId: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isTime = (value: string) =>
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/**
 * Format 1 had one switch, on by default and written as on by every save of other settings: on
 * is no answer, and the question is asked. Off was always someone's choice and stays a refusal.
 */
export function migrateStatistics(value: unknown, now: string): StatisticsConsent {
  if (typeof value !== 'boolean') throw new Error('Invalid hub settings');
  return value ? unanswered : { enabled: false, asked: now, installId: null };
}

export function parseStatistics(data: Readonly<Record<string, unknown>>): StatisticsConsent {
  const enabled = data['statistics.enabled'];
  const asked = data['statistics.asked'];
  const id = data['install_id'];
  if (typeof enabled !== 'boolean') throw new Error('Invalid statistics setting');
  if (asked !== null && (typeof asked !== 'string' || !isTime(asked)))
    throw new Error('Invalid statistics answer time');
  if (id !== null && (typeof id !== 'string' || !UUID.test(id)))
    throw new Error('Invalid install id');
  // A yes counts only with the time of the answer and its id; a hand-edited half is no answer.
  if (enabled && (asked === null || id === null)) return unanswered;
  return { enabled, asked, installId: enabled ? id : null };
}

export function statisticsFields(consent: StatisticsConsent): Record<string, unknown> {
  return {
    'statistics.enabled': consent.enabled,
    'statistics.asked': consent.asked,
    install_id: consent.installId,
  };
}

/**
 * An administrator's answer. Off forgets the id at once, so the next yes starts with a new one
 * and the hub cannot join the two periods; a repeated yes keeps the id it already has.
 */
export function answerStatistics(
  current: StatisticsConsent,
  enabled: boolean,
  now: string,
  newId: () => string,
): StatisticsConsent {
  if (!enabled) return { enabled: false, asked: now, installId: null };
  const kept = current.enabled ? current.installId : null;
  return { enabled: true, asked: now, installId: kept ?? newId() };
}

/** The id to send statistics with, or null: before a yes nothing identifies the installation. */
export function statisticsId(consent: StatisticsConsent): string | null {
  return consent.enabled && consent.asked !== null ? consent.installId : null;
}

/** `on` or `off` from `--statistics` or `ARKVORY_STATISTICS`; anything else is refused. */
export function statisticsChoice(value: string, source: string): boolean {
  if (value === 'on') return true;
  if (value === 'off') return false;
  throw new Error(`${source} is on or off`);
}
