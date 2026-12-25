import type { ContentScreens, InstalledApplication } from './application.js';
import { applications } from './applications.js';
import { consoleRunner } from './console-runner.js';
import { ManagementConsole } from './management.js';
import { ArkvoryClient } from '@proanima/arkvory-sdk';
import { element } from './dom.js';
import { initializeLanguage } from './i18n.js';
import { feedback, UiError } from './feedback.js';
import { initializeGuides } from './guides.js';
import { initializeShell, openView, showView } from './shell.js';
import { showAccount } from './account-view.js';
import { forgetPasswords } from './password-field.js';
import { installCommandPalette } from './command-palette.js';
import { isView } from './routes.js';
import { installConnectionState } from './connection-state.js';
import { installDeepLinks } from './deep-links.js';
import { installAdministration } from './administration.js';
import { installDownloads } from './downloads.js';
import { installUpdates } from './updates.js';
import { FleetPage } from './fleet-page.js';
import { ModulesPage } from './modules-page.js';
import { installBackups } from './backups.js';
import { installUserTokens } from './user-tokens.js';
import { installAuthConsole } from './auth-console.js';
import { installClientLog } from './client-log.js';
import { installReportDialog } from './report-dialog.js';
import { installSettings } from './settings-page.js';
import { installTours } from './tour-controller.js';
import { installPaywall } from './paywall.js';
// First: failures while the console starts belong in a feedback report as well.
installClientLog();
const token = element('token', HTMLInputElement),
  repository = element('repository', HTMLInputElement),
  output = element('status', HTMLOutputElement);
const apiBaseUrl =
  document.querySelector<HTMLMetaElement>('meta[name="arkvory-api-base-url"]')?.content.trim() ||
  location.origin;
// The page is shown in its language from the first paint: a fetched dictionary is awaited.
await initializeLanguage();
initializeGuides();
initializeShell();
let client: ArkvoryClient;
try {
  client = new ArkvoryClient(apiBaseUrl, () => token.value);
} catch {
  feedback(output, 'apiAddressError', {}, 'error');
  throw new Error('Invalid Arkvory API base URL');
}
let repositoryEdited = false;
let authenticationGeneration = 0;
// Bound after sign-in handling is installed; only password sessions can expire in place.
let expireSession: (error: unknown) => boolean = () => false;
const run = consoleRunner(output, (error) => expireSession(error));
/** Another repository for every page of files; the person and their other pages stay. */
function chooseRepository(id: string) {
  repository.value = id;
  repository.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Opens a repository in the catalog, from Repositories (or its storage) and from Mirrors. */
function openRepository(id: string, storage = false) {
  if (content.transfer()) return;
  run(async () => {
    const identity = token.value;
    chooseRepository(id);
    await panels.connect(id);
    if (token.value !== identity || repository.value !== id) return;
    state.repository(true);
    if (storage) {
      content.showStorage();
      return;
    }
    showView('catalog');
    await content.list();
  });
}
/** The list beside the tabs: a page of files stays on the screen and shows the other repository. */
function switchRepository(id: string) {
  if (content.transfer() || id === repository.value) return;
  chooseRepository(id);
  state.repository(true);
  const { screen = '' } = document.documentElement.dataset;
  if (isView(screen)) openView(screen, 'keep');
}
const installed = applications.map((application) =>
  application.install({
    client,
    token,
    resource: repository,
    output,
    run,
    download: (repo, id, name) => downloads.enqueue(repo, id, name),
    connected: (connected) => {
      state.repository(connected);
    },
    choose: openRepository,
    change: switchRepository,
  }),
);
const content = contentOf(installed);
/** The list and the open item exist once, so one application fills them. */
function contentOf(candidates: readonly InstalledApplication[]): ContentScreens {
  const [screens, ...others] = candidates.flatMap((application) => application.content ?? []);
  if (!screens || others.length > 0) throw new Error('Exactly one application shows content');
  return screens;
}
const management = new ManagementConsole(apiBaseUrl, token, openRepository);
const panels = content.panels();
const state = installConnectionState(panels, repository);
const updates = installUpdates(client);
const pagesAfterUpdates = installed.flatMap(({ pages }) => pages.afterUpdates?.() ?? []);
const fleet = new FleetPage(client);
const modules = new ModulesPage(client);
const pagesAfterModules = installed.flatMap(({ pages }) => pages.afterModules?.() ?? []);
/** Screens that follow the signed-in role; settles once their navigation entries are known. */
async function connectSigned(administrator: boolean) {
  report.connect(administrator);
  fleet.connect(administrator);
  modules.connect(administrator);
  await Promise.all([
    updates.connect(administrator),
    ...pagesAfterUpdates.map((page) => page.connect(administrator)),
    ...pagesAfterModules.map((page) => page.connect(administrator)),
  ]);
}
const report = installReportDialog(client);
const settings = installSettings(client);
installPaywall();
installTours();
content.parts.beforeDownloads();
const downloads = installDownloads(apiBaseUrl, token);
content.parts.afterDownloads();
const repositoryOptions = element('repository-options', HTMLElement);
const backups = installBackups(apiBaseUrl, token, (error) => expireSession(error));
content.parts.afterBackups();
/** Another person or nobody: nothing of the previous one stays on any page. */
function clearCatalog() {
  forgetPasswords();
  content.clear();
  administration.clear();
  updates.clear();
  for (const page of pagesAfterUpdates) page.clear();
  fleet.clear();
  modules.clear();
  for (const page of pagesAfterModules) page.clear();
  report.clear();
  settings.clear();
  management.clear();
  backups.clear();
  element('change-password', HTMLFormElement).hidden = true;
  if (!element('administration-panel', HTMLElement).hidden) showView('catalog');
}
repository.addEventListener('input', () => {
  repositoryEdited = true;
  content.clear();
});
token.addEventListener('input', () => {
  authenticationGeneration++;
  state.session('none');
  repositoryOptions.replaceChildren();
  clearCatalog();
});
content.parts.beforeAdministration();
const administration = installAdministration(client, run);
const userTokens = installUserTokens(client, run);
const deepLinks = installDeepLinks({
  output,
  repository,
  run,
  connected: () => state.credential() !== 'none',
  isOpen: (repo, id) => content.isOpen(repo, id),
  open: (repo, id) => content.open(repo, id),
  choose: (repo) => {
    if (content.transfer()) throw new UiError('uploadRunning');
    chooseRepository(repo);
    state.repository(true);
  },
  list: () => content.list(),
});
const auth = installAuthConsole({
  client,
  token,
  repository,
  repositoryOptions,
  output,
  apiBaseUrl,
  run,
  list: () => content.list(),
  clearCatalog,
  resetHistory: () => {
    content.forget();
  },
  downloads,
  administration,
  // Signed in: update notifications and the feedback form follow the same role.
  updates: { connect: connectSigned },
  backups,
  management,
  userTokens,
  session: (credential) => {
    state.session(credential);
  },
  account: (account) => {
    content.signedIn(account.name);
    showAccount(account);
  },
  routes: deepLinks,
  getGeneration: () => authenticationGeneration,
  nextGeneration: () => ++authenticationGeneration,
  isRepositoryEdited: () => repositoryEdited,
  setRepositoryEdited: (val) => {
    repositoryEdited = val;
  },
  getStopSignal: () => content.transfer(),
});
expireSession = (error) => {
  if (state.credential() !== 'session') return false;
  auth.expire(error);
  return true;
};
content.parts.afterSignIn();
installCommandPalette(
  (text) => content.find(text),
  () => state.credential() !== 'none',
);
deepLinks.start();
