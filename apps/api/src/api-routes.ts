import type { FastifyInstance } from 'fastify';
import type { DiagnosticLogger } from '@proanima/arkvory-infrastructure';
import type { createApiServices } from './api-services.js';
import type { ApplicationRoutes, ServedApplication } from './application.js';
import type { RequestContext } from './request-context.js';
import type { TransferControls } from './transfer-controls.js';
import type { resolveUploadTimeouts } from './upload-policy.js';
import { createUploadAdmission } from './upload-admission.js';
import { createContentSender } from './download-routes.js';
import { createDownloadAdmission } from './download-admission.js';
import { registerOperationRoutes } from './operation-routes.js';
import { registerIdentityRoutes } from './identity-routes.js';
import { registerServiceRoutes } from './service-routes.js';
import { registerPlacementRoutes } from './placement-routes.js';
import { registerCleanupRoutes } from './cleanup-routes.js';
import { registerUploadRoutes } from './upload-routes.js';
import { registerBackupRoutes } from './backup-routes.js';
import { registerExtensionRoutes, type ExtensionServices } from './extension-routes.js';
import type { ModuleRouteSet } from './extension-registry.js';

interface Composition {
  scopes: ExtensionServices['scopes'];
  services: ReturnType<typeof createApiServices>;
  /** In the order of their list; each adds its routes between those of the server. */
  applications: readonly Pick<ServedApplication, 'routes'>[];
  context: RequestContext;
  transfers: TransferControls;
  available: () => boolean;
  role: 'api' | 'reader';
  policy: ReturnType<typeof resolveUploadTimeouts>;
  diagnostics: Pick<DiagnosticLogger, 'write'>;
  /** Enabled modules of this process (ADR 0079): their routes and `capabilities.modules`. */
  modules: readonly { readonly id: string; readonly kind: string }[];
  /** Routes and transfer offers of running modules (ADR 0083, N7; ADR 0079, 5.2). */
  extensions: readonly ModuleRouteSet[];
}

/** Explicit HTTP wiring; the complete composition is never passed into a route handler. */
export function registerApiRoutes(app: FastifyInstance, dependencies: Composition) {
  const {
    services: s,
    context,
    transfers,
    available,
    role,
    policy,
    diagnostics,
    modules,
    extensions,
  } = dependencies;
  const { principal, signal } = context;
  const modifying = createUploadAdmission(transfers.uploadGate, context, available);
  registerOperationRoutes(app, s.access, principal, role);
  registerIdentityRoutes(app, {
    service: s.identity,
    principal,
    signal,
    anonymousGate: transfers.loginGate,
    accountGate: transfers.accountGate,
    throttle: s.authThrottle,
    ownerSetup: s.ownerSetup,
  });
  registerServiceRoutes(app, s.access, principal, role, {
    maxObjectBytes: s.service.maxObjectBytes,
    selfRegistration: s.identity.allowRegistration,
    modules,
    transfer: () => extensions.flatMap((set) => set.offers),
  });
  const sendContent = createContentSender({
    service: s.service,
    admit: createDownloadAdmission(transfers),
    downloadBandwidth: transfers.downloadBandwidth,
    principal,
    signal,
    diagnostics,
    pins: s.pins,
  });
  const shared = {
    principal,
    signal,
    context,
    modifying,
    sendContent,
    bandwidth: transfers.uploadBandwidth,
    policy,
    diagnostics,
    role,
  };
  const registerApplications = (place: keyof ApplicationRoutes) => {
    for (const { routes } of dependencies.applications)
      routes[place]?.(app, { ...shared, modules: new Set(modules.map((m) => m.id)) });
  };
  registerApplications('beforeModules');
  registerExtensionRoutes(
    app,
    extensions.flatMap((set) => set.routes),
    {
      ...shared,
      downloadGate: transfers.downloadGate,
      downloadBandwidth: transfers.downloadBandwidth,
      maxObjectBytes: s.service.maxObjectBytes,
      scopes: (module) => dependencies.scopes(module),
    },
  );
  registerApplications('afterModules');
  registerCleanupRoutes(app, s.cleanup, principal);
  registerPlacementRoutes(app, s.placement, principal);
  registerApplications('afterPlacement');
  registerBackupRoutes(app, s.backup, principal);
  registerApplications('afterBackups');
  registerUploadRoutes(app, {
    storage: s.service,
    queue: s.completion,
    principal,
    signal,
    modifying,
    bandwidth: transfers.uploadBandwidth,
    policy,
    diagnostics,
  });
  registerApplications('afterUploads');
}
