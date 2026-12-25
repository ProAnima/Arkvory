import { createHash, randomBytes } from 'node:crypto';
import { docker, removeContainer, waitFor } from '../../scripts/ci/docker.mjs';
import { dnfInstall } from './fedora-packages.mjs';

/** The account the tests sign in with; like a cloud image, it has sudo without a password. */
export const account = 'deployer';
/** Size of the file the web server of a host serves at /blob. */
export const blobBytes = 24 * 1024 ** 2;

const label = 'org.proanima.arkvory.openssh=1';
// A killed gate cannot clean up: the main process of a host ends by itself, and --rm removes it.
const lifetimeSeconds = 900;

// Host keys that a package creates while the image is built are removed: every host makes its own.
const common = `RUN useradd --create-home --shell /bin/bash ${account} \\
 && echo '${account} ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/${account} \\
 && chmod 0440 /etc/sudoers.d/${account} \\
 && rm -f /etc/ssh/ssh_host_*
`;
/**
 * One distribution per package format of Remote Setup, with an older and a current OpenSSH: 9.6
 * and 10.2. The packages come from the live repositories, so Fedora moves to the next release
 * before its end of life, together with native-rpm.mjs. `postQuantum`: the server supports mlkem768x25519-sha256 (OpenSSH 9.9).
 */
export const distributions = [
  {
    name: 'ubuntu-24.04',
    packaging: 'deb',
    postQuantum: false,
    dockerfile: `FROM ubuntu:24.04@sha256:73b999393d07f2bf65a40373778a44dc9a6d54ad7718d29247d8ff9413c4d6a8
RUN apt-get update \\
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openssh-server python3 sudo \\
 && rm -rf /var/lib/apt/lists/*
${common}`,
  },
  {
    name: 'fedora-44',
    packaging: 'rpm',
    postQuantum: true,
    dockerfile: `FROM fedora:44@sha256:15da97ed9aa94dd3d92c3925eb89520f6c80e07ea7ee24cba848d1f8b6912b3e
${dnfInstall(
  ['openssh-server', 'python3', 'sudo'],
  ['--repo=fedora', '--repo=updates', '--setopt=install_weak_deps=False'],
)}
${common}`,
  },
];

/**
 * One sshd per listener. `defaults` keeps the configuration of the distribution; the others
 * change one setting, so a connection there proves that the client works with exactly that one.
 */
const listeners = {
  defaults: { port: 22, options: ['LogLevel=DEBUG1'] },
  chacha: { port: 2201, options: ['LogLevel=DEBUG1', 'Ciphers=chacha20-poly1305@openssh.com'] },
  rekey: { port: 2202, options: ['LogLevel=DEBUG1', 'RekeyLimit=1M'] },
  mlkem: {
    port: 2203,
    options: ['LogLevel=DEBUG1', 'KexAlgorithms=mlkem768x25519-sha256'],
    postQuantum: true,
  },
};

// The queue of http.server is 5 connections; a burst through the tunnel would wait for retries.
const webServer = `
import functools, http.server
class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *args): pass
class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True
server = Server(('127.0.0.1', 8080), functools.partial(Handler, directory='/srv/www'))
open('/run/arkvory-ready', 'w').close()
server.serve_forever()
`;

const logFile = (listener) => `/var/log/sshd-${listener}.log`;

function startScript(active) {
  const servers = Object.entries(active).map(([name, { port, options }]) =>
    ['/usr/sbin/sshd', '-p', port, '-E', logFile(name), ...options.map((o) => `-o ${o}`)].join(' '),
  );
  // /run/systemd/system is what Remote Setup looks for; systemd itself is not needed for SSH.
  return `set -eu
mkdir -p /run/sshd /run/systemd/system /srv/www
ssh-keygen -A >/dev/null
echo ok > /srv/www/small
head -c ${blobBytes} /dev/urandom > /srv/www/blob
${servers.join('\n')}
exec timeout ${lifetimeSeconds} python3 -c "$1"`;
}

/** Client keys of the tests: `sealed` ones are encrypted with the passphrase. */
const keys = {
  ed25519: { arguments: '-t ed25519' },
  rsa: { arguments: '-t rsa -b 3072' },
  'ed25519-sealed': { arguments: '-t ed25519', sealed: true },
  'rsa-sealed': { arguments: '-t rsa -b 3072', sealed: true },
  // Not in authorized_keys: the server must refuse it.
  stranger: { arguments: '-t ed25519', stranger: true },
};

/**
 * The password, the passphrase and the keys exist only in this process and in the container.
 * They travel over standard input and output of `docker exec`: not in the arguments or environment
 * of docker, which `docker inspect` keeps. OpenSSH itself makes the keys, so the client reads the
 * format administrators have.
 */
async function provision(container) {
  // Not only ASCII, and with characters a shell would interpret.
  const password = `Пж'"$ \\${randomBytes(18).toString('base64url')}`;
  const passphrase = `ключ'"$ \\${randomBytes(18).toString('base64url')}`;
  const generate = Object.entries(keys).map(
    ([name, key]) =>
      `ssh-keygen -q ${key.arguments} -N ${key.sealed ? '"$passphrase"' : "''"} -f "$directory/${name}"
${key.stranger ? '' : `cat "$directory/${name}.pub" >> "$directory/authorized"`}
echo "== ${name}"; cat "$directory/${name}"`,
  );
  const output = await docker(
    [
      'exec',
      '-i',
      container,
      'sh',
      '-c',
      `set -eu
IFS= read -r password; IFS= read -r passphrase
printf '%s:%s\\n' ${account} "$password" | chpasswd
umask 077; directory=$(mktemp -d)
${generate.join('\n')}
for user in root ${account}; do
  home=$(getent passwd "$user" | cut -d: -f6)
  install -d -o "$user" -g "$user" -m 700 "$home/.ssh"
  install -o "$user" -g "$user" -m 600 "$directory/authorized" "$home/.ssh/authorized_keys"
done
rm -rf "$directory"`,
    ],
    { capture: true, input: `${password}\n${passphrase}\n` },
  );
  const privateKeys = Object.fromEntries(
    output
      .split(/^== /m)
      .slice(1)
      .map((part) => [
        part.slice(0, part.indexOf('\n')),
        part.slice(part.indexOf('\n') + 1).trimEnd() + '\n',
      ]),
  );
  return { password, passphrase, privateKeys };
}

/** Builds the image of a distribution; the engine reuses its layers in later runs. */
export async function buildImage({ name, dockerfile }) {
  const digest = createHash('sha256').update(dockerfile).digest('hex').slice(0, 16);
  const tag = `arkvory-openssh:${name}-${digest}`;
  await docker(['build', '--quiet', '--label', label, '--tag', tag, '-'], {
    capture: true,
    input: dockerfile,
    signal: AbortSignal.timeout(8 * 60_000),
  });
  return tag;
}

/**
 * Starts one disposable host with OpenSSH. Its listeners are published on the loopback of this
 * machine only, on ports the engine picks. `register` receives the cleanup before the container
 * exists, so a failed start leaves nothing behind.
 */
export async function startHost(distribution, register) {
  const image = await buildImage(distribution);
  const container = `arkvory-openssh-${distribution.name}-${randomBytes(4).toString('hex')}`;
  const active = Object.fromEntries(
    Object.entries(listeners).filter(([, l]) => !l.postQuantum || distribution.postQuantum),
  );
  register(() => removeContainer(container));
  await docker(
    [
      ...['run', '--detach', '--rm', '--init', '--name', container, '--label', label],
      ...Object.values(active).flatMap(({ port }) => ['--publish', `127.0.0.1::${port}`]),
      ...[image, 'sh', '-c', startScript(active), 'sh', webServer],
    ],
    { capture: true },
  );
  await waitFor(container, ['test', '-e', '/run/arkvory-ready'], { attempts: 100, delayMs: 200 });
  const run = (script) => docker(['exec', container, 'sh', '-c', script], { capture: true });
  const [credentials, published] = await Promise.all([
    provision(container),
    docker(['port', container], { capture: true }),
  ]);
  const ports = Object.fromEntries(
    Object.entries(active).map(([name, { port }]) => {
      const match = new RegExp(`^${port}/tcp -> 127\\.0\\.0\\.1:(\\d+)$`, 'm').exec(published);
      if (!match) throw new Error(`${container}: port ${port} is not published`);
      return [name, Number(match[1])];
    }),
  );
  return {
    distribution,
    ports,
    ...credentials,
    /** A shell command inside the container as root, past SSH. */
    run,
    log: (listener) => run(`cat ${logFile(listener)}`),
  };
}
