import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The base of the local CI image, so the stand runs the distribution the packages target. All
// package dependencies are installed here: the .deb then installs without network access. The
// file servers (Samba, NFS) stay masked except on the host that plays the NAS.
const dockerfile = `FROM ubuntu:24.04@sha256:73b999393d07f2bf65a40373778a44dc9a6d54ad7718d29247d8ff9413c4d6a8
ENV DEBIAN_FRONTEND=noninteractive container=docker
# A mirror can retire a package between index refresh and download. Refresh once on
# download failure, keeping signature checks enabled and installation outside the retry.
RUN set -eu; \\
    set -- systemd systemd-sysv dbus postgresql python3 ca-certificates libatomic1 \\
      iproute2 procps samba cifs-utils nfs-kernel-server nfs-common; \\
    fetch() { \\
      apt-get -o Acquire::http::No-Cache=true --error-on=any update && \\
      apt-get install -y --download-only --no-install-recommends "$@"; \\
    }; \\
    fetch "$@" || { sleep 5; fetch "$@"; }; \\
    apt-get install -y --no-download --no-install-recommends "$@"; \\
    rm -rf /var/lib/apt/lists/*; \\
    systemctl mask postgresql.service smbd.service nmbd.service nfs-server.service
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
`;

/**
 * Every engine call is bounded: a command that hangs inside a host fails with an error that the
 * stand reports with the journals of its hosts. Unbounded, it held the gate until its own
 * timeout killed the process, and the log showed nothing after the gate name.
 */
export function docker(args, { input, timeoutMs = 10 * 60_000 } = {}) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 ** 2,
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    windowsHide: true,
  }).trim();
}

/** Progress in the gate log: a stand stopped by the gate timeout shows where it stood. */
export function step(text) {
  console.log(`  ${new Date().toISOString()} ${text}`);
}

/** The stand image, built once per Dockerfile content and kept like the local CI image. */
export async function standImage() {
  const tag = `arkvory-stand:${createHash('sha256').update(dockerfile).digest('hex').slice(0, 16)}`;
  try {
    docker(['image', 'inspect', tag]);
    return tag;
  } catch {}
  const context = await mkdtemp(join(tmpdir(), 'arkvory-stand-image-'));
  try {
    await writeFile(join(context, 'Dockerfile'), dockerfile);
    step(`building the stand image ${tag}`);
    // The packages of a fresh runner come from the distribution mirrors: minutes, not hours.
    docker(['build', '--label', 'org.proanima.arkvory.stand=1', '-t', tag, context], {
      timeoutMs: 20 * 60_000,
    });
  } finally {
    await rm(context, { recursive: true, force: true });
  }
  return tag;
}

/**
 * A network of systemd hosts, each a sibling container of the Docker engine this process uses
 * (in the local CI lane that is the workstation's engine through the mounted socket). Hosts
 * reach each other by name; nothing is published to the workstation.
 */
export function standNetwork() {
  const suffix = randomBytes(4).toString('hex');
  const network = `arkvory-stand-${suffix}`;
  docker(['network', 'create', '--label', 'org.proanima.arkvory.stand=1', network]);
  const hosts = [];
  return {
    network,
    hosts,
    /** `tmpfs`: more memory-backed mounts, e.g. a NAS export (overlayfs cannot be exported). */
    start(name, image, { tmpfs = [] } = {}) {
      const container = `${network}-${name}`;
      docker([
        'run',
        '-d',
        '--name',
        container,
        '--hostname',
        name,
        '--network',
        network,
        '--network-alias',
        name,
        '--label',
        'org.proanima.arkvory.stand=1',
        '--privileged',
        // systemd needs the host cgroup namespace when the cgroup tree is mounted from the host.
        '--cgroupns=host',
        '--tmpfs',
        '/run',
        '--tmpfs',
        '/run/lock',
        '--tmpfs',
        '/tmp',
        ...tmpfs.flatMap((path) => ['--tmpfs', path]),
        '-v',
        '/sys/fs/cgroup:/sys/fs/cgroup:rw',
        image,
      ]);
      const host = standHost(container, name);
      hosts.push(host);
      return host;
    },
    async remove() {
      // Clients before servers (reverse start order): a host whose NFS server vanished first
      // keeps processes in uninterruptible sleep, and the engine cannot kill its container.
      for (const host of [...hosts].reverse()) {
        try {
          docker(['rm', '-f', host.container]);
        } catch {}
      }
      try {
        docker(['network', 'rm', network]);
      } catch {}
    },
  };
}

function standHost(container, name) {
  // `input` needs -i: without it docker exec gives the command no standard input.
  const exec = (args, options = {}) =>
    docker(
      [
        'exec',
        ...(options.input === undefined ? [] : ['-i']),
        ...(options.env ?? []).flatMap((e) => ['-e', e]),
        container,
        ...args,
      ],
      options,
    );
  return {
    container,
    name,
    exec,
    copy(source, target) {
      docker(['cp', source, `${container}:${target}`]);
    },
    async booted() {
      for (let attempt = 0; attempt < 60; attempt++) {
        try {
          // --wait returns when the boot ends; a unit that never settles must not hold the stand.
          const state = exec(['systemctl', 'is-system-running', '--wait'], { timeoutMs: 30_000 });
          if (state === 'running' || state === 'degraded') return;
        } catch (error) {
          // `degraded` exits non-zero but the system has booted.
          if (String(error.stdout ?? '').includes('degraded')) return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw new Error(`${name} did not boot systemd`);
    },
    /** One stand-probe command with the installation's Node.js; returns its JSON line. */
    probe(command, args) {
      return JSON.parse(
        exec([
          '/opt/proanima-arkvory/runtime/node',
          '/stand/stand-probe.mjs',
          command,
          JSON.stringify(args),
        ]),
      );
    },
    journal(lines = 80) {
      try {
        return exec([
          'journalctl',
          '-u',
          'arkvory-api',
          '-u',
          'arkvory-worker',
          '-u',
          'arkvory-database',
          '-u',
          'arkvory-backup',
          '-n',
          String(lines),
          '--no-pager',
        ]);
      } catch (error) {
        return `journal unavailable: ${String(error.message)}`;
      }
    },
  };
}

export async function until(condition, what, seconds = 180) {
  const deadline = Date.now() + seconds * 1000;
  let last;
  for (;;) {
    try {
      last = await condition();
      if (last) return last;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (Date.now() > deadline)
      throw new Error(`Timed out waiting for ${what}; last: ${JSON.stringify(last)}`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
