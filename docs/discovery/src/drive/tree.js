/** Rules of the tree: rights with inheritance, names, versions, trash. No drawing here. */
import { matches, now, plural } from '../shared/text.js';
import { version } from './data.js';
import { ORDER, persona } from './people.js';

export const FILES = ['файл', 'файла', 'файлов'];
const ITEMS = ['объект', 'объекта', 'объектов'];

export const nodeOf = (state, id) => state.nodes.find((node) => node.id === id);
export const current = (file) => file.versions.at(-1);
export const changed = (node) =>
  node.kind === 'file' ? { at: current(node).at, by: current(node).by } : node;

/** From the space down to the node itself. */
export function lineage(state, node) {
  const line = [];
  for (let at = node; at; at = at.parent && nodeOf(state, at.parent)) line.unshift(at);
  return line;
}

/**
 * Who has access and through what. Rights add up from the space down; a closed folder starts
 * from an empty list, only the owner of the space stays.
 */
export function access(state, node) {
  let found = [];
  for (const step of lineage(state, node)) {
    if (step.closed) found = found.filter((grant) => grant.role === 'owner');
    for (const grant of step.grants) found.push({ ...grant, from: step });
  }
  const best = new Map();
  for (const grant of found) {
    const known = best.get(grant.who);
    if (!known || ORDER.indexOf(grant.role) < ORDER.indexOf(known.role)) best.set(grant.who, grant);
  }
  return [...best.values()].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
}

const NOTHING = { see: false, edit: false, history: false, manage: false };

function mine(state) {
  const { name, groups } = persona(state);
  return [name, 'Вся компания', ...groups];
}

/** Rights of the current person. The interface asks only here. */
export function rights(state, node) {
  if (!node) return NOTHING;
  const names = mine(state);
  const role = access(state, node).find((grant) => names.includes(grant.who))?.role;
  if (!role) return NOTHING;
  const edit = role !== 'reader';
  return { see: true, edit, history: edit, manage: role === 'owner' };
}

/** Those who work in a folder see everyone in it; a reader sees the owner and the own right. */
export function audience(state, node) {
  const list = access(state, node);
  if (rights(state, node).edit) return list;
  const names = mine(state);
  return list.filter((grant) => grant.role === 'owner' || names.includes(grant.who));
}

/** To rename, move or delete an item one must be able to change the folder around it as well. */
export const canArrange = (state, node) =>
  Boolean(node.parent) &&
  rights(state, node).edit &&
  rights(state, nodeOf(state, node.parent)).edit;

export const buried = (state, node) => lineage(state, node).some((step) => step.trash);
export const visible = (state, node) =>
  Boolean(node) && rights(state, node).see && !buried(state, node);

/** The way to the node as this person sees it: folders above without access are not named. */
export const trail = (state, node) =>
  lineage(state, node).filter((step) => rights(state, step).see);
export const pathOf = (state, node) =>
  trail(state, node)
    .slice(0, -1)
    .map((step) => step.name)
    .join(' / ');

/** Places of the side navigation: spaces and items opened without the space around them. */
export const roots = (state) =>
  state.nodes.filter(
    (node) =>
      !node.personal &&
      visible(state, node) &&
      !(node.parent && rights(state, nodeOf(state, node.parent)).see),
  );
export const homeOf = (state) => `own-${state.role}`;

const byName = new Intl.Collator('ru', { numeric: true }).compare;
const order = (a, b) =>
  Number(a.kind === 'file') - Number(b.kind === 'file') || byName(a.name, b.name);

export const children = (state, id) =>
  state.mode === 'empty'
    ? []
    : state.nodes
        .filter((node) => node.parent === id && !node.trash && rights(state, node).see)
        .sort(order);

export function search(state) {
  if (state.mode === 'empty') return [];
  return state.nodes
    .filter(
      (node) => node.kind !== 'space' && matches(node.name, state.query) && visible(state, node),
    )
    .sort(order);
}

/** A name is taken when it differs by letter case only: so do the disks of the staff. */
const same = (a, b) => a.toLocaleLowerCase('ru') === b.toLocaleLowerCase('ru');
export const taken = (state, parent, name, except) =>
  state.nodes.find(
    (node) => node.parent === parent && !node.trash && node.id !== except && same(node.name, name),
  );

export function withSuffix(name, suffix) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} (${suffix})${name.slice(dot)}` : `${name} (${suffix})`;
}

export function freeName(state, parent, name) {
  let free = name;
  for (let copy = 2; taken(state, parent, free); copy++) free = withSuffix(name, copy);
  return free;
}

export function addVersion(file, { text, by, mb, note }) {
  const number = current(file).number + 1;
  const size = mb ?? current(file).mb;
  file.versions.push(version(file.name, number, { at: now(), by, mb: size, text, note }));
  return number;
}

export function remember(state, id) {
  const list = state.recent[state.role];
  state.recent[state.role] = [id, ...list.filter((item) => item !== id)].slice(0, 12);
}

/** Deleted items this person may bring back. What lies inside a deleted folder goes with it. */
export const trashed = (state) =>
  state.mode === 'empty'
    ? []
    : state.nodes
        .filter(
          (node) =>
            node.trash && rights(state, node).edit && !buried(state, nodeOf(state, node.parent)),
        )
        .sort((a, b) => b.trash.at.localeCompare(a.trash.at));

/** Whether `node` lies inside `folder`: a folder cannot move into itself. */
export const inside = (state, node, folder) =>
  lineage(state, node).some((step) => step.id === folder);

export const ownerOf = (state, node) =>
  access(state, node).find((grant) => grant.role === 'owner')?.who;

/** «3 файла» or, when there are folders too, «3 объекта». */
export function countOf(state, ids) {
  const files = ids.every((id) => nodeOf(state, id).kind === 'file');
  return plural(ids.length, files ? FILES : ITEMS);
}
