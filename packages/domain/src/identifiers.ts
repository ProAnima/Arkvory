import { ArkvoryError } from './errors.js';

export const repositoryPattern = '^[a-z0-9][a-z0-9_-]{0,63}$';
export const idPattern = '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';

export function requireRepository(value: string): string {
  if (!new RegExp(repositoryPattern).test(value))
    throw new ArkvoryError('invalid_input', 'Invalid repository');
  return value;
}

export function requireId(value: string): string {
  if (!new RegExp(idPattern).test(value))
    throw new ArkvoryError('invalid_input', 'Invalid upload identifier');
  return value;
}
