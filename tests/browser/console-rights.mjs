// What the list, the page of an artifact and the history of a path offer follows the rights of the key. Every right is given alone
// beside the ones for reading, so an action shown to everybody and an action that follows the
// wrong right are both seen. Read only after the opening is over: the panels come one by one.
import assert from 'node:assert/strict';
import { openConsole, openRow, press, signIn, view } from './console-probe.mjs';

/** An action and its control; of several alike one that can be used speaks for the others. */
const controls = {
  delete: '#artifact-deletion',
  download: '#download',
  'download link': '#download-link',
  'register package': '#register-package',
  'assign path': '#asset',
  'edit labels': '#labels',
  'edit collections': '#collections',
  'choose a label': '#label-presets button',
  'edit a field': '#metadata-fields input',
  'add a field': '#metadata-add',
  'edit JSON': '#metadata',
  save: '#annotation-save',
  stages: '#promotion-panel',
  'add a stage': '#stage-form',
  'remove a stage': '#stage-list button',
  promote: '#promote-form',
  attachments: '#build-attachments',
  'download an attachment': '#attachment-list button[data-i18n=download]',
  'download a former attachment': '#attachment-history-rows button[data-i18n=download]',
  attach: '#attachment-form',
  'attach a file': '#attachment-source option[value=upload]',
  unlink: '#attachment-list button[data-i18n=attachmentUnlink]',
  'restore attachments': '#attachment-history-rows button[data-i18n=attachmentRestore]',
};
const downloads = [
  'download',
  'download link',
  'download an attachment',
  'download a former attachment',
];
/** Shown to everybody, switched off for those who may not change them. */
const fields = [
  'edit labels',
  'edit collections',
  'choose a label',
  'edit a field',
  'add a field',
  'edit JSON',
  'save',
];
const editing = [...fields, 'attach', 'unlink', 'restore attachments'];

const listing = ['repository.read', 'artifact.list', 'annotation.read'];
const reading = [...listing, 'artifact.read'];
const uploading = ['upload.create', 'upload.read', 'upload.write', 'upload.complete'];
/** The rights beside reading, and what they add to the page a reader sees. */
const additions = [
  [[], []],
  [['artifact.delete'], ['delete']],
  [['content.read'], downloads],
  [['package.publish'], ['register package']],
  [['asset.write'], ['assign path']],
  // Promotion needs the content as well, and a repository that takes it.
  [['artifact.promote'], ['add a stage', 'remove a stage']],
  [
    ['artifact.promote', 'content.read'],
    ['add a stage', 'remove a stage', 'promote', ...downloads],
  ],
  // A file is attached only with every right an upload asks for.
  [['annotation.write', ...uploading.slice(1)], editing],
  [
    ['annotation.write', ...uploading],
    [...editing, 'attach a file'],
  ],
  [uploading, []],
];

/** A build with a stage, with an attachment and with a former version of its attachments. */
async function publishBuild({ client, publish }) {
  const build = await publish('releases', 'build');
  const artifactId = await publish('releases', 'notes');
  const attachment = { artifactId, name: 'notes.txt', kind: 'report', description: '' };
  const { revision } = await client.replaceAttachments('releases', build, 0, [attachment]);
  await client.replaceAttachments('releases', build, revision, [
    { ...attachment, description: 'Checked' },
  ]);
  await client.promotions.setStage('releases', build, 'tested');
  await client.setAsset('releases', 'build.upack', artifactId, 0);
  await client.setAsset('releases', 'build.upack', build, 1);
}

/** How many rows the list has and how many of them offer the content. */
const rows = async (page) => [
  await page.locator('#artifacts tr').count(),
  await page.locator('#artifacts button[data-i18n=download]').count(),
];

/** Opens the build with the key and names what is there to use and what is there switched off. */
async function offered(console_, secret) {
  const { page } = console_;
  await signIn(console_, secret);
  const [listed, downloads] = await rows(page);
  assert.ok(listed > 1);
  await console_.after(openRow('build'));
  await console_.after(() => press(page.locator('#attachment-history-load')));
  const found = await page.evaluate((list) => {
    // What is folded away is offered all the same.
    for (const node of document.querySelectorAll('#metadata-panel details')) node.open = true;
    const result = { on: [], off: [] };
    for (const [name, selector] of Object.entries(list)) {
      const shown = [...document.querySelectorAll(selector)].filter((node) =>
        (node.closest('select') ?? node).checkVisibility(),
      );
      if (shown.some((node) => !node.matches(':disabled'))) result.on.push(name);
      else if (shown.length > 0) result.off.push(name);
    }
    return result;
  }, controls);
  return { ...found, inRows: downloads === listed ? 'all' : downloads };
}

/** The page with these actions; everything else is absent, except what is shown switched off. */
function allowed(actions) {
  const shown = actions.includes('attach') ? [...fields, 'attach a file'] : fields;
  const names = Object.keys(controls);
  return {
    on: names.filter((name) => actions.includes(name)),
    off: names.filter((name) => shown.includes(name) && !actions.includes(name)),
    // The rows of the list offer the same content.
    inRows: actions.includes('download') ? 'all' : 0,
  };
}

/** Who may read the history of a path sees it; only who may restore is offered to. */
async function exerciseHistory(console_, { issueKey }) {
  const { page } = console_;
  const buttons = page.locator('#asset-history button[data-i18n=restore]');
  for (const [name, rights, offers] of [
    ['restore', ['asset.read', 'asset.restore'], [true, false]],
    ['write', ['asset.read', 'asset.write'], []],
  ]) {
    await signIn(console_, await issueKey(`history-${name}`, [...reading, ...rights]));
    await view('history')(page);
    await page.locator('#history-path').fill('build.upack');
    await console_.after(() => press(page.locator('#history button[data-i18n=historyLoad]')));
    assert.equal(await page.locator('#asset-history tr').count(), 2, name);
    // The current revision comes first and has nothing to restore.
    const off = await buttons.evaluateAll((list) => list.map((button) => button.disabled));
    assert.deepEqual(off, offers, name);
  }
}

export async function exerciseRights(browser, data) {
  await publishBuild(data);
  const console_ = await openConsole(browser, `${data.origin}/console/`, { names: data.names });
  // First everything: nothing of it may stay on the page for the keys that come after.
  assert.deepEqual(await offered(console_, data.editor), allowed(Object.keys(controls)));
  // The build itself may not be read: its page ends with the labels.
  const listed = await data.issueKey('rights-listing', listing);
  assert.deepEqual(await offered(console_, listed), allowed([]), 'listing only');
  for (const [index, [rights, added]] of additions.entries()) {
    const secret = await data.issueKey(`rights-${index}`, [...reading, ...rights]);
    const expected = allowed(['stages', 'attachments', ...added]);
    assert.deepEqual(await offered(console_, secret), expected, rights.join(', ') || 'reading');
  }
  await exerciseHistory(console_, data);
  await console_.close();
}
