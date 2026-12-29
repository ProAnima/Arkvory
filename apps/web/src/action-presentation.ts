import { icon } from './icons.js';
import type { IconName } from './icons.js';
import type { MessageKey } from './messages.js';

const compact: Partial<Record<MessageKey, IconName>> = {
  search: 'search',
  clearFilters: 'reset',
  open: 'open',
  download: 'download',
  pause: 'pause',
  downloadResume: 'play',
  downloadCancel: 'close',
  downloadsPause: 'pause',
  downloadsResume: 'play',
  downloadsClearFinished: 'check',
  previousPage: 'back',
  nextPage: 'next',
  historyMore: 'back',
  managementReload: 'refresh',
  helpLoad: 'refresh',
  capacityRefresh: 'refresh',
  copyCommands: 'copy',
  copyHash: 'copy',
  commandsCopied: 'check',
  managementMore: 'next',
  serviceRefresh: 'refresh',
  storageRefresh: 'refresh',
  cleanupRefresh: 'refresh',
  backupRefresh: 'refresh',
  attachmentReload: 'refresh',
  metadataRemove: 'close',
  managementClose: 'close',
  keyCopy: 'copy',
  keyCopied: 'check',
  navigationExpand: 'expand',
  navigationCollapse: 'collapse',
  paywallClose: 'close',
  installNumberClose: 'close',
  fleetContent: 'folder',
  fleetSettings: 'settings',
  fleetReadSite: 'refresh',
  fleetRemoveSite: 'trash',
};
const labeled: Partial<Record<MessageKey, IconName>> = {
  proOpen: 'pro',
  tourStart: 'tour',
  uploadFile: 'upload',
  uploadContinue: 'play',
  accountOpen: 'user',
  settingsConsole: 'settings',
  filters: 'filter',
  newUpload: 'plus',
  save: 'save',
  connect: 'key',
  signOut: 'logout',
  backCatalog: 'back',
  apply: 'check',
  downloadApply: 'settings',
  downloadsHold: 'pause',
  updateSave: 'save',
  updateCheck: 'refresh',
  updateInstall: 'download',
  updateConfirmButton: 'download',
  updateCancel: 'close',
  downloadRestore: 'history',
  downloadsClearWaiting: 'close',
  downloadsCancel: 'stop',
  storageSave: 'save',
  cleanupSave: 'save',
  cleanupRun: 'play',
  backupRun: 'plus',
  fleetReadAll: 'refresh',
  backupPlanSave: 'save',
  backupRetentionApply: 'trash',
  attachmentAdd: 'plus',
  attachmentUnlink: 'link',
  attachmentRestore: 'history',
  attachmentNew: 'reset',
  historyLoad: 'history',
  restore: 'history',
  assign: 'link',
  keyIssue: 'key',
  keyRotate: 'refresh',
  keyRevoke: 'trash',
  keyActivate: 'check',
  keyNew: 'close',
  serviceCreate: 'plus',
  serviceBack: 'back',
  createUser: 'plus',
  accessManage: 'settings',
  accessDone: 'check',
  createGroup: 'plus',
  bindingAdd: 'plus',
  bindingRemove: 'close',
  servicePolicySave: 'save',
  delegationSave: 'save',
  delegationRemove: 'trash',
  delegationNew: 'plus',
  saveGrant: 'plus',
  removeGrant: 'trash',
  repositoryStorage: 'settings',
  reportOpen: 'message',
  reportSend: 'message',
  reportAddScreenshot: 'plus',
  registerAccount: 'user',
  changeOwnPassword: 'key',
  resetPassword: 'key',
  changePassword: 'key',
  generateToken: 'key',
  copyToken: 'copy',
  storagePreview: 'search',
  storageMore: 'down',
  welcomeSignIn: 'login',
  welcomeCreate: 'plus',
  welcomePublishAction: 'upload',
  help: 'code',
  navStart: 'flag',
  metadataAdd: 'plus',
  downloadLink: 'link',
  register: 'layers',
  stageAdd: 'plus',
  promotionMore: 'down',
  promoteSubmit: 'next',
  deletionInspect: 'search',
  deletionSubmit: 'trash',
  more: 'down',
  clusterOpen: 'next',
};

/** Preserve the button and label nodes: localization must not disturb focus or handlers. */
export function presentAction(node: HTMLElement, key: MessageKey, value: string): boolean {
  if (!(node instanceof HTMLButtonElement)) return false;
  const name = compact[key] ?? labeled[key];
  if (!name) {
    if (node.dataset['actionIcon']) {
      delete node.dataset['actionIcon'];
      node.removeAttribute('data-icon-only');
      node.removeAttribute('aria-label');
      node.removeAttribute('title');
      node.querySelector(':scope > .action-icon')?.remove();
    }
    return false;
  }
  let label = node.querySelector<HTMLElement>(':scope > .action-label');
  if (!label) {
    label = document.createElement('span');
    label.className = 'action-label';
    node.replaceChildren(label);
  }
  if (node.dataset['actionIcon'] !== name) {
    node.querySelector(':scope > .action-icon')?.remove();
    node.prepend(icon(name));
    node.dataset['actionIcon'] = name;
  }
  // The main action of a screen is always written out.
  node.toggleAttribute(
    'data-icon-only',
    compact[key] !== undefined && !node.classList.contains('primary'),
  );
  if (label.textContent !== value) label.textContent = value;
  if (node.getAttribute('aria-label') !== value) node.setAttribute('aria-label', value);
  const title = typeof HTMLElement.prototype.showPopover === 'function' ? '' : value;
  if (node.title !== title) node.title = title;
  return true;
}
