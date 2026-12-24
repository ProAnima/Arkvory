import type { FastifyInstance } from 'fastify';
import type { ExtensionServices } from './extension-routes.js';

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
 * The routes of an application between those of the server, named by what they follow. Which route
 * answers a path does not depend on the order; the order of Fastify's scopes and hooks does.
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
