import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { StorageService } from '@proanima/arkvory-application';
import type { Principal } from '@proanima/arkvory-domain';
import type {
  HostServiceSources,
  PostgresCatalog,
  PostgresContentPins,
  PostgresServices,
  StagingArea,
  StorageBackends,
} from '@proanima/arkvory-infrastructure';
import type { ApplicationMetrics } from './api-metrics.js';
import type { ServerConfig } from './config.js';
import type { ExtensionServices } from './extension-routes.js';
import type { HttpFailure } from './http-failure.js';
import type { ResponseDiagnostics } from './response-diagnostics.js';
import type { TopologyParts } from './topology-routes.js';

/**
 * What the server knows of an application: one entrance instead of its separate parts (ADR 0106,
 * step V2.3). `applications.ts` lists the applications of the process.
 */
export interface ApiApplication {
  /**
   * The catalogue modules read, built when the first of them asks: while the process starts,
   * before `create`. Absent when the application has none.
   */
  readonly moduleCatalog?: (
    resources: ModuleCatalogResources,
  ) => ReturnType<HostServiceSources['catalog']>;
  /**
   * Creates the services of the application once the process owns the storage. It starts nothing
   * and opens nothing: the server closes `resources` at the stop and after a failed start.
   */
  create(resources: ApplicationResources): ServedApplication;
}

export type ModuleCatalogResources = Pick<ApplicationResources, 'catalog' | 'blobs' | 'pins'>;

/** The objects of the process every application shares; the server closes them. */
export interface ApplicationResources {
  readonly config: ServerConfig;
  readonly catalog: PostgresCatalog;
  readonly blobs: StorageBackends;
  readonly pins: PostgresContentPins;
  /** Room for the temporary files of uploads on the data volume (ADR 0083, N9). */
  readonly staging: StagingArea;
  /** Every upload and download of the process goes through this one service. */
  readonly storage: StorageService;
  readonly serviceAccounts: PostgresServices;
}

/** An application at work: the parts the server puts among its own. */
export interface ServedApplication {
  /** Repositories nobody may change through the API, whatever the grants. */
  readonly readOnly: readonly string[];
  readonly access: ApplicationAccess;
  readonly routes: ApplicationRoutes;
  readonly metrics: ApplicationMetrics;
  /** What the application adds to the report of this installation and to a feedback report. */
  readonly report?: ApplicationReport;
  /** Where refused and failed requests to a repository are written down for its people. */
  readonly failures?: ConstructorParameters<typeof ResponseDiagnostics>[1];
  /**
   * One bounded round of the work that is due, every minute on the writer. `available` turns
   * false when the process loses its storage: ask it before every step.
   */
  upkeep?(available: () => boolean): Promise<void>;
  /** The end of the round, also after a failed `upkeep`: removes what broken uploads left. */
  sweep?(available: () => boolean): Promise<void>;
}

/** The part of the report the server cannot tell itself. */
export type ApplicationReport = Omit<
  TopologyParts,
  | 'siteName'
  | 'version'
  | 'role'
  | 'available'
  | 'draining'
  | 'replica'
  | 'updates'
  | 'downloads'
  | 'pool'
>;

/** What the server gives the routes of an application; the routes of modules take the same. */
export interface RouteContext extends Pick<
  ExtensionServices,
  | 'principal'
  | 'signal'
  | 'context'
  | 'modifying'
  | 'sendContent'
  | 'bandwidth'
  | 'policy'
  | 'diagnostics'
  | 'role'
> {
  /** Ids of the modules that run in this process and serve clients. */
  readonly modules: ReadonlySet<string>;
}

export type RegisterRoutes = (app: FastifyInstance, context: RouteContext) => void;

/**
 * The routes of an application between those of the server, named by what they follow or precede.
 * With these places the server registers its routes, scopes and hooks in the order it always had.
 */
export interface ApplicationRoutes {
  /** After sign-in, accounts and capabilities, before the routes of modules. */
  readonly beforeModules?: RegisterRoutes;
  /** After the routes of modules, before the cleanup and the placement of content. */
  readonly afterModules?: RegisterRoutes;
  /** After the placement of content, before backups. */
  readonly afterPlacement?: RegisterRoutes;
  /** After backups, before uploads. */
  readonly afterBackups?: RegisterRoutes;
  /** After uploads, the last of the API. */
  readonly afterUploads?: RegisterRoutes;
}

/**
 * How the callers of an application are told, beside the common rule of the server: a key in
 * `Authorization: Bearer`, refused in the server's own document. The server keeps the checks
 * themselves and their order; an application only names what differs on its paths.
 */
export interface ApplicationAccess {
  /** Protocols with paths of their own; the first that serves a request speaks for it. */
  readonly protocols: readonly ProtocolAccess[];
  /**
   * Who asks by a credential that is not in the Authorization header. The server looks here
   * before it looks for a key and checks no rights: the answer must name a principal that may do
   * no more than the credential allows. Undefined: the request has no such credential.
   */
  identify?(request: FastifyRequest): Promise<Identified> | undefined;
}

export type Identified = { readonly principal: Principal } | { readonly failure: HttpFailure };

/** A protocol whose clients send the key and read a refusal in their own way. */
export interface ProtocolAccess {
  /** Told by the route of the request, never by what the caller sent. */
  serves(request: FastifyRequest): boolean;
  /** The key in the Authorization header; empty when the header holds none. */
  credential(authorization: string | undefined): string;
  /** Sends a refusal, with the challenge to sign in when the protocol has one. */
  refuse(request: FastifyRequest, reply: FastifyReply, failure: HttpFailure): Promise<FastifyReply>;
  /**
   * Routes that read although their method is one of changes. A read-only token may call them,
   * so each checks the right to write by itself where its request asks for one.
   */
  readonly reads?: ReadonlySet<string>;
}
