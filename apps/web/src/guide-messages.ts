export const guideEnglish = {
  onboarding: 'Welcome to Arkvory',
  help: 'API & CLI',
  welcomeAccess: '01 · Sign in',
  welcomeAccessBody:
    'Setup opens this page with a one-time code: choose the owner name and password below. On a server without a window, run arkvory owner-code as an administrator and enter the code it shows.',
  welcomeSignIn: 'Open sign in',
  welcomeOwner: 'Create the first owner',
  welcomeSetupCode: 'Setup code',
  welcomeName: 'Owner name · 3–64 Latin letters, digits, dot, dash or underscore',
  welcomePassword: 'Password · at least 12 characters',
  welcomeCreate: 'Create owner',
  welcomeCreated: 'Owner created, and you are signed in. Keep the recovery key offline.',
  welcomePublish: '02 · Publish a file',
  welcomePublishBody:
    'Start with a small file in releases. Add labels and metadata; UPack builds can also carry manifests and attachments.',
  welcomePublishAction: 'Open uploads',
  welcomeConnect: '03 · Connect your tools',
  welcomeConnectBody:
    'Give each integration its own service account and only the repository actions it needs. The API catalog shows the operations available to you.',
  welcomeOperate: '04 · Prepare production',
  welcomeOperateBody:
    'Before remote access: configure HTTPS, backups and disk alerts. Updates are opt-in. Local storage is a single-server profile.',
  helpLoad: 'Load permitted API operations',
  helpSearch: 'Search method, path or operation',
  helpHint: 'Sign in to see API operations available to your account.',
  helpEmpty: 'No matching operations.',
  helpLoaded: 'Loaded {count} operations.',
  helpRetry: 'Retry policy:',
  helpActions: 'Required actions:',
  helpCli: 'Server lifecycle CLI',
  helpRemoteCli: 'Remote client · arkvoryctl',
  helpRemoteCliBody:
    'Install the separate Arkvory CLI package on your computer. It includes Node.js and needs no server services. Store your key in a private file. Repeat the same transfer command after interruption; use --json for CI/CD.',
  helpCliBody:
    'Run from an elevated terminal on the server. These commands manage deployment; integrations use the HTTP API and SDK. Replace ROOT with the installation directory.',
  helpDocs: 'Documentation',
  helpDocsBody:
    'Installation, everyday work, clients and protocols, operation, backups and the full HTTP API reference, in the language of the console.',
  helpDocsOpen: 'Open the documentation',
  helpRecipes: 'Integration checklist',
  helpRecipesBody:
    'Read capabilities → discover repositories → create upload with an idempotency key → resume parts → complete → poll readiness → download using Range and ETag. Never blindly retry a non-idempotent write.',
};
export const guideRussian: Record<keyof typeof guideEnglish, string> = {
  onboarding: 'Добро пожаловать в Arkvory',
  help: 'API и CLI',
  welcomeAccess: '01 · Войдите',
  welcomeAccessBody:
    'Установщик открывает эту страницу с одноразовым кодом: задайте ниже имя и пароль владельца. На сервере без окна выполните arkvory owner-code от имени администратора и введите код, который он покажет.',
  welcomeSignIn: 'Открыть вход',
  welcomeOwner: 'Создать первого владельца',
  welcomeSetupCode: 'Код установки',
  welcomeName: 'Имя · 3–64 латинских символа, цифры, точка, дефис или подчёркивание',
  welcomePassword: 'Пароль · не менее 12 символов',
  welcomeCreate: 'Создать владельца',
  welcomeCreated: 'Владелец создан, вы вошли. Храните ключ восстановления вне сети.',
  welcomePublish: '02 · Опубликуйте файл',
  welcomePublishBody:
    'Начните с небольшого файла в releases. Добавьте метки и метаданные; сборки UPack также поддерживают манифесты и вложения.',
  welcomePublishAction: 'Открыть загрузки',
  welcomeConnect: '03 · Подключите инструменты',
  welcomeConnectBody:
    'Выдайте каждой интеграции отдельную сервисную учётную запись и только нужные права. Каталог API показывает доступные операции.',
  welcomeOperate: '04 · Подготовьте эксплуатацию',
  welcomeOperateBody:
    'Перед удалённым доступом настройте HTTPS, резервные копии и предупреждения о месте. Автообновления включаются отдельно. Локальное хранилище рассчитано на один сервер.',
  helpLoad: 'Загрузить доступные операции API',
  helpSearch: 'Поиск по методу, пути или операции',
  helpHint: 'Войдите, чтобы увидеть доступные вашей учётной записи операции API.',
  helpEmpty: 'Подходящих операций нет.',
  helpLoaded: 'Загружено операций: {count}.',
  helpRetry: 'Политика повторов:',
  helpActions: 'Необходимые права:',
  helpCli: 'CLI обслуживания сервера',
  helpRemoteCli: 'Удалённый клиент · arkvoryctl',
  helpRemoteCliBody:
    'Установите отдельный пакет Arkvory CLI на свой компьютер. Node.js включён, службы сервера не нужны. Храните ключ в приватном файле. После обрыва повторите ту же команду передачи; для CI/CD используйте --json.',
  helpCliBody:
    'Запускайте в терминале администратора на сервере. Эти команды управляют развёртыванием; интеграции используют HTTP API и SDK. Вместо ROOT укажите папку установки.',
  helpDocs: 'Документация',
  helpDocsBody:
    'Установка, повседневная работа, клиенты и протоколы, эксплуатация, резервные копии и полный справочник HTTP API — на языке консоли.',
  helpDocsOpen: 'Открыть документацию',
  helpRecipes: 'Порядок интеграции',
  helpRecipesBody:
    'Прочитать capabilities → получить репозитории → создать upload с ключом идемпотентности → передать части с resume → завершить → дождаться готовности → скачать с Range и ETag. Не повторяйте неидемпотентную запись вслепую.',
};
