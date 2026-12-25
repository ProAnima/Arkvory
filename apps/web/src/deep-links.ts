import { element } from './dom.js';
import { feedback } from './feedback.js';
import type { MessageKey } from './messages.js';
import { formatRoute, parseRoute, sameRoute } from './routes.js';
import type { Route, View } from './routes.js';
import { currentNavigation, openView, showView } from './shell.js';

// Screens whose navigation entry appears only for credentials with the matching permission.
const restricted: Partial<Record<View, string>> = {
  administration: 'admin-nav',
  repositories: 'repositories-nav',
  services: 'services-nav',
  mirrors: 'mirrors-nav',
  cluster: 'cluster-nav',
  updates: 'updates-nav',
  privacy: 'privacy-nav',
  modules: 'modules-nav',
  capacity: 'capacity-nav',
  backups: 'backups-nav',
  fleet: 'fleet-nav',
};

export interface DeepLinkContext {
  output: HTMLOutputElement;
  repository: HTMLInputElement;
  run: (action: () => Promise<void>) => void;
  connected: () => boolean;
  isOpen: (repository: string, id: string) => boolean;
  open: (repository: string, id: string) => Promise<void>;
  /** Makes another repository the chosen one; throws while a transfer holds the current one. */
  choose: (repository: string) => void;
  /** Reads the list of the chosen repository. */
  list: () => Promise<void>;
}

/**
 * Applies #/view and #/artifact/{repository}/{id} links on load, Back/Forward and after sign-in.
 * A link that needs a credential waits until the next successful connection.
 */
export function installDeepLinks(ctx: DeepLinkContext) {
  let pending: Route | undefined;
  const available = (view: View) => {
    const nav = restricted[view];
    return !nav || !element(nav, HTMLButtonElement).hidden;
  };
  const fallback = (key: MessageKey) => {
    showView('catalog', { history: 'replace' });
    feedback(ctx.output, key, {}, 'error');
  };
  const artifact = (repository: string, id: string) => {
    const route = formatRoute({ kind: 'artifact', repository, id });
    if (ctx.isOpen(repository, id)) {
      showView('metadata', { route, history: 'keep' });
      return;
    }
    ctx.run(async () => {
      const moved = repository !== ctx.repository.value;
      if (moved) ctx.choose(repository);
      try {
        await ctx.open(repository, id);
      } catch {
        if (!sameRoute(parseRoute(location.hash), { kind: 'artifact', repository, id })) return;
        showView('catalog', { history: 'replace' });
        // The other repository has no list yet. It says what it found, so the reason comes last.
        const navigation = currentNavigation();
        if (moved) await ctx.list().catch(() => undefined);
        if (navigation === currentNavigation())
          feedback(ctx.output, 'routeArtifactMissing', {}, 'error');
      }
    });
  };
  const apply = (route: Route) => {
    if (route.kind === 'empty') return;
    if (route.kind === 'unknown') {
      fallback('routeUnknown');
      return;
    }
    if (!ctx.connected()) {
      pending = route;
      if (route.kind === 'artifact') ctx.repository.value = route.repository;
      if (route.kind === 'view' && !restricted[route.view])
        showView(route.view, { history: 'keep' });
      else {
        showView('catalog', { history: 'keep' });
        feedback(ctx.output, 'routeSignIn');
      }
      return;
    }
    if (route.kind === 'view') {
      // The page of the open file takes the address of that file: it can be shared and reloaded.
      if (available(route.view))
        openView(route.view, route.view === 'metadata' ? 'replace' : 'keep');
      else fallback('routeUnavailable');
    } else artifact(route.repository, route.id);
  };
  window.addEventListener('hashchange', () => {
    pending = undefined;
    const route = parseRoute(location.hash);
    if (route.kind === 'empty') showView('catalog', { history: 'keep' });
    else apply(route);
  });
  return {
    start() {
      apply(parseRoute(location.hash));
    },
    pending: () => pending !== undefined,
    /** Called after a connection; restricted navigation appears once management access loads. */
    async restore(ready: Promise<void>) {
      const route = pending;
      pending = undefined;
      if (!route || !sameRoute(parseRoute(location.hash), route)) return;
      await ready;
      if (ctx.connected() && sameRoute(parseRoute(location.hash), route)) apply(route);
    },
  };
}
