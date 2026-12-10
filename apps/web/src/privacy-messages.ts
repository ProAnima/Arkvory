// `privacy`, `privacyStatistics`, `privacyStatisticsHint` and `consent*` are the shared strings of
// ProAnima Brand (`settings.section.privacy`, `settings.statistics.*`, `consent.*` in
// dist/l10n/proanima-common.<lang>.json): copy them from there, do not reword them here.
// `privacyUpdates` is Arkvory's own: its update checks send no install id without statistics.
export const privacyEnglish = {
  privacy: 'Privacy',
  privacyStatistics: 'Send usage statistics',
  privacyStatisticsHint:
    'Version, system, launches and session length. No files, names or addresses.',
  privacyUpdates:
    'Update checks work separately and send the version, the system and the update channel. Without statistics a version arrives only when it is rolled out to everyone.',
  consentTitle: 'Help improve {product}?',
  consentBody:
    '{product} can send anonymous statistics to the studio: version, system, launches and session length. Files, names and addresses are never sent. You can change this in settings.',
  consentYes: 'Send statistics',
  consentNo: 'Do not send',
};
export const privacyRussian: Record<keyof typeof privacyEnglish, string> = {
  privacy: 'Конфиденциальность',
  privacyStatistics: 'Отправлять статистику использования',
  privacyStatisticsHint:
    'Версия, система, запуски и длительность сеансов. Без файлов, имён и адресов.',
  privacyUpdates:
    'Проверка обновлений работает отдельно и передаёт версию, систему и канал обновлений. Без статистики версия приходит, только когда её раскатывают на всех.',
  consentTitle: 'Помочь улучшить приложение {product}?',
  consentBody:
    '{product} может отправлять в студию обезличенную статистику: версию, систему, запуски и длительность сеансов. Файлы, имена и адреса не отправляются. Решение можно изменить в настройках.',
  consentYes: 'Отправлять статистику',
  consentNo: 'Не отправлять',
};
