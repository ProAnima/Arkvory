// The Settings page and About (brand rules set-order, about-content). Section names, theme
// values, the reset button and the About links are shared strings of ProAnima Brand
// (branding/l10n/shared-strings.json): copy them from there, do not reword them here.
export const settingsEnglish = {
  settings: 'Settings',
  settingsGeneral: 'General',
  settingsAppearance: 'Appearance',
  themeMode: 'Theme',
  settingsAccount: 'Account and licence',
  settingsAdvanced: 'Advanced',
  settingsAbout: 'About',
  settingsManageLicence: 'Manage modules and licence',
  settingsManageUpdates: 'Manage updates',
  settingsManagePrivacy: 'Manage statistics',
  settingsBrowser:
    'This browser keeps only the language and the theme of the console, nothing about your account or repositories.',
  settingsReset: 'Reset settings',
  settingsResetHint:
    'The language and the theme of this browser go back to their defaults. Repositories, files and accounts stay as they are.',
  updateChannelBeta: 'Beta',
  // The product's name and the endorsement are not translated (brand rule l10n-names).
  aboutName: 'Arkvory',
  aboutBy: 'by ProAnima',
  aboutVersion: 'Version {version}',
  aboutSite: 'Product website',
  aboutWhatsNew: 'What is new',
  aboutLicences: 'Third-party licences',
  aboutLegal: 'Legal information',
  aboutPrivacy: 'Privacy',
  aboutCopy: 'Copy details',
  aboutCopied: 'Details copied.',
  aboutCopyFailed: 'Could not copy. Select the details below and copy them.',
};
export const settingsRussian: Record<keyof typeof settingsEnglish, string> = {
  settings: 'Настройки',
  settingsGeneral: 'Общие',
  settingsAppearance: 'Внешний вид',
  themeMode: 'Тема',
  settingsAccount: 'Аккаунт и лицензия',
  settingsAdvanced: 'Дополнительно',
  settingsAbout: 'О программе',
  settingsManageLicence: 'Управлять модулями и лицензией',
  settingsManageUpdates: 'Управлять обновлениями',
  settingsManagePrivacy: 'Управлять статистикой',
  settingsBrowser:
    'Браузер хранит только язык и тему консоли и ничего не хранит об учётной записи или репозиториях.',
  settingsReset: 'Сбросить настройки',
  settingsResetHint:
    'Язык и тема в этом браузере вернутся к значениям по умолчанию. Репозитории, файлы и учётные записи останутся как есть.',
  updateChannelBeta: 'Бета',
  aboutName: 'Arkvory',
  aboutBy: 'by ProAnima',
  aboutVersion: 'Версия {version}',
  aboutSite: 'Сайт продукта',
  aboutWhatsNew: 'Что нового',
  aboutLicences: 'Лицензии третьих сторон',
  aboutLegal: 'Правовая информация',
  aboutPrivacy: 'Конфиденциальность',
  aboutCopy: 'Скопировать сведения',
  aboutCopied: 'Сведения скопированы.',
  aboutCopyFailed: 'Не удалось скопировать. Выделите сведения ниже и скопируйте их.',
};
