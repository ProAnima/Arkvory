/** Words and numbers of the interface. Dates are read as written: a file has no time zone. */
const NBSP = '\u00a0';
const forms = new Intl.PluralRules('ru');
const number = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });

/** plural(5, ['снимок', 'снимка', 'снимков']) → «5 снимков» */
export function plural(count, [one, few, many]) {
  const form = forms.select(count);
  const word = form === 'one' ? one : form === 'few' ? few : many;
  return `${number.format(count)}${NBSP}${word}`;
}

export function size(megabytes) {
  if (megabytes >= 1000) return `${number.format(megabytes / 1000)}${NBSP}ГБ`;
  if (megabytes >= 100) return `${Math.round(megabytes)}${NBSP}МБ`;
  if (megabytes >= 1) return `${number.format(megabytes)}${NBSP}МБ`;
  return `${number.format(Math.max(1, Math.round(megabytes * 1000)))}${NBSP}КБ`;
}

const parts = (stamp) => new Date(`${stamp}:00Z`);
const format = (options) => {
  const formatter = new Intl.DateTimeFormat('ru', { timeZone: 'UTC', ...options });
  return (stamp) => formatter.format(parts(stamp)).replace(/ г\.$/, '').replace(/ /g, NBSP);
};

export const day = format({ day: 'numeric', month: 'long', year: 'numeric' });
export const brief = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const weekday = format({ weekday: 'long' });
export const clock = format({ hour: '2-digit', minute: '2-digit' });
export const moment = (stamp) => `${day(stamp)}, ${clock(stamp)}`;

/** The mockup lives on 23 December 2026: its clock starts there and goes on from the opening. */
const START = Date.UTC(2026, 11, 23, 14, 20);
const opened = Date.now();
export const now = () => new Date(START + Date.now() - opened).toISOString().slice(0, 16);

export function daysLater(stamp, days) {
  return new Date(parts(stamp).getTime() + days * 86_400_000).toISOString().slice(0, 16);
}

/** A made-up SHA-256 that stays the same for the same file and version. */
export function fakeHash(text) {
  let a = 0x811c9dc5;
  let out = '';
  for (let round = 0; out.length < 64; round++) {
    for (const letter of `${round}:${text}`)
      a = Math.imul(a ^ letter.charCodeAt(0), 0x01000193) >>> 0;
    out += a.toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

export const matches = (text, query) =>
  text.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'));
