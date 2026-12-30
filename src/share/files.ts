/** Fetches the pictures, fonts and styles a screen uses, once each, and gives every file a name made from what is in it. */
import { PIXEL } from './clean';

/** 128 bits, enough to tell files apart. The browser's own SHA-256 only works on https and localhost, and Storybook also runs on a plain local address. */
export function hashOf(s: string): string {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233); c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179);
  }
  const end = (x: number, y: number, m: number) => { x = Math.imul(x ^ (y >>> 18), m); return (x ^ (x >>> 15)) >>> 0; };
  return [end(a, b, 597399067), end(b, c, 2869860233), end(c, d, 951274213), end(d, a, 2716044179)].map((n) => n.toString(16).padStart(8, '0')).join('');
}

/** What a file really is. Dev servers answer a missing picture with a web page, and fonts often come without a type. */
async function typeOf(blob: Blob): Promise<string | undefined> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer()), word = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  const four = word(0, 4);
  if (four === 'wOF2') return 'font/woff2';
  if (four === 'wOFF') return 'font/woff';
  if (four === 'OTTO') return 'font/otf';
  if (four === '\0\x01\0\0' || four === 'true') return 'font/ttf';
  if (four === '\x89PNG') return 'image/png';
  if (four === 'GIF8') return 'image/gif';
  if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg';
  if (four === 'RIFF' && word(8, 12) === 'WEBP') return 'image/webp';
  if (word(4, 8) === 'ftyp' && /^avi/.test(word(8, 12))) return 'image/avif';
  if (four === '\0\0\x01\0') return 'image/x-icon';
  if (word(0, 2) === 'BM') return 'image/bmp';
  const start = await blob.slice(0, 4000).text();
  if (/<svg[\s>]/i.test(start) && !/<html[\s>]/i.test(start)) return 'image/svg+xml';
  return undefined;
}

export const blank = (width: number, height: number) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}"/>`)}`;

const get = async (url: string): Promise<Response | undefined> => {
  const ask = async (cache: RequestCache) => { const r = await fetch(url, { cache, signal: AbortSignal.timeout(15_000) }); return r.ok ? r : undefined; };
  try { return await ask('default'); } catch {
    // A picture that the page loaded first can sit in the cache without the header that lets us read it.
    try { return /^https?:/.test(url) && new URL(url).origin !== location.origin ? await ask('reload') : undefined; } catch { return undefined; }
  }
};

export class Files {
  private texts = new Map<string, Promise<string | undefined>>();
  private files = new Map<string, Promise<string | undefined>>();

  text(url: string): Promise<string | undefined> {
    let t = this.texts.get(url);
    if (!t) this.texts.set(url, t = get(url).then((r) => (r && !/text\/html/.test(r.headers.get('content-type') ?? '') ? r.text() : undefined)).catch(() => undefined));
    return t;
  }

  /** A file as a data: address, or nothing if it can't be read or isn't a picture or font. */
  data(url: string): Promise<string | undefined> {
    let f = this.files.get(url);
    if (!f) this.files.set(url, f = get(url).then((r) => r?.blob()).then((b) => (b ? this.read(b) : undefined)).catch(() => undefined));
    return f;
  }

  private async read(blob: Blob): Promise<string | undefined> {
    const type = await typeOf(blob);
    if (!type) return undefined;
    // Drawing programs leave comments, file names and folders in their pictures.
    const body = type === 'image/svg+xml' ? (await blob.text()).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script\s*>|<metadata[\s\S]*?<\/metadata\s*>|\s(?:inkscape:export-filename|sodipodi:absref|sodipodi:docname)="[^"]*"/gi, '') : blob;
    return new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(new Blob([body], { type }));
    });
  }
}

/** The files of one screen. Addresses are handed out at once, as jc-asset:tmp<n>, and get their real name when everything has been fetched. */
export class Basket {
  private wanted = new Map<string, { n: number; file: Promise<string | undefined>; size?: [number, number] }>();
  private made: Promise<string>[] = [];
  constructor(private files: Files) {}

  /** `size` keeps the room of a picture that can't be read. */
  ref(url: string, size?: [number, number]): string {
    const [, address, part] = /^([^#]*)(#[\w.:%-]+)?/.exec(url.startsWith('data:') ? url.replace(/#(?![\w.:-]+$)/g, '%23') : url)!;
    let w = this.wanted.get(address);
    if (!w) {
      this.wanted.set(address, w = { n: this.made.length, file: address ? this.files.data(address) : Promise.resolve(undefined) });
      const mine = w;
      this.made.push(w.file.then((data) => data ?? (mine.size ? blank(...mine.size) : PIXEL)));
    }
    if (size && size[0] && size[1]) w.size = size;
    return `jc-asset:tmp${w.n}${part ?? ''}`;
  }
  data(url: string) { this.ref(url); return this.wanted.get(url.replace(/#.*$/, ''))?.file; }
  /** A picture we made ourselves. */
  add(data: string): string { this.made.push(Promise.resolve(data)); return `jc-asset:tmp${this.made.length - 1}`; }

  async finish(html: string): Promise<{ html: string; assets: Record<string, string> }> {
    const all = await Promise.all(this.made), assets: Record<string, string> = {}, names = all.map(hashOf);
    return { html: html.replace(/jc-asset:tmp(\d+)/g, (_, n) => { const name = names[n]; if (!name) return ''; assets[name] = all[n]; return `jc-asset:${name}`; }), assets };
  }
}
