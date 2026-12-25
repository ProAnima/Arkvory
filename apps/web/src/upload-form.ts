import { text } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { feedback, UiError, showFailure } from './feedback.js';
import { hashFile } from './file-hash.js';
import { exceedsServerLimit } from './server-limits.js';
import { message } from './i18n.js';
import { installUploadControls } from './upload-controls.js';
import { addUploadResult, clearUploadResults } from './upload-results.js';
import type { consoleRunner } from './console-runner.js';

interface UploadFormDeps {
  readonly client: ArkvoryClient;
  readonly repository: HTMLInputElement;
  readonly run: ReturnType<typeof consoleRunner>;
  /** Refreshes the catalog after a publication. */
  readonly list: () => Promise<void>;
  /** Opens a published file, whatever repository is chosen by then. */
  readonly open: (repository: string, id: string) => void;
  /** Another upload of the page (a build attachment) also holds the interaction lock. */
  readonly busyElsewhere: () => boolean;
}

/** The transfer card shows the buttons that make sense now (components.css reads the state). */
type TransferState = 'idle' | 'running' | 'stopped';
/** The files chosen together. They go one after another to the repository they were chosen for. */
interface Batch {
  readonly repository: string;
  /** Not published yet; the first is the one on its way. */
  readonly files: readonly File[];
}
const nothing: Batch = { repository: '', files: [] };
const isPackage = (name: string) => name.toLowerCase().endsWith('.upack');

/** Shows the uploaded file; a UPack becomes a package without another step. */
async function showUploaded(deps: UploadFormDeps, repo: string, id: string, file: File) {
  const result = addUploadResult({
    name: file.name,
    size: file.size,
    open: () => {
      deps.open(repo, id);
    },
  });
  if (!isPackage(file.name)) return;
  try {
    const value = await deps.client.registerPackage(repo, id);
    result.registered({ name: text(value['name']), version: text(value['version']) });
  } catch (error) {
    result.unregistered(error);
  }
}

/** The card of the transfer: which file it is, how many are left, how far it has come. */
function transferCard() {
  const card = element('transfer', HTMLDivElement),
    progress = element('progress', HTMLProgressElement),
    status = element('transfer-status', HTMLOutputElement),
    left = element('transfer-left', HTMLElement);
  return {
    status,
    show(state: TransferState, { files }: Batch) {
      card.dataset['state'] = state;
      element('transfer-file', HTMLElement).textContent = files[0]?.name ?? '';
      left.hidden = files.length < 2;
      message(left, 'uploadsLeft', { count: files.length - 1 });
    },
    start(size: number) {
      progress.max = Math.max(1, size);
      progress.value = 0;
      feedback(status, 'transferIdle');
    },
    advance(bytes: number) {
      progress.value = bytes;
    },
  };
}

/**
 * The upload form of the catalog: chosen files start at once and go one after another; hashing,
 * creating and resuming with progress, pause and a fresh start; a UPack file is registered as a
 * package by itself. The form owns the transfer in flight; the console asks it whether one runs.
 */
export class UploadForm {
  private stop: AbortController | undefined;
  private batch = nothing;
  private person: string | undefined;
  private readonly form = element('upload', HTMLFormElement);
  private readonly uploadId = element('upload-id', HTMLInputElement);
  private readonly key = element('idempotency', HTMLInputElement);
  private readonly card = transferCard();
  private readonly busy: (busy: boolean) => void;
  constructor(private readonly deps: UploadFormDeps) {
    this.busy = installUploadControls(() => this.stop !== undefined || deps.busyElsewhere());
    const picker = element('file', HTMLInputElement);
    picker.addEventListener('change', () => {
      this.batch = { repository: deps.repository.value, files: [...(picker.files ?? [])] };
      this.card.start(0);
      if (this.batch.files.length) this.form.requestSubmit();
      else this.card.show('idle', this.batch);
    });
    this.form.onsubmit = (event) => {
      event.preventDefault();
      deps.run(() => this.start());
    };
    element('cancel', HTMLButtonElement).onclick = () => this.stop?.abort();
    element('new-upload', HTMLButtonElement).onclick = () => {
      if (!this.stop) this.empty();
    };
  }
  /** The transfer in flight. */
  signal() {
    return this.stop;
  }
  /**
   * Somebody signed in. What a person left unfinished waits for the same person: a session may
   * end in the middle of a long upload. Anybody else, and a key without a name, starts anew.
   */
  signedIn(name: string | undefined) {
    if (name !== undefined && name === this.person) return;
    this.person = name;
    this.stop?.abort();
    if (this.stop) this.release();
    this.empty();
    clearUploadResults();
  }
  private empty() {
    this.batch = nothing;
    this.form.reset();
    this.card.start(0);
    this.card.show('idle', this.batch);
  }
  private release() {
    this.stop = undefined;
    this.busy(false);
  }
  private async start() {
    if (this.stop) throw new UiError('uploadRunning');
    if (!this.batch.files.length) throw new UiError('chooseFileError');
    const running = new AbortController();
    this.stop = running;
    this.busy(true);
    let published = false;
    // The list reports its own failure when it is opened; the uploads themselves are done.
    const list = async () => {
      if (published && this.stop === running) await this.deps.list().catch(() => undefined);
    };
    try {
      await this.sendAll(running, () => {
        published = true;
      });
      await list();
    } catch (error) {
      if (this.stop !== running) return;
      this.card.show('stopped', this.batch);
      if (running.signal.aborted) feedback(this.card.status, 'paused');
      else showFailure(this.card.status, error);
      await list();
      if (!running.signal.aborted) throw error;
    } finally {
      if (this.stop === running) this.release();
    }
  }
  /** Sends what is left of the files; returns early when the form went to another person. */
  private async sendAll(running: AbortController, published: () => void) {
    const { repository } = this.batch;
    for (let file = this.batch.files[0]; file; file = this.batch.files[0]) {
      this.card.start(file.size);
      this.card.show('running', this.batch);
      const result = await this.transfer(file, repository, running.signal);
      if (this.stop !== running) return;
      published();
      // Only a confirmed publication consumes the file, ID and key. A pause or lost
      // response must retain them for a retry of the same operation.
      this.batch = { repository, files: this.batch.files.slice(1) };
      this.uploadId.value = '';
      this.key.value = '';
      if (!this.batch.files.length) this.empty();
      await showUploaded(this.deps, repository, result.id, file);
      if (this.stop !== running) return;
    }
  }
  private async transfer(file: File, repository: string, signal: AbortSignal) {
    const { client } = this.deps;
    if (await exceedsServerLimit(client, file.size)) throw new UiError('fileTooLarge');
    const sha256 = await hashFile(file, signal, (bytes) => {
      this.card.advance(bytes);
      feedback(this.card.status, 'hashing');
    });
    const descriptor = {
      name: file.name,
      size: String(file.size),
      sha256,
      labels: [],
      metadata: {},
    };
    if (!this.uploadId.value) {
      if (!this.key.value) this.key.value = crypto.randomUUID();
      const upload = await client.create(repository, this.key.value, descriptor, signal);
      this.uploadId.value = upload.id;
    }
    return client.resume(repository, this.uploadId.value, file, {
      signal,
      prepared: { file, descriptor },
      onProgress: (bytes) => {
        this.card.advance(bytes);
        feedback(this.card.status, 'uploading', {
          percent: Math.round((bytes / Math.max(1, file.size)) * 100),
        });
      },
    });
  }
}
