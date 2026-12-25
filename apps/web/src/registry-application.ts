import type { ConsoleContext, InstalledApplication, WebApplication } from './application.js';
import { installAssetHistory } from './asset-history.js';
import { CapacityPage } from './capacity-page.js';
import { element } from './dom.js';
import { MirrorsPage } from './mirrors-page.js';
import { installPackageView } from './packages.js';
import { RegistryCatalog } from './registry-catalog.js';
import { part } from './registry-part.js';
import { installUploadRight } from './registry-rights.js';
import { RegistrySelection } from './registry-selection.js';
import { installRepositoryStorage } from './repository-storage.js';
import { installRepositorySwitch } from './repository-switch.js';
import { formatRoute } from './routes.js';
import { openView, showView } from './shell.js';
import { UploadForm } from './upload-form.js';

/** Registry in the console: repositories, artifacts, packages, mirrors and storage. */
export const registry: WebApplication = { install };

/** The address of a file also chooses its repository, which need not be the one on the screen. */
function openByAddress(repository: string, id: string) {
  location.hash = formatRoute({ kind: 'artifact', repository, id });
}

/** The storage settings of the chosen repository, below the list of repositories. */
function showStorage() {
  // Asked for on the page itself, its list is there already.
  if (document.documentElement.dataset['screen'] === 'repositories') showView('repositories');
  else openView('repositories');
  const storage = element('storage-panel', HTMLDetailsElement);
  storage.open = true;
  // The settings scroll into place by themselves once they are read.
  storage.querySelector('summary')?.focus({ preventScroll: true });
}

function install(context: ConsoleContext): InstalledApplication {
  const { client, token, resource: repository, run } = context;
  const selection: RegistrySelection = new RegistrySelection(context, () => catalog.list());
  const catalog: RegistryCatalog = new RegistryCatalog(context, selection);
  const upload = part(
    () =>
      new UploadForm({
        client,
        repository,
        run,
        // A session that ended under an upload leaves nothing to read.
        list: () => (token.value ? catalog.list() : Promise.resolve()),
        open: openByAddress,
        busyElsewhere: () => selection.uploading(),
      }),
  );
  const resetHistory = part(() =>
    installAssetHistory(
      client,
      repository,
      token,
      (repo, id, name) => selection.open(repo, id, name),
      run,
    ),
  );
  const clearPackages = part(() =>
    installPackageView(context, (id) => selection.open(repository.value, id)),
  );
  return {
    pages: {
      afterUpdates: part(
        () =>
          new MirrorsPage(client, (id) => {
            context.choose(id);
          }),
      ),
      afterModules: part(
        () =>
          new CapacityPage(client, (id) => {
            context.choose(id, true);
          }),
      ),
    },
    content: {
      panels: part(() => installRepositoryStorage(client)),
      parts: {
        beforeDownloads: () => {
          selection.installLink();
        },
        afterDownloads: () => {
          selection.installEditor();
          upload();
          installUploadRight(client, repository, token);
        },
        afterBackups: () => {
          selection.installDetails();
        },
        // Both follow the credential and the repository by themselves, after the console.
        beforeAdministration: () => {
          resetHistory();
          clearPackages();
        },
        afterSignIn: () => {
          catalog.bindSearch();
          selection.bindForms();
          installRepositorySwitch(context.change);
        },
      },
      list: () => catalog.list(),
      showStorage,
      open: (repo, id) => selection.open(repo, id),
      isOpen: (repo, id) => selection.isOpen(repo, id),
      find: async (text) => {
        const page = await client.searchAll({ q: text, limit: 8 });
        return page.items.map(({ name, repository: place, id }) => ({
          name,
          place,
          open: () => {
            openByAddress(place, id);
          },
        }));
      },
      clear: () => {
        catalog.clear();
        context.connected(false);
        selection.clear();
        clearPackages()();
      },
      forget: () => {
        resetHistory()();
      },
      signedIn: (name) => {
        upload().signedIn(name);
      },
      transfer: () => upload().signal(),
    },
  };
}
