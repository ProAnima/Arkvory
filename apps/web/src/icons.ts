import { icon as brandIcon, type IconName as LucideName } from '../brand/pa-icons.js';

/**
 * The console's interface icons are ProAnima Brand's Lucide set (apps/web/brand/pa-icons.js, taken
 * by scripts/brand-sync.mjs). The console keeps its own short ids; this table maps each to the
 * brand's name, as the brand's `icon.ui.migrate.arkvory` does. A new icon is added to the brand's
 * set and that table first; `satisfies` refuses a name outside the set.
 */
export const ICON_NAMES = {
  // Actions.
  search: 'search',
  refresh: 'refresh-cw',
  download: 'download',
  upload: 'upload',
  open: 'external-link',
  pause: 'pause',
  play: 'play',
  stop: 'square',
  close: 'x',
  plus: 'plus',
  save: 'save',
  back: 'chevron-left',
  next: 'chevron-right',
  down: 'chevron-down',
  reset: 'rotate-ccw',
  copy: 'copy',
  check: 'check',
  key: 'key-round',
  link: 'link',
  trash: 'trash',
  history: 'clock',
  settings: 'settings',
  file: 'file',
  login: 'arrow-right',
  logout: 'log-out',
  sun: 'sun',
  moon: 'moon',
  monitor: 'laptop',
  language: 'languages',
  collapse: 'panel-left',
  expand: 'panel-left',
  menu: 'menu',
  message: 'message-square',
  // Notices and help.
  alert: 'triangle-exclamation-point',
  info: 'info',
  help: 'circle-question-mark',
  // Navigation.
  grid: 'layout-grid',
  sites: 'network',
  layers: 'layers',
  user: 'user',
  folder: 'folder',
  mirror: 'arrow-left-right',
  server: 'server',
  gauge: 'gauge',
  database: 'database',
  flag: 'flag',
  module: 'boxes',
  code: 'braces',
  shield: 'shield-check',
  // Paid features and guided tours.
  pro: 'crown',
  lock: 'lock',
  // Passwords and filters.
  visible: 'eye',
  hidden: 'eye-off',
  filter: 'settings-2',
  tour: 'sparkle',
  // What a file is, by its name (file-kind.ts).
  package: 'box',
  archive: 'file-archive',
  program: 'file-cog',
  image: 'file-image',
  media: 'file-play',
  document: 'file-text',
  data: 'file-braces',
  script: 'file-code',
  secret: 'file-key',
  disk: 'hard-drive',
} as const satisfies Readonly<Record<string, LucideName>>;
export type IconName = keyof typeof ICON_NAMES;

function isIconName(value: string | undefined): value is IconName {
  return value !== undefined && Object.hasOwn(ICON_NAMES, value);
}

/** Static markup: an element with a known `data-icon` gets that icon as its only content. */
export function initializeStaticIcons() {
  for (const node of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = node.dataset['icon'];
    if (isIconName(name)) node.replaceChildren(icon(name));
  }
}

/** Decoration beside a text or inside a named button: hidden from assistive technology. */
export function icon(name: IconName): SVGSVGElement {
  const svg = brandIcon(ICON_NAMES[name], { className: 'action-icon' });
  svg.setAttribute('focusable', 'false');
  return svg;
}
