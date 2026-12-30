/** Packs a bundle into one gzipped file, and opens one that anybody may have made. */
import { readJourney, isSlug } from '../journey';
import { MAX_OPEN, MAX_PACKED, MAX_SCREENS, checkSize } from './bundle';
import type { Bundle } from './bundle';
import { isAsset, isHash } from './clean';

const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
const BROKEN = "This file can't be opened. It is damaged, or it isn't a journey.";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const map = <T>(v: unknown, read: (value: unknown, key: string) => T): Record<string, T> => {
  if (!obj(v)) throw new Error(BROKEN);
  return Object.fromEntries(Object.entries(v).map(([key, value]) => [key, read(value, key)]));
};
const words = (v: unknown, max: number) => { if (typeof v !== 'string' || v.length > max) throw new Error(BROKEN); return v; };

/** Checks everything about a bundle except what is in the HTML. That is for clean(). */
export function readBundle(data: unknown): Bundle {
  if (!obj(data)) throw new Error(BROKEN);
  if (data.v !== 1) throw new Error(typeof data.v === 'number' && data.v > 1 ? 'This link was made by a newer version of Journey Canvas.' : BROKEN);
  if (!isSlug(data.slug) || !obj(data.journey)) throw new Error(BROKEN);
  const journey = readJourney(data.journey), used = new Set(journey.screens.flatMap((s) => s.story ?? []));
  checkSize(journey);
  // Every object already has a "constructor", so a story with that name would seem to be there.
  if ([data.slug, ...used].some((id) => id in {})) throw new Error(BROKEN);
  if (used.size > MAX_SCREENS) throw new Error(`A link holds up to ${MAX_SCREENS} screens.`);
  const only = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([id]) => used.has(id)));
  const stories = only(map(data.stories, (v, key) => {
    if (!obj(v) || v.id !== key) throw new Error(BROKEN);
    return { id: key, title: words(v.title, 1000), name: words(v.name, 1000) };
  }));
  const assets = map(data.assets, (v, key) => { if (!isHash(key) || !isAsset(v)) throw new Error(BROKEN); return v; });
  return { v: 1, slug: data.slug, journey, prints: only(map(data.prints, (v) => words(v, 1000))), stories, screens: only(map(data.screens, (v) => words(v, MAX_OPEN))), assets };
}

export async function pack(bundle: Bundle): Promise<Blob> {
  const open = new Blob([JSON.stringify(bundle)]);
  if (open.size > MAX_OPEN) throw new Error(`These screens are ${mb(open.size)}, and a link holds ${mb(MAX_OPEN)}. Large pictures and fonts are the usual cause.`);
  const packed = await new Response(open.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  if (packed.size > MAX_PACKED) throw new Error(`These screens are ${mb(packed.size)} when packed, and a link holds ${mb(MAX_PACKED)}. Large pictures and fonts are the usual cause.`);
  return new Blob([packed], { type: 'application/gzip' });
}

export async function unpack(bytes: ArrayBuffer | Blob): Promise<Bundle> {
  const packed = bytes instanceof Blob ? bytes : new Blob([bytes]);
  if (packed.size > MAX_PACKED) throw new Error(`This file is larger than ${mb(MAX_PACKED)}.`);
  const reader = packed.stream().pipeThrough(new DecompressionStream('gzip')).getReader(), parts: string[] = [], text = new TextDecoder('utf-8', { fatal: true });
  let size = 0, data: unknown;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // A small file can unpack to gigabytes, so this counts as it goes.
      if ((size += value.byteLength) > MAX_OPEN) break;
      parts.push(text.decode(value, { stream: true }));
    }
    if (size <= MAX_OPEN) data = JSON.parse(parts.join('') + text.decode());
  } catch { throw new Error(BROKEN); } finally { reader.cancel().catch(() => {}); }
  if (size > MAX_OPEN) throw new Error(`This file is larger than ${mb(MAX_OPEN)} once opened.`);
  return readBundle(data);
}
