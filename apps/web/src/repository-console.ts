import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { openName } from './artifact-row.js';
import { emptyVisual } from './product-sign.js';
import { tile } from './file-kind.js';
import { command, helpText, node } from './management-dom.js';
import { ManagementTask } from './management-task.js';

type RepositoryResponse = Awaited<ReturnType<ArkvoryClient['repositories']>>['items'][number];

export class RepositoryConsole {
  private readonly task: ManagementTask;
  private readonly list = node('div', undefined, 'management-stack');
  private readonly next = command('managementMore', () => {
    this.load(this.cursor ?? undefined);
  });
  private cursor: string | null = null;
  constructor(
    private readonly client: ArkvoryClient,
    controls: HTMLFieldSetElement,
    output: HTMLOutputElement,
    private readonly select: (id: string, storage: boolean) => void,
    access?: () => void,
  ) {
    this.task = new ManagementTask(controls, output);
    this.list.id = 'repository-list';
    this.next.hidden = true;
    const actions = node('div', undefined, 'management-actions');
    actions.append(
      command('managementReload', () => {
        this.load();
      }),
      this.next,
    );
    if (access) actions.append(command('repositoryAccess', access));
    actions.append(helpText('repositoryModel', 'repositoryModelHelpLabel'));
    controls.replaceChildren(actions, this.list);
  }
  clear() {
    this.task.clear();
    this.list.replaceChildren();
  }
  load(after?: string) {
    this.task.run(async (signal) => {
      const page = await this.client.repositories(
        { ...(after ? { after } : {}), limit: 50 },
        signal,
      );
      if (signal.aborted) return;
      this.cursor = page.next;
      this.next.hidden = !page.next;
      this.list.replaceChildren();
      for (const repository of page.items) this.list.append(this.row(repository));
      if (!page.items.length) {
        const empty = node('div', undefined, 'empty-state compact-empty');
        empty.append(emptyVisual(), node('p', 'repositoryEmpty'));
        this.list.append(empty);
      }
    });
  }

  /** One row per repository: what it is, what may be done in it, and a press opens its files. */
  private row(repository: RepositoryResponse) {
    const { id, permissions } = repository;
    const row = node('article', undefined, 'repository-row row-link');
    row.dataset['repositoryId'] = id;
    const title = node('h3');
    const actions = node('div', undefined, 'row-actions');
    if (permissions.includes('artifact.list')) {
      const open = openName(`repository-${id}`, id, () => {
        this.select(id, false);
      });
      open.dataset['open'] = 'files';
      title.append(open);
    } else title.textContent = id;
    if (permissions.some((right) => right === 'storage.read' || right === 'diagnostics.read'))
      actions.append(
        command('repositoryStorage', () => {
          this.select(id, true);
        }),
      );
    const head = node('div', undefined, 'with-tile');
    const words = node('div', undefined, 'repository-words');
    words.append(title, this.rights(permissions));
    head.append(tile('database'), words);
    row.append(head, actions);
    return row;
  }

  /** The rights in one or two words; every single one opens under them. */
  private rights(permissions: RepositoryResponse['permissions']) {
    const summary = node('summary');
    const level = permissions.includes('upload.create') ? 'write' : 'read';
    summary.append(
      node('span', 'repositoryRights', 'sr-only'),
      node('span', level, 'pa-tag'),
      ...(permissions.includes('storage.manage')
        ? [node('span', 'permission.storage.manage', 'pa-tag')]
        : []),
    );
    const all = node('details', undefined, 'repository-rights');
    const list = node('div', undefined, 'tags');
    for (const permission of permissions)
      list.append(node('span', `permission.${permission}`, 'pa-tag'));
    all.append(summary, list);
    return all;
  }
}
