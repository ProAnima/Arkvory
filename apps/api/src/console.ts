import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/**
 * A dictionary of the console other than the bundled English and Russian, named by its BCP 47
 * code of ProAnima Brand: `de.json`, `pt-BR.json`, `zh-Hans.json` (a language, then a region or
 * a script). No dot, slash or percent sign can pass.
 */
const dictionaryName = /^[a-z]{2}(?:-(?:[A-Z]{2}|[A-Z][a-z]{3}))?\.json$/;
/** The flag beside a language in the switch: `gb.svg`. */
const flagName = /^[a-z]{2}\.svg$/;

/** Texts and faces shrink three to six times; the other pictures are packed already. */
const packable = /^(?:text\/|application\/json|image\/svg|font\/ttf)/;
type Packing = 'br' | 'gzip';
const pack: Readonly<Record<Packing, (body: Buffer) => Promise<Buffer>>> = {
  // Level 5 takes tens of milliseconds for the largest file, once for every version of it.
  br: (body) =>
    promisify(brotliCompress)(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: promisify(gzip),
};

interface ConsoleFile {
  /** When the file changes on the disk, it is read again. */
  readonly version: string;
  readonly etag: string;
  readonly body: Buffer;
  readonly packed: Map<Packing, Promise<Buffer>>;
}
/** The console's files, kept packed. Only files that exist are kept, and their names are few. */
class ConsoleFiles {
  private readonly files = new Map<string, ConsoleFile>();
  async read(path: string): Promise<ConsoleFile> {
    const { mtimeMs, size } = await stat(path);
    const version = `${String(mtimeMs)}:${String(size)}`;
    const held = this.files.get(path);
    if (held?.version === version) return held;
    const body = await readFile(path);
    // Weak: the packed forms of one file differ in their bytes and are the same file.
    const etag = `W/"${createHash('sha256').update(body).digest('base64url')}"`;
    const file = { version, etag, body, packed: new Map<Packing, Promise<Buffer>>() };
    this.files.set(path, file);
    return file;
  }
}

/** The best packing the browser takes; `q=0` refuses one. */
function packingFor(request: FastifyRequest): Packing | undefined {
  const accepted = (request.headers['accept-encoding'] ?? '')
    .toLowerCase()
    .split(',')
    .map((part) => part.split(';').map((word) => word.trim()))
    .filter(([, weight]) => !/^q=0(?:\.0*)?$/.test(weight ?? ''))
    .map(([name]) => name);
  return accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : undefined;
}

/**
 * The browser keeps the file and asks every time whether it is still the same one: after an update
 * of the server nobody works in the old console, and a reload downloads nothing it has.
 */
async function send(request: FastifyRequest, reply: FastifyReply, type: string, file: ConsoleFile) {
  const vary = reply.getHeader('Vary');
  reply
    .header('ETag', file.etag)
    .header('Cache-Control', 'no-cache')
    .header(
      'Vary',
      typeof vary === 'string' && vary !== '' ? `${vary}, Accept-Encoding` : 'Accept-Encoding',
    );
  const known = (request.headers['if-none-match'] ?? '').split(',').map((tag) => tag.trim());
  if (known.includes(file.etag)) return reply.code(304).send();
  let { body } = file;
  const packing = packable.test(type) ? packingFor(request) : undefined;
  if (packing) {
    let packed = file.packed.get(packing);
    if (!packed) {
      packed = pack[packing](file.body);
      file.packed.set(packing, packed);
      // One failure is not the answer to everybody after it: the next request packs again.
      packed.catch(() => file.packed.delete(packing));
    }
    body = await packed;
    reply.header('Content-Encoding', packing);
  }
  return reply
    .header('Content-Type', type)
    .header(
      'Content-Security-Policy',
      // blob: only for images the page itself made from local files (feedback screenshots);
      // font-src only for the brand faces the console ships (sec-net-headers).
      "default-src 'none'; img-src 'self' blob:; font-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    )
    .header('Referrer-Policy', 'no-referrer')
    .send(body);
}

export function registerConsole(app: FastifyInstance, directory: string) {
  const kept = new ConsoleFiles();
  const files = [
    ['/console/arkvory.svg', 'arkvory.svg', 'image/svg+xml'],
    ['/console/arkvory.ico', 'arkvory.ico', 'image/x-icon'],
    ['/console/arkvory.png', 'arkvory.png', 'image/png'],
    ['/console/THIRD-PARTY.txt', 'THIRD-PARTY.txt', 'text/plain; charset=utf-8'],
    ['/console/', 'index.html', 'text/html; charset=utf-8'],
    ['/console/console.js', 'console.js', 'text/javascript; charset=utf-8'],
    ['/console/hash-worker.js', 'hash-worker.js', 'text/javascript; charset=utf-8'],
    ['/console/style.css', 'style.css', 'text/css; charset=utf-8'],
    ['/console/tokens.css', 'tokens.css', 'text/css; charset=utf-8'],
    ['/console/proanima.css', 'proanima.css', 'text/css; charset=utf-8'],
    ['/console/fonts/Inter-opsz-wght.ttf', 'fonts/Inter-opsz-wght.ttf', 'font/ttf'],
    ['/console/fonts/Sora-wght.ttf', 'fonts/Sora-wght.ttf', 'font/ttf'],
    ['/console/fonts/JetBrainsMono-wght.ttf', 'fonts/JetBrainsMono-wght.ttf', 'font/ttf'],
    ['/console/appearance-init.js', 'appearance-init.js', 'text/javascript; charset=utf-8'],
  ] as const;
  for (const [url, file, type] of files)
    app.get(url, async (request, reply) =>
      send(request, reply, type, await kept.read(resolve(directory, file))),
    );
  // A name is checked before it reaches the file system: the language code and the extension.
  const named = (folder: string, pattern: RegExp, type: string) => {
    app.get<{ Params: { file: string } }>(`/console/${folder}/:file`, async (request, reply) => {
      const name = request.params.file;
      const file = pattern.test(name)
        ? await kept.read(resolve(directory, folder, name)).catch(() => undefined)
        : undefined;
      if (!file) {
        reply.callNotFound();
        return reply;
      }
      return send(request, reply, type, file);
    });
  };
  named('locales', dictionaryName, 'application/json; charset=utf-8');
  named('flags', flagName, 'image/svg+xml');
}
