import { icon, type IconName } from './icons.js';

/** The icon of a file by the end of its name; the name itself is always written beside it. */
const KINDS: readonly (readonly [IconName, readonly string[]])[] = [
  ['package', ['upack']],
  ['archive', ['zip', 'gz', 'tgz', 'tar', '7z', 'rar', 'xz', 'bz2', 'zst', 'jar', 'whl', 'nupkg']],
  ['program', ['exe', 'msi', 'msix', 'dmg', 'pkg', 'apk', 'aab', 'ipa', 'deb', 'rpm', 'appimage']],
  ['image', ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico', 'psd', 'tif']],
  ['media', ['mp4', 'mov', 'mkv', 'webm', 'avi', 'mp3', 'wav', 'flac', 'ogg', 'm4a']],
  ['document', ['txt', 'md', 'pdf', 'log', 'csv', 'rtf', 'doc', 'docx', 'xls', 'xlsx', 'html']],
  ['data', ['json', 'yaml', 'yml', 'xml', 'toml', 'ini', 'cfg', 'sql', 'spdx']],
  ['script', ['sh', 'ps1', 'bat', 'cmd', 'py', 'js', 'ts', 'cs', 'rs', 'go', 'css']],
  ['secret', ['pem', 'crt', 'cer', 'sig', 'asc', 'p7s', 'sha256']],
  ['disk', ['iso', 'img', 'qcow2', 'vmdk', 'vhdx', 'bin']],
];
const BY_END: ReadonlyMap<string, IconName> = new Map(
  KINDS.flatMap(([name, ends]) => ends.map((end) => [end, name] as const)),
);

export function fileIcon(name: string): IconName {
  return BY_END.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) ?? 'file';
}

/** The square with an icon that a row starts with. Decoration: the row has its name in words. */
export function tile(name: IconName): HTMLSpanElement {
  const result = document.createElement('span');
  result.className = 'tile';
  result.dataset['kind'] = name;
  result.setAttribute('aria-hidden', 'true');
  result.append(icon(name));
  return result;
}
