// The Arkvory Pro window and marks (paywall.ts). "I have a key", "Restore purchase", "Not now",
// "Close" and "No licence" are shared strings of ProAnima Brand (branding/l10n/shared-strings.json).
// The product name is not translated (brand rule l10n-names).
export const paywallEnglish = {
  proName: 'Arkvory Pro',
  proMark: 'PRO',
  proOpen: 'What Pro adds',
  proCardText: 'Deduplication and delta transfers for large repositories, on top of the free core.',
  paywallLead: 'Paid ProAnima Studio modules for the same server and the same data.',
  paywallDedup: 'Deduplication: parts shared by files are stored once.',
  paywallDelta: 'Delta transfers: a compatible client fetches only what it lacks.',
  paywallData: 'Without a licence your data stays readable, and backups and restores keep working.',
  paywallNoSeller:
    'Pro is not sold in the console yet. Write to ProAnima Studio to get a key and the modules.',
  paywallAsk: 'Write to ProAnima Studio',
  paywallKeyText:
    'A key is activated on the server host, not in the console: save it in a file only you can read and run',
  paywallKeyCommand:
    'sudo arkvory license activate --key-file /root/arkvory.key --root /opt/proanima-arkvory',
  paywallRestoreText:
    'The key stays in the account where you received it. Activate it again with the same command; after a restore on another server, activate that server and deactivate the old one.',
  paywallClose: 'Close',
  licenceHaveKey: 'I have a key',
  licenceRestore: 'Restore purchase',
  notNow: 'Not now',
  licenseNoneState: 'No licence',
};
export const paywallRussian: Record<keyof typeof paywallEnglish, string> = {
  proName: 'Arkvory Pro',
  proMark: 'PRO',
  proOpen: 'Что даёт Pro',
  proCardText: 'Дедупликация и дельта-передачи для больших репозиториев поверх бесплатного ядра.',
  paywallLead: 'Платные модули ProAnima Studio для того же сервера и тех же данных.',
  paywallDedup: 'Дедупликация: общие части файлов хранятся один раз.',
  paywallDelta: 'Дельта-передачи: совместимый клиент получает только то, чего у него нет.',
  paywallData:
    'Без лицензии данные остаются доступными для чтения, резервные копии и восстановление работают.',
  paywallNoSeller:
    'В консоли Pro пока не продаётся. Чтобы получить ключ и модули, напишите в ProAnima Studio.',
  paywallAsk: 'Написать в ProAnima Studio',
  paywallKeyText:
    'Ключ активируется на сервере, а не в консоли: сохраните его в файл, который можете читать только вы, и выполните',
  paywallKeyCommand:
    'sudo arkvory license activate --key-file /root/arkvory.key --root /opt/proanima-arkvory',
  paywallRestoreText:
    'Ключ остаётся в кабинете, где вы его получили. Активируйте его снова той же командой; после восстановления на другом сервере активируйте новый сервер и отключите старый.',
  paywallClose: 'Закрыть',
  licenceHaveKey: 'У меня есть ключ',
  licenceRestore: 'Восстановить покупку',
  notNow: 'Не сейчас',
  licenseNoneState: 'Без лицензии',
};
