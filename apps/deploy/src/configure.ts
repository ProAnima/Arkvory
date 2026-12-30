import { join } from 'node:path';
import { configureBackup } from './backup-setup.js';
import { jsonFile } from './files.js';
import { parseInstallation, version } from './model.js';
import type { Installation } from './model.js';
import { checkJournal } from './journal.js';
import { save } from './operations.js';
import { report } from './output.js';
import { Services } from './services.js';
import { configureTls } from './tls-setup.js';
import { configureMirror } from './mirror-setup.js';
import { configureWebhook } from './webhook-setup.js';
import { hubSettings, hubUrl, saveHubSettings, writeRuntimeHub } from './hub-settings.js';
import { statisticsChoice } from './statistics-consent.js';
import { answerStatisticsCommand } from './statistics-setup.js';
import { clusterChange, configureCluster } from './cluster-setup.js';

const clusterOptions = ['cluster', 'cluster-resource'];
const httpsOptions = ['tls-cert', 'tls-key', 'tls-off', 'listen-host'];
const vaultOptions = [
  'backup-vault',
  'init-vault',
  'backup-vault-off',
  'vault-key-file',
  'vault-no-encryption',
];
const updateOptions = [
  'disable-updates',
  'enable-updates',
  'pin',
  'unpin',
  'version',
  'hub-url',
  'hub-off',
  'update-channel',
  'statistics',
];
const mirrorOptions = [
  'mirror',
  'mirror-upstream',
  'mirror-source',
  'mirror-token-file',
  'mirror-stages',
  'mirror-ca-file',
  'mirror-detach',
];
const webhookOptions = [
  'webhook',
  'webhook-repository',
  'webhook-url',
  'webhook-secret-file',
  'webhook-next-secret-file',
  'webhook-actions',
  'webhook-allow-private',
  'webhook-ca-file',
  'webhook-detach',
];

async function configureHttps(root: string, state: Installation, options: Map<string, string>) {
  const certificateFile = options.get('tls-cert');
  const keyFile = options.get('tls-key');
  const host = options.get('listen-host');
  const expires = await configureTls(
    root,
    state,
    {
      ...(certificateFile ? { certificateFile } : {}),
      ...(keyFile ? { keyFile } : {}),
      ...(host ? { host } : {}),
      disable: options.has('tls-off'),
    },
    new Services(root, state),
  );
  report(
    'info',
    expires
      ? `Built-in HTTPS is active; the certificate expires ${expires.toISOString()}`
      : 'Built-in HTTPS is off; the API serves plain HTTP',
  );
}

async function configureVault(root: string, state: Installation, options: Map<string, string>) {
  const vault = options.get('backup-vault');
  const keyFile = options.get('vault-key-file');
  const outcome = await configureBackup(
    root,
    state,
    {
      ...(vault ? { vault } : {}),
      ...(keyFile ? { keyFile } : {}),
      initialize: options.has('init-vault'),
      plain: options.has('vault-no-encryption'),
      disable: options.has('backup-vault-off'),
    },
    new Services(root, state),
  );
  report(
    'info',
    outcome.vaultId
      ? `Backup vault ${outcome.vaultId} (${outcome.encrypted ? 'encrypted' : 'not encrypted'}) is ${outcome.initialized ? 'initialized and ' : ''}in use; the agent reports it available`
      : 'The backup vault is off; the agent runs and reports vault_not_configured',
  );
}

async function configureMirrors(root: string, state: Installation, options: Map<string, string>) {
  const value = (name: string) => options.get(name);
  const repository = value('mirror');
  const upstream = value('mirror-upstream');
  const sourceRepository = value('mirror-source');
  const tokenFile = value('mirror-token-file');
  const detach = value('mirror-detach');
  const caFile = value('mirror-ca-file');
  const stages = value('mirror-stages')
    ?.split(',')
    .map((stage) => stage.trim());
  const outcome = await configureMirror(
    root,
    state,
    {
      ...(repository ? { repository } : {}),
      ...(upstream ? { upstream } : {}),
      ...(sourceRepository ? { sourceRepository } : {}),
      ...(tokenFile ? { tokenFile } : {}),
      ...(stages ? { stages } : {}),
      ...(caFile ? { caFile } : {}),
      ...(detach ? { detach } : {}),
    },
    new Services(root, state),
  );
  report(
    'info',
    outcome.kind === 'attached'
      ? outcome.stages
        ? `${repository ?? ''} imports versions with stage ${outcome.stages.join(', ')} and stays writable here`
        : `${repository ?? ''} is a mirror; the worker synchronizes it and clients can only read it`
      : `${detach ?? ''} is an ordinary repository again; its artifacts stay and accept writes`,
  );
}

async function configureWebhooks(root: string, state: Installation, options: Map<string, string>) {
  const value = (name: string) => options.get(name);
  const id = value('webhook');
  const repository = value('webhook-repository');
  const url = value('webhook-url');
  const secretFile = value('webhook-secret-file');
  const nextSecretFile = value('webhook-next-secret-file');
  const allowPrivate = value('webhook-allow-private');
  const caFile = value('webhook-ca-file');
  const detach = value('webhook-detach');
  const actions = value('webhook-actions')
    ?.split(',')
    .map((action) => action.trim());
  const outcome = await configureWebhook(
    root,
    state,
    {
      ...(id ? { id } : {}),
      ...(repository ? { repository } : {}),
      ...(url ? { url } : {}),
      ...(secretFile ? { secretFile } : {}),
      ...(nextSecretFile ? { nextSecretFile } : {}),
      ...(actions ? { actions } : {}),
      ...(allowPrivate ? { allowPrivate } : {}),
      ...(caFile ? { caFile } : {}),
      ...(detach ? { detach } : {}),
    },
    new Services(root, state),
  );
  report(
    'info',
    outcome === 'attached'
      ? `Webhook ${id ?? ''} delivers the change feed of ${repository ?? ''} to its receiver; it sends only events from now on`
      : `Webhook ${detach ?? ''} is removed; its position is forgotten`,
  );
}

/**
 * The hub of ADR 0060: address or off, update channel. `--statistics` is an administrator's
 * answer to the statistics question (ADR 0092); main asks it in a terminal when nobody has.
 */
async function configureHub(root: string, options: Map<string, string>) {
  const url = options.get('hub-url'),
    channel = options.get('update-channel'),
    statistics = options.get('statistics');
  if (
    url === undefined &&
    channel === undefined &&
    statistics === undefined &&
    !options.has('hub-off')
  )
    return;
  if (url !== undefined && options.has('hub-off')) throw new Error('Use --hub-url or --hub-off');
  if (channel !== undefined && channel !== 'stable' && channel !== 'beta')
    throw new Error('--update-channel is stable or beta');
  const enabled =
    statistics === undefined ? undefined : statisticsChoice(statistics, '--statistics');
  const current =
    enabled === undefined ? await hubSettings(root) : await answerStatisticsCommand(root, enabled);
  const next = {
    ...current,
    url: options.has('hub-off') ? null : url === undefined ? current.url : hubUrl(url),
    channel: channel ?? current.channel,
  };
  await saveHubSettings(root, next);
  if (next.url !== current.url) await writeRuntimeHub(root, next.url);
  const answer =
    next.statistics.asked === null ? 'not answered, off' : next.statistics.enabled ? 'on' : 'off';
  report(
    'info',
    `Updates from ${next.url ?? 'GitHub only'} (${next.channel}); anonymous statistics ${answer}${next.url !== current.url ? '; console feedback follows after the next service restart' : ''}`,
  );
}

async function configureUpdates(root: string, state: Installation, options: Map<string, string>) {
  await configureHub(root, options);
  if (options.has('disable-updates')) state.automatic = false;
  if (options.has('enable-updates')) state.automatic = true;
  if (options.has('pin')) state.pin = version(options.get('version') ?? state.current.version);
  if (options.has('unpin')) state.pin = null;
  await save(root, state);
  if (state.automatic) await new Services(root, state).schedule(state.current);
}

/**
 * `arkvory configure` runs under the installation lock taken by main. One kind of change per
 * call: HTTPS and the backup vault restart services and roll back on their own, update policy
 * only rewrites installation.json.
 */
export async function configure(root: string, options: Map<string, string>): Promise<void> {
  const state = parseInstallation(await jsonFile(join(root, 'installation.json')));
  const used = (names: readonly string[]) => names.some((name) => options.has(name));
  const groups = [
    clusterOptions,
    httpsOptions,
    vaultOptions,
    mirrorOptions,
    webhookOptions,
    updateOptions,
  ];
  if (!groups.some(used))
    throw new Error(
      'Nothing to configure: name a change, for example --mirror or --tls-cert (arkvory help)',
    );
  if (groups.filter(used).length > 1)
    throw new Error(
      'Change the cluster, HTTPS, the backup vault, mirrors, webhooks and update policy in separate configure calls',
    );
  const restarting = [
    [
      clusterOptions,
      (root: string, state: Installation, options: Map<string, string>) =>
        configureCluster(root, state, clusterChange(options), new Services(root, state)),
    ],
    [httpsOptions, configureHttps],
    [vaultOptions, configureVault],
    [mirrorOptions, configureMirrors],
    [webhookOptions, configureWebhooks],
  ] as const;
  const change = restarting.find(([names]) => used(names));
  if (change) {
    // Restarting services must not race an interrupted release switch.
    await checkJournal(root);
    await change[1](root, state, options);
  } else await configureUpdates(root, state, options);
}
