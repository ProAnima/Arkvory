/**
 * A virtual DOM of the size a mockup needs. Views return plain nodes, `mount` applies the
 * difference, so focus, scroll and open dialogs survive a change of state.
 */
import { ICONS } from '../../../../apps/web/brand/pa-icons.js';

const SVG = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline']);
const AS_PROPERTY = new Set(['value', 'checked', 'indeterminate']);

/** An absent child keeps its place as an empty text node: neighbours do not shift. */
function toNode(child) {
  if (child === null || child === undefined || child === false) return { text: '' };
  return typeof child === 'object' ? child : { text: String(child) };
}

export function h(tag, props, ...children) {
  const own = props ?? {};
  return { tag, props: own, key: own.key, kids: children.flat(Infinity).map(toNode) };
}

export function icon(name, size = 16) {
  const shapes = ICONS[name];
  if (!shapes) throw new Error(`No icon in the brand set: ${name}`);
  return h(
    'svg',
    {
      class: 'pa-ui-icon',
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      'aria-hidden': 'true',
    },
    shapes.map(([tag, attributes]) => h(tag, attributes)),
  );
}

function setProp(element, name, value) {
  if (name === 'key' || name === 'onMount') return;
  if (name.startsWith('on')) {
    // The answer of a handler is dropped: `false` would cancel the key or the click.
    element[name.toLowerCase()] = value ? (event) => void value(event) : null;
    return;
  }
  if (AS_PROPERTY.has(name)) {
    if (element[name] !== value) element[name] = value ?? '';
    return;
  }
  if (value === null || value === undefined || value === false) element.removeAttribute(name);
  else element.setAttribute(name, value === true ? '' : String(value));
}

function create(node) {
  if (node.tag === undefined) {
    node.el = document.createTextNode(node.text);
    return node.el;
  }
  const element = SVG_TAGS.has(node.tag)
    ? document.createElementNS(SVG, node.tag)
    : document.createElement(node.tag);
  node.el = element;
  for (const kid of node.kids) element.append(create(kid));
  // After the children: a select takes its value only when the options exist.
  for (const [name, value] of Object.entries(node.props)) setProp(element, name, value);
  return element;
}

function mounted(node) {
  if (node.tag === undefined) return;
  for (const kid of node.kids) mounted(kid);
  node.props.onMount?.(node.el);
}

const alike = (a, b) => a.tag === b.tag && a.key === b.key;

function match(before, after) {
  const keyed = new Map();
  const loose = [];
  for (const node of before) {
    if (node.key === undefined) loose.push(node);
    else keyed.set(node.key, node);
  }
  let next = 0;
  return after.map((node) => {
    const old = node.key === undefined ? loose[next++] : keyed.get(node.key);
    return old && alike(old, node) ? old : null;
  });
}

function patchKids(parent, before, after) {
  const pairs = match(before, after);
  const kept = new Set(pairs);
  for (const old of before) if (!kept.has(old)) old.el.remove();
  const fresh = [];
  let place = parent.firstChild;
  after.forEach((node, index) => {
    const old = pairs[index];
    if (old) patch(old, node);
    else {
      create(node);
      fresh.push(node);
    }
    if (node.el === place) place = place.nextSibling;
    else parent.insertBefore(node.el, place);
  });
  for (const node of fresh) mounted(node);
}

function patch(old, node) {
  node.el = old.el;
  if (node.tag === undefined) {
    if (old.text !== node.text) node.el.data = node.text;
    return;
  }
  patchKids(node.el, old.kids, node.kids);
  for (const name of Object.keys(old.props))
    if (!(name in node.props)) setProp(node.el, name, undefined);
  for (const [name, value] of Object.entries(node.props))
    if (AS_PROPERTY.has(name) || old.props[name] !== value) setProp(node.el, name, value);
}

/** Renders `node` as the only content of `root` and returns it for the next call. */
export function mount(root, old, node) {
  patchKids(root, old ? [old] : [], [node]);
  return node;
}
