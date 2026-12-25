import { message } from './i18n.js';
import type { MessageKey } from './messages.js';

export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  key?: MessageKey,
  className?: string,
) {
  const result = document.createElement(tag);
  if (key) message(result, key);
  if (className) result.className = className;
  return result;
}
/** Secondary explanation rendered as a localized tooltip; `label` names its trigger button. */
export function helpText(key: MessageKey, label: MessageKey) {
  const result = node('p', key, 'hint');
  result.dataset['help'] = label;
  return result;
}
export function command(key: MessageKey, action: () => void, className = 'secondary') {
  const result = node('button', key, className);
  result.type = 'button';
  result.onclick = action;
  return result;
}
export function field(id: string, key: MessageKey, type = 'text') {
  const label = node('label');
  const input = node('input');
  input.id = id;
  input.type = type;
  label.append(node('span', key), input);
  return { label, input };
}
export function disclosure(key: MessageKey) {
  const result = node('details', undefined, 'disclosure');
  result.append(node('summary', key));
  return result;
}
export function submit(key: MessageKey) {
  const result = node('button', key, 'primary');
  result.type = 'submit';
  return result;
}

/**
 * A table cell that names itself where the heading row is gone: on a phone a row is a block
 * (`.table-stack`). The value has its own node, so a translation never rewrites the name.
 */
export function labelledCell(label: MessageKey, fill: (value: HTMLElement) => void) {
  const cell = document.createElement('td');
  const value = document.createElement('span');
  fill(value);
  cell.append(cellLabel(label), value);
  return cell;
}

/** The name of a cell for the same case, where the cell is put together by its page. */
export function cellLabel(label: MessageKey) {
  return node('span', label, 'cell-label');
}
