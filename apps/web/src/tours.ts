import type { TourStep } from './tour.js';
import type { View } from './routes.js';

/**
 * Guided tours (ProAnima Brand: set-first-run, the Onboarding component): `console` is the first
 * run, one step for each main part of the window; every key screen has its own tour of at least
 * six stops. A tour opens on the first visit, when most lists are still empty: a stop names the
 * place where its part will appear as the fallback. A stop whose part is not shown to this person
 * is left out when the tour runs, so administrators' parts may stand in any tour.
 */
export const TOURS = {
  console: [
    {
      target: '[data-section="files"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleLibrary',
      body: 'tourConsoleLibraryText',
    },
    {
      target: '[data-section="transfers"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleTransfers',
      body: 'tourConsoleTransfersText',
    },
    {
      target: '[data-section="access"]',
      title: 'tourConsoleResources',
      body: 'tourConsoleResourcesText',
    },
    {
      target: '#repository-switch',
      title: 'tourConsoleConnection',
      body: 'tourConsoleConnectionText',
    },
    { target: '#palette-open', title: 'paletteOpen', body: 'tourConsoleSearchText' },
    {
      target: '[data-section="settings"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleSettings',
      body: 'tourConsoleSettingsText',
    },
    // The last stop holds the button that brings a tour back.
    { target: '#account-open', title: 'account', body: 'tourConsoleAccountText' },
  ],
  catalog: [
    { target: '#query', title: 'tourCatalogSearch', body: 'tourCatalogSearchText' },
    { target: '#filters-toggle', title: 'tourCatalogLabel', body: 'tourCatalogLabelText' },
    {
      target: '#artifacts tr',
      fallback: '#catalog-empty',
      title: 'tourCatalogList',
      body: 'tourCatalogListText',
    },
    {
      target: '#artifacts tr td:last-child',
      title: 'tourCatalogActions',
      body: 'tourCatalogActionsText',
    },
    { target: '#catalog-count', title: 'tourCatalogCount', body: 'tourCatalogCountText' },
    { target: '#heading-upload', title: 'tourCatalogUpload', body: 'tourCatalogUploadText' },
  ],
  packages: [
    { target: '#package-name', title: 'tourPackagesName', body: 'tourPackagesNameText' },
    {
      target: '#package-filters-toggle',
      title: 'tourPackagesGroup',
      body: 'tourPackagesGroupText',
    },
    {
      // The button is there once a filter is set.
      target: '#package-clear',
      fallback: '#package-filters-toggle',
      title: 'tourPackagesClear',
      body: 'tourPackagesClearText',
    },
    {
      target: '#package-rows tr',
      fallback: '#packages-empty',
      title: 'tourPackagesList',
      body: 'tourPackagesListText',
    },
    {
      target: '#package-rows td:last-child',
      fallback: '#packages-empty',
      title: 'tourCatalogActions',
      body: 'tourCatalogActionsText',
    },
    {
      target: '#package-pager',
      fallback: '#packages-empty',
      title: 'tourPackagesPages',
      body: 'tourPackagesPagesText',
    },
  ],
  metadata: [
    { target: '#artifact-summary', title: 'tourDetailsSummary', body: 'tourDetailsSummaryText' },
    { target: '#labels', title: 'tourDetailsLabels', body: 'tourDetailsLabelsText' },
    { target: '#metadata-fields', title: 'tourDetailsFields', body: 'tourDetailsFieldsText' },
    { target: '#annotation-save', title: 'tourDetailsSave', body: 'tourDetailsSaveText' },
    { target: '#download', title: 'tourDetailsDownload', body: 'tourDetailsDownloadText' },
    { target: '#promotion-panel', title: 'tourDetailsStages', body: 'tourDetailsStagesText' },
    { target: '#artifact-more', title: 'tourDetailsHistory', body: 'tourDetailsHistoryText' },
  ],
  upload: [
    { target: '#upload .file-picker', title: 'tourUploadFile', body: 'tourUploadFileText' },
    {
      target: '#repository-switch',
      title: 'tourUploadRepository',
      body: 'tourUploadRepositoryText',
    },
    { target: '#upload .resume-settings', title: 'tourUploadResume', body: 'tourUploadResumeText' },
    {
      target: '#cancel',
      fallback: '#upload .file-picker',
      title: 'tourUploadPause',
      body: 'tourUploadPauseText',
    },
    {
      target: '#new-upload',
      fallback: '#upload .file-picker',
      title: 'tourUploadNew',
      body: 'tourUploadNewText',
    },
    {
      target: '.transfer-card',
      fallback: '#upload .file-picker',
      title: 'tourUploadState',
      body: 'tourUploadStateText',
    },
  ],
  downloads: [
    {
      target: '#download-summary',
      fallback: '#download-empty',
      title: 'tourDownloadsQueue',
      body: 'tourDownloadsQueueText',
    },
    { target: '.queue-settings', title: 'tourDownloadsLimits', body: 'tourDownloadsLimitsText' },
    {
      target: '#downloads-restore',
      fallback: '#download-table',
      title: 'tourDownloadsRestore',
      body: 'tourDownloadsRestoreText',
    },
    {
      target: '#downloads-pause',
      fallback: '#download-empty',
      title: 'tourDownloadsPause',
      body: 'tourDownloadsPauseText',
    },
    {
      target: '#download-table',
      fallback: '#download-empty',
      title: 'tourDownloadsList',
      body: 'tourDownloadsListText',
    },
    {
      target: '#downloads-clear-finished',
      fallback: '#download-empty',
      title: 'tourDownloadsClear',
      body: 'tourDownloadsClearText',
    },
    {
      target: '[data-section="files"]',
      fallback: '#navigation-toggle',
      title: 'tourDownloadsStart',
      body: 'tourDownloadsStartText',
    },
  ],
  administration: [
    { target: '#user-dialog-open', title: 'tourAdminCreate', body: 'tourAdminCreateText' },
    {
      target: '#user-rows',
      fallback: '#user-rows-empty',
      title: 'tourAdminUsers',
      body: 'tourAdminUsersText',
    },
    {
      target: '#user-rows button',
      fallback: '#user-rows-empty',
      title: 'tourAdminPerson',
      body: 'tourAdminPersonText',
    },
    { target: '#new-group-dialog-open', title: 'tourAdminGroup', body: 'tourAdminGroupText' },
    {
      target: '#group-rows',
      fallback: '#group-rows-empty',
      title: 'tourAdminGroups',
      body: 'tourAdminGroupsText',
    },
    {
      target: '#group-rows button',
      fallback: '#group-rows-empty',
      title: 'tourAdminGroupOpen',
      body: 'tourAdminGroupOpenText',
    },
  ],
  fleet: [
    {
      target: '#fleet-overview',
      fallback: '#fleet-empty',
      title: 'tourFleetOverview',
      body: 'tourFleetOverviewText',
    },
    {
      target: '#fleet-alerts',
      fallback: '#fleet-empty',
      title: 'tourFleetAlerts',
      body: 'tourFleetAlertsText',
    },
    {
      target: '#fleet-map',
      fallback: '#fleet-empty',
      title: 'tourFleetMap',
      body: 'tourFleetMapText',
    },
    {
      target: '#fleet-table',
      fallback: '#fleet-empty',
      title: 'tourFleetSites',
      body: 'tourFleetSitesText',
    },
    {
      target: '#fleet-read-all',
      fallback: '#fleet-empty',
      title: 'tourFleetRead',
      body: 'tourFleetReadText',
    },
    { target: '[data-nav="mirrors"]', title: 'tourFleetMirrors', body: 'tourFleetMirrorsText' },
  ],
  backups: [
    { target: '#backup-state', title: 'tourBackupState', body: 'tourBackupStateText' },
    { target: '#backup-run', title: 'tourBackupRun', body: 'tourBackupRunText' },
    { target: '#backup-agent', title: 'tourBackupAgent', body: 'tourBackupAgentText' },
    { target: '#backup-vault', title: 'tourBackupVault', body: 'tourBackupVaultText' },
    {
      target: '#backup-points',
      fallback: '#backup-points-empty',
      title: 'tourBackupPoints',
      body: 'tourBackupPointsText',
    },
    { target: '#backup-jobs-card', title: 'tourBackupJobs', body: 'tourBackupJobsText' },
    { target: '#backup-plan-card', title: 'tourBackupPlan', body: 'tourBackupPlanText' },
  ],
  modules: [
    { target: '#modules-rows', title: 'tourModulesList', body: 'tourModulesListText' },
    { target: '#modules-api', title: 'tourModulesApi', body: 'tourModulesApiText' },
    {
      target: '#licence-table',
      fallback: '#licence-none',
      title: 'tourModulesLicence',
      body: 'tourModulesLicenceText',
    },
    { target: '#pro-card', title: 'tourModulesPro', body: 'tourModulesProText' },
    { target: '#modules-host', title: 'tourModulesHost', body: 'tourModulesHostText' },
    {
      target: '#modules-guides',
      fallback: '#modules-host',
      title: 'tourModulesGuides',
      body: 'tourModulesGuidesText',
    },
  ],
  settings: [
    {
      target: '#settings-language',
      title: 'tourSettingsLanguage',
      body: 'tourSettingsLanguageText',
    },
    { target: '#settings-theme', title: 'tourSettingsTheme', body: 'tourSettingsThemeText' },
    { target: '#settings-tours', title: 'tourSettingsTours', body: 'tourSettingsToursText' },
    { target: '#settings-account', title: 'tourSettingsAccount', body: 'tourSettingsAccountText' },
    { target: '#settings-privacy', title: 'tourSettingsPrivacy', body: 'tourSettingsPrivacyText' },
    { target: '#settings-about', title: 'tourSettingsAbout', body: 'tourSettingsAboutText' },
  ],
} as const satisfies Readonly<Record<string, readonly TourStep[]>>;

export type TourId = keyof typeof TOURS;

function isTourId(value: string): value is TourId {
  return Object.hasOwn(TOURS, value);
}

/** The tour of a screen; screens without one (guides, small pages) show no tour button. */
export function tourOf(view: View): TourId | undefined {
  return isTourId(view) ? view : undefined;
}
