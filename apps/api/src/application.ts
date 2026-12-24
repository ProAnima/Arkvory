import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Principal } from '@proanima/arkvory-domain';
import type { ExtensionServices } from './extension-routes.js';
import type { HttpFailure } from './http-failure.js';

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
