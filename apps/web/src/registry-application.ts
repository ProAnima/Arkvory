import type { ConsoleContext, InstalledApplication, WebApplication } from './application.js';
import { installAssetHistory } from './asset-history.js';
import { CapacityPage } from './capacity-page.js';
import { element } from './dom.js';
import { MirrorsPage } from './mirrors-page.js';
import { installPackageView } from './packages.js';
import { RegistryCatalog } from './registry-catalog.js';
import { part } from './registry-part.js';
import { RegistrySelection } from './registry-selection.js';
import { installRepositoryStorage } from './repository-storage.js';
import { installUploadForm } from './upload-form.js';

/** Registry in the console: repositories, artifacts, packages, mirrors and storage. */
export const registry: WebApplication = { install };

function install(context: ConsoleContext): InstalledApplication {
  const { client, token, resource: repository, output, run } = context;
  const selection: RegistrySelection = new RegistrySelection(context, () => catalog.list());
  const catalog: RegistryCatalog = new RegistryCatalog(context, selection);
  const upload = part(() =>
    installUploadForm({
      client,
      repository,
      output,
      run,
      list: () => catalog.list(),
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
    installPackageView(client, repository, token, run, (id) =>
      selection.open(repository.value, id),
    ),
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
        },
      },
      list: () => catalog.list(),
      showStorage: () => {
        element('storage-panel', HTMLDetailsElement).open = true;
      },
      open: (repo, id) => selection.open(repo, id),
      isOpen: (repo, id) => selection.isOpen(repo, id),
      clear: () => {
        catalog.clear();
        context.connected(false);
        selection.clear();
        clearPackages()();
      },
      forget: () => {
        resetHistory()();
      },
      transfer: () => upload().signal(),
    },
  };
}
