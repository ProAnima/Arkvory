import type { ConsoleContext } from './application.js';
import { artifactRow } from './artifact-row.js';
import { catalogFilter, installCatalogFilter } from './catalog-filter.js';
import { element } from './dom.js';
import { quietFeedback } from './feedback.js';
import { message } from './i18n.js';
import { repositoryOperations } from './registry-rights.js';
import type { RegistrySelection } from './registry-selection.js';

/** The list of artifacts of the chosen repository with its search. */
export class RegistryCatalog {
  private readonly rows = element('artifacts', HTMLTableSectionElement);
  /** Only the newest request fills the list; clearing makes every earlier one old. */
  private generation = 0;
  /** Whether the rows offer the content; read again with every first page of the list. */
  private downloads = false;
  constructor(
    private readonly context: ConsoleContext,
    private readonly selection: RegistrySelection,
  ) {}
  bindSearch() {
    const search = () => {
      this.context.run(() => this.list());
    };
    element('search', HTMLFormElement).onsubmit = (event) => {
      event.preventDefault();
      search();
    };
    installCatalogFilter(search);
  }
  clear() {
    this.generation++;
    element('catalog-panel', HTMLElement).removeAttribute('aria-busy');
    for (const button of element('search', HTMLFormElement).querySelectorAll<HTMLButtonElement>(
      'button[type="submit"], button:not([type])',
    ))
      button.disabled = false;
    this.rows.replaceChildren();
    const more = element('more', HTMLButtonElement);
    more.disabled = true;
    if (more.parentElement) more.parentElement.dataset['done'] = 'true';
    element('catalog-empty', HTMLDivElement).hidden = false;
    message(element('catalog-count', HTMLSpanElement), 'loaded', { count: 0 });
    message(element('empty-title', HTMLHeadingElement), 'emptyTitle');
    message(element('empty-description', HTMLParagraphElement), 'emptyDescription');
  }
  async list(after?: string): Promise<void> {
    const { client, connected, output, resource: repository } = this.context;
    const generation = ++this.generation;
    const repo = repository.value;
    const panel = element('catalog-panel', HTMLElement);
    const searchButton = element('search', HTMLFormElement).querySelector<HTMLButtonElement>(
      'button:not([type])',
    );
    const moreButton = element('more', HTMLButtonElement);
    const wasDisabled = moreButton.disabled;
    panel.setAttribute('aria-busy', 'true');
    if (searchButton) searchButton.disabled = true;
    moreButton.disabled = true;
    quietFeedback(output, 'searching');
    try {
      const [page, operations] = await Promise.all([
        client.search(repo, { ...catalogFilter(), ...(after ? { after } : {}) }),
        after ? undefined : repositoryOperations(client, repo, 'transfers'),
      ]);
      if (generation !== this.generation) return;
      if (operations) this.downloads = operations.has('downloadArtifact');
      connected(true);
      if (!after) this.rows.replaceChildren();
      for (const item of page.items) this.rows.append(this.row(repo, item));
      this.showNext(page.next);
      this.describe();
    } catch (error) {
      if (generation !== this.generation) return;
      moreButton.disabled = wasDisabled;
      throw error;
    } finally {
      if (generation === this.generation) {
        panel.removeAttribute('aria-busy');
        if (searchButton) searchButton.disabled = false;
      }
    }
  }
  private row(repo: string, item: Parameters<typeof artifactRow>[0]) {
    const { download, run } = this.context;
    return artifactRow(item, {
      open: () => {
        run(() => this.selection.open(repo, item.id, item.name));
      },
      download: this.downloads
        ? () => {
            run(() => download(repo, item.id, item.name));
          }
        : undefined,
    });
  }
  private showNext(next: string | null) {
    const more = element('more', HTMLButtonElement);
    more.disabled = next === null;
    // Hidden only when nothing is left: disabled while loading, it keeps its place.
    if (more.parentElement) more.parentElement.dataset['done'] = String(next === null);
    more.onclick = () => {
      if (next) this.context.run(() => this.list(next));
    };
  }
  private describe() {
    const count = this.rows.rows.length;
    element('catalog-empty', HTMLDivElement).hidden = count > 0;
    const filtered = Object.values(catalogFilter()).some(Boolean);
    message(
      element('empty-title', HTMLHeadingElement),
      filtered ? 'noResultsTitle' : 'searchEmptyTitle',
    );
    message(
      element('empty-description', HTMLParagraphElement),
      filtered ? 'noResults' : 'searchEmpty',
    );
    message(element('catalog-count', HTMLSpanElement), 'loaded', { count });
    quietFeedback(this.context.output, 'loaded', { count });
  }
}
