import { text } from '@proanima/arkvory-contracts';
import { installAnnotationEditor } from './annotation-editor.js';
import type { ConsoleContext } from './application.js';
import { installArtifactDeletion } from './artifact-deletion.js';
import { installArtifactSummary } from './artifact-summary.js';
import { installBuildAttachments } from './build-attachments.js';
import { element } from './dom.js';
import { installDownloadLink } from './download-link.js';
import { feedback, quietFeedback, UiError } from './feedback.js';
import { withFieldErrors } from './field-errors.js';
import { installPromotionPanel } from './promotion-panel.js';
import { part } from './registry-part.js';
import { formatRoute } from './routes.js';
import { currentNavigation, setArtifactRoute, showView } from './shell.js';

interface Selected {
  readonly repository: string;
  readonly id: string;
  readonly name: string;
  /** The revision of the labels and metadata on the screen; a save replaces it. */
  revision: number;
}

const annotationFields = {
  '/value/labels': 'labels',
  '/value/metadata': 'metadata',
  '/value/collections': 'collections',
};

/** The artifact the console shows. Nothing else keeps which one it is: ask `isOpen`. */
export class RegistrySelection {
  private selected: Selected | undefined;
  /** Grows with every opening and clearing: an answer for an earlier artifact is dropped. */
  private generation = 0;
  /** The labels and metadata as the server has them, to tell unsaved changes. */
  private saved = '';
  private readonly downloadLink = part(() =>
    installDownloadLink(this.context.client, () => this.selected),
  );
  private readonly annotationEditor = part(installAnnotationEditor);
  private readonly attachments = part(() =>
    installBuildAttachments(this.context.client, this.context.download),
  );
  private readonly deletion = part(() =>
    installArtifactDeletion(this.context.client, () => this.deleted()),
  );
  private readonly summary = part(() =>
    installArtifactSummary(this.context.client, this.context.output),
  );
  private readonly promotion = part(() =>
    installPromotionPanel(this.context.client, this.context.run, () => {
      this.clear();
      showView('catalog');
      this.context.run(() => this.list());
    }),
  );
  constructor(
    private readonly context: ConsoleContext,
    private readonly list: () => Promise<void>,
  ) {}
  installLink() {
    this.downloadLink();
  }
  installEditor() {
    this.annotationEditor();
    this.attachments();
    this.deletion();
  }
  installDetails() {
    this.summary();
    this.promotion();
  }
  bindForms() {
    element('edit', HTMLFormElement).onsubmit = (event) => {
      event.preventDefault();
      this.context.run(withFieldErrors(annotationFields, () => this.save()));
    };
    element('register-package', HTMLButtonElement).onclick = () => {
      this.context.run(() => this.registerPackage());
    };
    element('download', HTMLButtonElement).onclick = () => {
      this.context.run(async () => {
        const { repository, id, name } = this.current();
        await this.context.download(repository, id, name);
      });
    };
    element('asset', HTMLFormElement).onsubmit = (event) => {
      event.preventDefault();
      this.context.run(() => this.assignAsset());
    };
  }
  isOpen(repository: string, id: string) {
    return this.selected?.repository === repository && this.selected.id === id;
  }
  /** Whether a file is being attached to the build: it holds the page like an upload does. */
  uploading() {
    return this.attachments().isUploading();
  }
  /** Labels and metadata as they are on the screen now. */
  private draft() {
    const texts = ['labels', 'collections'].map((id) => element(id, HTMLInputElement).value);
    return JSON.stringify([...texts, this.annotationEditor().draft()]);
  }
  /** Reads an artifact anew, unless it is open with unsaved changes or a file on its way. */
  async open(repo: string, id: string, knownName?: string): Promise<void> {
    if (this.isOpen(repo, id) && (this.uploading() || this.draft() !== this.saved)) {
      showView('metadata');
      return;
    }
    this.clear();
    const { client, output, resource: repository } = this.context;
    const generation = ++this.generation;
    const navigation = currentNavigation();
    const name = knownName ?? (await client.artifact(repo, id)).descriptor.name;
    if (generation !== this.generation || repo !== repository.value) return;
    const [annotations, first] = await Promise.all([
      client.annotations(repo, id),
      client.operations({ repository: repo, limit: 100 }),
    ]);
    const operations = new Set(first.items.map((operation) => operation.operationId));
    let after = first.next;
    while (after) {
      const next = await client.operations({ repository: repo, limit: 100, after });
      for (const operation of next.items) operations.add(operation.operationId);
      after = next.next;
    }
    if (generation !== this.generation || repo !== repository.value) return;
    this.selected = { repository: repo, id, revision: annotations.revision, name };
    this.show(this.selected, annotations, operations);
    const route = formatRoute({ kind: 'artifact', repository: repo, id });
    setArtifactRoute(route);
    if (navigation === currentNavigation()) {
      showView('metadata', { route });
      quietFeedback(output, 'revisionStatus', { revision: annotations.revision });
    }
    this.promotion().open(repo, id, operations);
    await this.summary().open(repo, id);
    if (generation !== this.generation) return;
    await this.attachments().open(repo, id, operations);
    if (generation === this.generation)
      this.deletion().open(repo, id, operations.has('deleteArtifact'));
  }
  clear() {
    this.summary().clear();
    this.promotion().clear();
    this.deletion().clear();
    this.attachments().clear();
    this.annotationEditor().set({}, false);
    this.generation++;
    this.selected = undefined;
    setArtifactRoute(undefined);
    element('selected-name', HTMLHeadingElement).textContent = '';
    element('selected-name', HTMLHeadingElement).hidden = true;
    for (const id of ['selected', 'labels', 'collections'])
      element(id, HTMLInputElement).value = '';
    element('metadata', HTMLTextAreaElement).value = '{}';
    for (const id of ['editor', 'artifact-actions', 'artifact-more'])
      element(id, HTMLElement).hidden = true;
    element('artifact-more', HTMLDetailsElement).open = false;
    element('editor-empty', HTMLDivElement).hidden = false;
  }
  /** Fills the editor and shows only what the credential may do with this artifact. */
  private show(
    artifact: Selected,
    annotations: Awaited<ReturnType<ConsoleContext['client']['annotations']>>,
    operations: ReadonlySet<string>,
  ) {
    const editable = operations.has('setAnnotations');
    element('selected-name', HTMLHeadingElement).textContent = artifact.name;
    element('selected-name', HTMLHeadingElement).hidden = false;
    element('selected', HTMLInputElement).value = artifact.id;
    element('labels', HTMLInputElement).value = annotations.labels.join(', ');
    element('collections', HTMLInputElement).value = annotations.collections.join(', ');
    this.annotationEditor().set(annotations.metadata, editable);
    for (const id of ['labels', 'collections']) element(id, HTMLInputElement).disabled = !editable;
    this.saved = this.draft();
    element('annotation-save', HTMLButtonElement).disabled = !editable;
    element('download', HTMLButtonElement).hidden = !operations.has('downloadArtifact');
    this.downloadLink().open(operations.has('createDownloadLink'));
    element('register-package', HTMLButtonElement).hidden = !operations.has('registerPackage');
    element('asset', HTMLFormElement).hidden = !operations.has('setAsset');
    for (const id of ['editor', 'artifact-actions', 'artifact-more'])
      element(id, HTMLElement).hidden = false;
    element('editor-empty', HTMLDivElement).hidden = true;
  }
  private current(): Selected {
    if (!this.selected) throw new UiError('selectError');
    return this.selected;
  }
  private async deleted(): Promise<void> {
    const { output } = this.context;
    this.clear();
    showView('catalog');
    try {
      await this.list();
      feedback(output, 'deletionDone', {}, 'success');
    } catch {
      feedback(output, 'deletionRefresh', {}, 'error');
    }
  }
  private async save(): Promise<void> {
    const { client, output } = this.context;
    const artifact = this.current();
    const split = (id: string) =>
      element(id, HTMLInputElement)
        .value.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const metadata = this.annotationEditor().read();
    const save = element('annotation-save', HTMLButtonElement);
    if (save.disabled) return;
    save.disabled = true;
    const sent = this.draft();
    try {
      const next = await client.annotate(artifact.repository, artifact.id, artifact.revision, {
        labels: split('labels'),
        collections: split('collections'),
        metadata,
      });
      if (this.selected !== artifact) return;
      artifact.revision = next.revision;
      this.saved = sent;
      // Keep any new text entered while the request was in flight.
      feedback(output, 'saved', { revision: next.revision }, 'success');
    } finally {
      if (this.selected === artifact) save.disabled = false;
    }
  }
  private async registerPackage(): Promise<void> {
    const { client, output } = this.context;
    const { repository, id } = this.current();
    const value = await client.registerPackage(repository, id);
    feedback(
      output,
      'registered',
      { name: text(value['name']), version: text(value['version']) },
      'success',
    );
  }
  private async assignAsset(): Promise<void> {
    const { client, output } = this.context;
    const { repository, id } = this.current();
    const result = await client.setAsset(
      repository,
      element('asset-path', HTMLInputElement).value,
      id,
      Number(element('asset-revision', HTMLInputElement).value),
    );
    element('asset-revision', HTMLInputElement).value = String(result.revision);
    feedback(output, 'assigned', { revision: result.revision }, 'success');
  }
}
