import { fieldProblems } from './error-keys.js';
import { clearMessage, message } from './i18n.js';
import type { MessageKey } from './messages.js';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** A field whose rule the console can name: the message says what is accepted. */
interface NamedField {
  readonly id: string;
  readonly rule: MessageKey;
}
/** Request field (JSON Pointer or parameter name, ADR 0051) → the control that edits it. */
export type FieldMap = Readonly<Record<string, string | NamedField>>;
const controlId = (field: string | NamedField) => (typeof field === 'string' ? field : field.id);

/** The rules of an account, the same on every form that sets them (packages/domain, identity). */
export const accountNameField = (id: string): NamedField => ({ id, rule: 'fieldAccountName' });
export const newPasswordField = (id: string): NamedField => ({ id, rule: 'fieldPassword' });

const problemKeys: Readonly<Record<string, MessageKey>> = {
  required: 'fieldRequired',
  unknown_field: 'fieldUnknown',
  type: 'fieldType',
  format: 'fieldFormat',
  length: 'fieldLength',
  range: 'fieldRange',
  invalid: 'fieldInvalid',
};
const watched = new WeakSet<Control>();

function control(id: string): Control | undefined {
  const node = document.getElementById(id);
  return node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement
    ? node
    : undefined;
}
const errorId = (input: Control) => `${input.id}-error`;

function describedBy(input: Control, id: string, present: boolean) {
  const tokens = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const next = present ? [...new Set([...tokens, id])] : tokens.filter((token) => token !== id);
  if (next.length) input.setAttribute('aria-describedby', next.join(' '));
  else input.removeAttribute('aria-describedby');
}

function clearField(input: Control) {
  input.removeAttribute('aria-invalid');
  describedBy(input, errorId(input), false);
  const note = document.getElementById(errorId(input));
  if (note) {
    clearMessage(note);
    note.hidden = true;
  }
}

function markField(input: Control, problem: string, rule?: MessageKey) {
  let note = document.getElementById(errorId(input));
  if (!note) {
    note = document.createElement('span');
    note.id = errorId(input);
    note.className = 'field-error';
    // A password shares its frame with the button that shows it; the message goes under both.
    (input.closest('.password-field') ?? input).after(note);
  }
  note.hidden = false;
  const known = problemKeys[problem] ?? 'fieldInvalid';
  message(note, known === 'fieldInvalid' && rule !== undefined ? rule : known);
  // A collapsed advanced section must not hide the field that needs attention.
  const section = input.closest('details');
  if (section && !section.open) section.open = true;
  input.setAttribute('aria-invalid', 'true');
  describedBy(input, note.id, true);
  // Editing the value withdraws the server's verdict about the previous one.
  if (!watched.has(input)) {
    watched.add(input);
    input.addEventListener('input', () => {
      clearField(input);
    });
  }
}

export function clearFieldErrors(fields: FieldMap) {
  for (const field of Object.values(fields)) {
    const input = control(controlId(field));
    if (input) clearField(input);
  }
}

/** Marks the inputs named by the failure and focuses the first; returns whether any matched. */
export function showFieldErrors(fields: FieldMap, error: unknown): boolean {
  let first: Control | undefined;
  for (const { field, problem } of fieldProblems(error)) {
    const target = fields[field];
    const input = target === undefined ? undefined : control(controlId(target));
    if (!input) continue;
    markField(input, problem, typeof target === 'object' ? target.rule : undefined);
    first ??= input;
  }
  first?.focus();
  return first !== undefined;
}

/** Wraps a form action: clears old marks, marks failing inputs, still reports the failure. */
export function withFieldErrors(fields: FieldMap, action: () => Promise<void>) {
  return async () => {
    clearFieldErrors(fields);
    try {
      await action();
    } catch (error) {
      showFieldErrors(fields, error);
      throw error;
    }
  };
}
