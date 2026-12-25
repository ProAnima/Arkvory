import type { ArkvoryClient } from '@proanima/arkvory-sdk';

/**
 * What the console knows of an application: one entrance instead of its separate parts (ADR 0106,
 * step V2.3). `applications.ts` lists the applications of the console.
 */
export interface WebApplication {
  /**
   * Called once, when the page speaks its language and the client exists. It makes no part yet:
   * a part takes hold of the page, and each has its place among the parts of the console.
   */
  install(context: ConsoleContext): InstalledApplication;
}

/** What the parts of all applications share; the console owns it. */
export interface ConsoleContext {
  readonly client: ArkvoryClient;
  /** The credential in use, empty when signed out. A change of it is an `input` event. */
  readonly token: HTMLInputElement;
  /**
   * The id of the chosen resource. An answer belongs on the screen only while this value
   * and the credential are the ones it was asked with.
   */
  readonly resource: HTMLInputElement;
  /** The status line of the console. */
  readonly output: HTMLOutputElement;
  /** Runs an action and reports its failure in `output`; an expired session ends there. */
  readonly run: (action: () => Promise<void>) => void;
  /** Puts content into the download queue of the console. */
  readonly download: (resource: string, item: string, name: string) => Promise<void>;
  /**
   * Tells the console whether the chosen resource answered. True also reads the panels of the
   * resource again, false clears them.
   */
  readonly connected: (connected: boolean) => void;
  /**
   * Chooses another resource and shows its list, or its storage settings instead. Nothing
   * happens while a transfer of this page runs.
   */
  readonly choose: (resource: string, storage?: boolean) => void;
  /** Chooses another resource for the page on the screen. Nothing happens during a transfer. */
  readonly change: (resource: string) => void;
}

/** One answer of the quick search. */
export interface FoundItem {
  readonly name: string;
  /** The resource it belongs to. */
  readonly place: string;
  readonly open: () => void;
}

export interface InstalledApplication {
  readonly pages: ApplicationPages;
  /** Present in exactly one application of the console: there is one list and one open item. */
  readonly content?: ContentScreens;
}

/**
 * Pages with an entry of their own in the navigation, named by the page of Core they follow. The
 * console makes, connects and clears them at that place, in the order it always had.
 */
export interface ApplicationPages {
  readonly afterUpdates?: () => ApplicationPage;
  readonly afterModules?: () => ApplicationPage;
}

export interface ApplicationPage {
  /** Settles once it is known whether the entry shows; links wait for it. It never rejects. */
  connect(administrator: boolean): Promise<void>;
  /** Hides the entry and drops the data: another credential or resource comes next. */
  clear(): void;
}

/** The list of the chosen resource and the item opened from it. */
export interface ContentScreens {
  /** Made after the pages of management, before the state of the connection, which connects them. */
  readonly panels: () => ResourcePanels;
  readonly parts: ContentParts;
  /** Reads the list again from its first page. */
  list(): Promise<void>;
  /** Shows the storage settings of the chosen resource. */
  showStorage(): void;
  /** Opens one item by its address; rejects when it cannot be shown. */
  open(resource: string, item: string): Promise<void>;
  isOpen(resource: string, item: string): boolean;
  /** A few items by a part of their name, from every resource this person may read. */
  find(text: string): Promise<readonly FoundItem[]>;
  /**
   * Empties the list, then the panels through `connected(false)`, then the open item. Answers
   * still on their way must change nothing after it.
   */
  clear(): void;
  /** Signed out: also drops what outlives a change of the resource. */
  forget(): void;
  /**
   * Somebody signed in, by name if the credential has one: what another person left on the pages
   * of transfers goes.
   */
  signedIn(name: string | undefined): void;
  /** The upload in flight. The console chooses no other resource while there is one. */
  transfer(): AbortController | undefined;
}

export interface ResourcePanels {
  connect(resource: string): Promise<void>;
  clear(): void;
}

/**
 * Where the console makes the parts of the content among its own, named by what they follow or
 * precede. Handlers of the same event run in the order they were added, so the places are part
 * of the behaviour.
 */
export interface ContentParts {
  /** After the report, the settings and the tours. */
  readonly beforeDownloads: () => void;
  /** Before backups. */
  readonly afterDownloads: () => void;
  /** Before the console listens to the credential and the chosen resource. */
  readonly afterBackups: () => void;
  /** After those listeners. */
  readonly beforeAdministration: () => void;
  /** After the forms of signing in, before the address of the page is read. */
  readonly afterSignIn: () => void;
}
