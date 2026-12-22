import type { TourStep } from './tour.js';
import type { View } from './routes.js';

/**
 * Guided tours (ProAnima Brand: set-first-run, the Onboarding component): `console` is the first
 * run, one step for each main part of the window; every key screen has its own tour of at least
 * six stops. A stop whose part is not shown to this person is left out when the tour runs, so
 * administrators' parts may stand in any tour.
 */
export const TOURS = {
  console: [
    {
      target: '[data-nav="catalog"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleLibrary',
      body: 'tourConsoleLibraryText',
    },
    {
      target: '[data-nav="upload"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleTransfers',
      body: 'tourConsoleTransfersText',
    },
    {
      target: '[data-nav="administration"]',
      title: 'tourConsoleResources',
      body: 'tourConsoleResourcesText',
    },
    {
      target: '#connection-card',
      title: 'tourConsoleConnection',
      body: 'tourConsoleConnectionText',
    },
    { target: '#report-open', title: 'tourConsoleFeedback', body: 'tourConsoleFeedbackText' },
    { target: '#language', title: 'tourConsoleLanguage', body: 'tourConsoleLanguageText' },
    {
      target: '[data-nav="settings"]',
      fallback: '#navigation-toggle',
      title: 'tourConsoleSettings',
      body: 'tourConsoleSettingsText',
    },
    { target: '#tour-start', title: 'tourConsoleAgain', body: 'tourConsoleAgainText' },
  ],
  catalog: [
    { target: '#query', title: 'tourCatalogSearch', body: 'tourCatalogSearchText' },
    { target: '#filter-label', title: 'tourCatalogLabel', body: 'tourCatalogLabelText' },
    { target: '.catalog-filter', title: 'tourCatalogExact', body: 'tourCatalogExactText' },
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
    { target: '#package-group', title: 'tourPackagesGroup', body: 'tourPackagesGroupText' },
    { target: '#package-name', title: 'tourPackagesName', body: 'tourPackagesNameText' },
    { target: '#package-sort', title: 'tourPackagesSort', body: 'tourPackagesSortText' },
    { target: '#package-group-by', title: 'tourPackagesGroupBy', body: 'tourPackagesGroupByText' },
    {
      target: '#package-rows tr',
      fallback: '#package-status',
      title: 'tourPackagesList',
      body: 'tourPackagesListText',
    },
    { target: '#package-page-top', title: 'tourPackagesPages', body: 'tourPackagesPagesText' },
    { target: '#package-clear', title: 'tourPackagesClear', body: 'tourPackagesClearText' },
  ],
  metadata: [
    { target: '#artifact-summary', title: 'tourDetailsSummary', body: 'tourDetailsSummaryText' },
    { target: '#labels', title: 'tourDetailsLabels', body: 'tourDetailsLabelsText' },
    { target: '#metadata-fields', title: 'tourDetailsFields', body: 'tourDetailsFieldsText' },
    { target: '#annotation-save', title: 'tourDetailsSave', body: 'tourDetailsSaveText' },
    { target: '#download', title: 'tourDetailsDownload', body: 'tourDetailsDownloadText' },
    { target: '#promotion-panel', title: 'tourDetailsStages', body: 'tourDetailsStagesText' },
    { target: '#asset', title: 'tourDetailsHistory', body: 'tourDetailsHistoryText' },
  ],
  upload: [
    { target: '#upload .file-picker', title: 'tourUploadFile', body: 'tourUploadFileText' },
    { target: '#connection-card', title: 'tourUploadRepository', body: 'tourUploadRepositoryText' },
    { target: '#upload .resume-settings', title: 'tourUploadResume', body: 'tourUploadResumeText' },
    { target: '#upload-submit', title: 'tourUploadStart', body: 'tourUploadStartText' },
    { target: '#cancel', title: 'tourUploadPause', body: 'tourUploadPauseText' },
    { target: '#new-upload', title: 'tourUploadNew', body: 'tourUploadNewText' },
    { target: '.transfer-card', title: 'tourUploadState', body: 'tourUploadStateText' },
  ],
  downloads: [
    { target: '#download-summary', title: 'tourDownloadsQueue', body: 'tourDownloadsQueueText' },
    { target: '#download-policy', title: 'tourDownloadsLimits', body: 'tourDownloadsLimitsText' },
    {
      target: '#downloads-restore',
      title: 'tourDownloadsRestore',
      body: 'tourDownloadsRestoreText',
    },
    { target: '#downloads-pause', title: 'tourDownloadsPause', body: 'tourDownloadsPauseText' },
    {
      target: '#download-table',
      fallback: '#download-empty',
      title: 'tourDownloadsList',
      body: 'tourDownloadsListText',
    },
    {
      target: '#downloads-clear-finished',
      title: 'tourDownloadsClear',
      body: 'tourDownloadsClearText',
    },
    {
      target: '[data-nav="catalog"]',
      fallback: '#navigation-toggle',
      title: 'tourDownloadsStart',
      body: 'tourDownloadsStartText',
    },
  ],
  administration: [
    { target: '#create-user', title: 'tourAdminCreate', body: 'tourAdminCreateText' },
    { target: '#user-rows', title: 'tourAdminUsers', body: 'tourAdminUsersText' },
    { target: '#reset-password', title: 'tourAdminReset', body: 'tourAdminResetText' },
    { target: '#create-group', title: 'tourAdminGroup', body: 'tourAdminGroupText' },
    { target: '#group-member', title: 'tourAdminMembers', body: 'tourAdminMembersText' },
    { target: '#group-grant', title: 'tourAdminGrants', body: 'tourAdminGrantsText' },
    { target: '#group-rows', title: 'tourAdminGroups', body: 'tourAdminGroupsText' },
  ],
  fleet: [
    { target: '#fleet-overview', title: 'tourFleetOverview', body: 'tourFleetOverviewText' },
    { target: '#fleet-alerts', title: 'tourFleetAlerts', body: 'tourFleetAlertsText' },
    { target: '#fleet-map', title: 'tourFleetMap', body: 'tourFleetMapText' },
    {
      target: '#fleet-table',
      fallback: '#fleet-empty',
      title: 'tourFleetSites',
      body: 'tourFleetSitesText',
    },
    { target: '#fleet-read-all', title: 'tourFleetRead', body: 'tourFleetReadText' },
    {
      target: '[data-nav="mirrors"]',
      fallback: '#navigation-toggle',
      title: 'tourFleetMirrors',
      body: 'tourFleetMirrorsText',
    },
  ],
  backups: [
    { target: '#backup-state', title: 'tourBackupState', body: 'tourBackupStateText' },
    { target: '#backup-run', title: 'tourBackupRun', body: 'tourBackupRunText' },
    { target: '#backup-agent', title: 'tourBackupAgent', body: 'tourBackupAgentText' },
    { target: '#backup-vault', title: 'tourBackupVault', body: 'tourBackupVaultText' },
    { target: '#backup-points', title: 'tourBackupPoints', body: 'tourBackupPointsText' },
    { target: '#backup-jobs', title: 'tourBackupJobs', body: 'tourBackupJobsText' },
    { target: '#backup-plan', title: 'tourBackupPlan', body: 'tourBackupPlanText' },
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
    { target: '#modules-guides', title: 'tourModulesGuides', body: 'tourModulesGuidesText' },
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
