// Fedora's metalink can name a newer package list than its mirrors already have: dnf then rejects
// every copy by its checksum and stops with "Usable URL not found". It passes within minutes.
const pausesSeconds = [20, 40, 80];

/**
 * The RUN step that installs packages from the live Fedora repositories. Only the download is
 * repeated, a bounded number of times and with fresh metadata; checksums and signatures stay on.
 * The installation runs once, from what was downloaded, so its own failure is never hidden.
 */
export function dnfInstall(packages, options = []) {
  const wanted = [...options, ...packages].join(' ');
  const again = pausesSeconds.map((pause) => ` || { sleep ${String(pause)}; fetch; }`).join('');
  return `RUN set -eu; \\
    fetch() { dnf install -y --refresh --downloadonly ${wanted}; }; \\
    fetch${again}; \\
    dnf install -y --cacheonly ${wanted}; \\
    dnf clean all`;
}
