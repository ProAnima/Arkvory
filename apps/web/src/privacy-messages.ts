// `privacy`, `privacyStatistics`, `privacyStatisticsHint`, `installNumber*` and `consent*` are the
// shared strings of ProAnima Brand (`settings.section.privacy`, `settings.statistics.*`,
// `settings.install_id.*`, `consent.*` in dist/l10n/proanima-common.<lang>.json): copy them from
// there, do not reword them here.
// `privacyUpdates` is Arkvory's own: its update checks send no install id without statistics.
export const privacyEnglish = {
  privacy: 'Privacy',
  privacyStatistics: 'Send usage statistics',
  privacyStatisticsHint:
    'Version, system, launches and session length, with a random install number. No files, names or addresses.',
  installNumber: 'Install number',
  installNumberHint:
    "The studio uses it to find this install's data if you ask for it to be deleted.",
  installNumberCopy: 'Copy',
  installNumberCopied: 'Number copied',
  installNumberOld: 'Previous install number',
  installNumberOldHint:
    'To have the data already sent deleted, email this number to {email}. It will not be shown here again.',
  installNumberClose: 'Close',
  privacyUpdates:
    'Update checks work separately and send the version, the system and the update channel. Without statistics a version arrives only when it is rolled out to everyone.',
  consentTitle: 'Help improve {product}?',
  consentBody:
    '{product} can send anonymous statistics to the studio: version, system, architecture, update channel, launches and session length, with a random install number. Files, names and addresses are never sent. You can change this in settings.',
  consentYes: 'Send statistics',
  consentNo: 'Do not send',
};
export const privacyRussian: Record<keyof typeof privacyEnglish, string> = {
  privacy: 'Конфиденциальность',
  privacyStatistics: 'Отправлять статистику использования',
  privacyStatisticsHint:
    'Версия, система, запуски и длительность сеансов со случайным номером установки. Без файлов, имён и адресов.',
  installNumber: 'Номер установки',
  installNumberHint: 'По нему студия найдёт данные этой установки, если вы попросите их удалить.',
  installNumberCopy: 'Скопировать',
  installNumberCopied: 'Номер скопирован',
  installNumberOld: 'Прежний номер установки',
  installNumberOldHint:
    'Чтобы студия удалила уже отправленное, пришлите этот номер на {email}. Позже он здесь не появится.',
  installNumberClose: 'Закрыть',
  privacyUpdates:
    'Проверка обновлений работает отдельно и передаёт версию, систему и канал обновлений. Без статистики версия приходит, только когда её раскатывают на всех.',
  consentTitle: 'Помочь улучшить приложение {product}?',
  consentBody:
    '{product} может отправлять в студию обезличенную статистику: версию, систему, архитектуру, канал обновлений, запуски и длительность сеансов со случайным номером установки. Файлы, имена и адреса не отправляются. Решение можно изменить в настройках.',
  consentYes: 'Отправлять статистику',
  consentNo: 'Не отправлять',
};
