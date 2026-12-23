import { ArkvoryError } from './errors.js';

/** An object with known fields only. The name and the text of the error come from its first user. */
export function retentionObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ArkvoryError('invalid_input', 'Object required');
  const row = Object.fromEntries(Object.entries(value));
  if (Object.keys(row).some((key) => !keys.includes(key)))
    throw new ArkvoryError('invalid_input', 'Unknown retention property');
  return row;
}
export function annotationRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2147483647)
    throw new ArkvoryError('invalid_input', 'Expected annotation revision required');
  return value;
}
