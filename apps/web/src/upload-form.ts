import { text } from '@proanima/arkvory-contracts';
import type { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { feedback, UiError, showFailure } from './feedback.js';
import { hashFile } from './file-hash.js';
import { installFileDrop } from './file-drop.js';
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
/** A chosen file that is not published yet. It goes to the repository it was chosen for. */
interface Waiting {
  readonly file: File;
  readonly repository: string;
  /** The upload that was started for it; the first file keeps both in the fields of the form. */
  readonly id: string;
  readonly key: string;
  /** Newer files went before it: it goes on when somebody says so. */
  readonly held: boolean;
}
/** A file chosen again goes on with the upload that was started for it. */
const sameFile = (one: File, other: File | undefined) =>
  one.name === other?.name && one.size === other.size && one.lastModified === other.lastModified;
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
    show(state: TransferState, waiting: readonly Waiting[]) {
      card.dataset['state'] = state;
      element('transfer-file', HTMLElement).textContent = waiting[0]?.file.name ?? '';
      left.hidden = waiting.length < 2;
      message(left, 'uploadsLeft', { count: waiting.length - 1 });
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
  /** The first is the one on its way. */
  private waiting: readonly Waiting[] = [];
  private person: string | undefined;
  private readonly form = element('upload', HTMLFormElement);
  private readonly uploadId = element('upload-id', HTMLInputElement);
  private readonly key = element('idempotency', HTMLInputElement);
  private readonly card = transferCard();
  private readonly busy: (busy: boolean) => void;
  constructor(private readonly deps: UploadFormDeps) {
    this.busy = installUploadControls(() => this.stop !== undefined || deps.busyElsewhere());
    const picker = element('file', HTMLInputElement);
    const choose = (files: readonly File[]) => {
      if (!files.length) return;
      this.choose(files);
      deps.run(() => this.start());
    };
    picker.addEventListener('change', () => {
      choose([...(picker.files ?? [])]);
    });
    installFileDrop(deps.repository, choose);
    this.form.onsubmit = (event) => {
      event.preventDefault();
      this.waiting = this.waiting.map((item) => ({ ...item, held: false }));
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
  /**
   * New files go first. What a pause or a failure left waits behind them with its own upload,
   * so neither takes the ID of the other. An ID typed by hand belongs to the file chosen for it.
   */
  private choose(files: readonly File[]) {
    const repository = this.deps.repository.value;
    const [first, ...rest] = this.waiting;
    const chosen: Waiting[] = files.map((file) => ({
      file,
      repository,
      id: '',
      key: '',
      held: false,
    }));
    const left = [...rest];
    if (first && this.uploadId.value === first.id) {
      if (first.repository === repository && sameFile(first.file, files[0]))
        chosen[0] = this.current({ ...first, held: false });
      else {
        left.unshift(this.current(first));
        this.take(undefined);
      }
    }
    this.waiting = [...chosen, ...left.map((item) => ({ ...item, held: true }))];
  }
  /** The server knows the upload in the field and took the file for it. */
  private adopt({ file }: Waiting) {
    const [first, ...rest] = this.waiting;
    if (first?.file === file && first.id !== this.uploadId.value)
      this.waiting = [this.current(first), ...rest];
  }
  /** The file with what the fields of the form say about its upload. */
  private current(item: Waiting): Waiting {
    return { ...item, id: this.uploadId.value, key: this.key.value };
  }
  private take(item: Waiting | undefined) {
    this.uploadId.value = item?.id ?? '';
    this.key.value = item?.key ?? '';
  }
  private empty() {
    this.waiting = [];
    this.form.reset();
    this.card.start(0);
    this.card.show('idle', this.waiting);
  }
  private release() {
    this.stop = undefined;
    this.busy(false);
  }
  private async start() {
    if (this.stop) throw new UiError('uploadRunning');
    if (!this.waiting.length) throw new UiError('chooseFileError');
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
      const [held] = this.waiting;
      if (this.stop === running && held) {
        this.card.start(held.file.size);
        this.card.show('stopped', this.waiting);
        feedback(this.card.status, 'paused');
      }
    } catch (error) {
      if (this.stop !== running) return;
      this.card.show('stopped', this.waiting);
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
    for (let item = this.waiting[0]; item && !item.held; item = this.waiting[0]) {
      const { file, repository } = item;
      this.card.start(file.size);
      this.card.show('running', this.waiting);
      const result = await this.transfer(item, running.signal);
      if (this.stop !== running) return;
      published();
      // Only a confirmed publication consumes the file, ID and key. A pause or lost
      // response must retain them for a retry of the same operation.
      this.waiting = this.waiting.slice(1);
      this.take(this.waiting[0]);
      if (!this.waiting.length) this.empty();
      await showUploaded(this.deps, repository, result.id, file);
      if (this.stop !== running) return;
    }
  }
  private async transfer(item: Waiting, signal: AbortSignal) {
    const { client } = this.deps;
    const { file, repository } = item;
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
      this.adopt(item);
    }
    return client.resume(repository, this.uploadId.value, file, {
      signal,
      prepared: { file, descriptor },
      onProgress: (bytes) => {
        this.adopt(item);
        this.card.advance(bytes);
        feedback(this.card.status, 'uploading', {
          percent: Math.round((bytes / Math.max(1, file.size)) * 100),
        });
      },
    });
  }
}
