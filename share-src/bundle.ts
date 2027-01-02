/** Opened files, and an address for each frozen screen in it. */
import type { Snapshot } from 'addon/protocol';
import type { Bundle } from 'addon/share/bundle';
import { clean } from 'addon/share/clean';

let open: Shelf;

/** unpack() has checked it: anybody with an account can upload a file made by hand. */
export const use = (b: Bundle) => { open = shelf(b); };
/** The same answer as a built Storybook gives. */
export const snapshot = (): Snapshot => ({ journeys: { [open.bundle.slug]: open.bundle.journey }, broken: {}, prints: open.bundle.prints, user: '' });

/** One opened file, with the addresses that were made for it. */
export interface Shelf { bundle: Bundle; /** The address of a screen, made when it is first needed. */ urlOf: (story: string) => string; /** Gives the memory back. An address asked for after this is a new one. */ release: () => void }
export function shelf(bundle: Bundle): Shelf {
  const made = new Map<string, string>();
  const keep = (key: string, blob: () => Blob) => { if (!made.has(key)) made.set(key, URL.createObjectURL(blob())); return made.get(key)!; };
  /** Pictures and fonts are shared by many screens. As a blob each of them is in memory once. */
  const urlOfAsset = (hash: string) => keep(`asset ${hash}`, () => {
    const [head, data] = bundle.assets[hash].split(',');
    return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
  });
  return {
    bundle,
    urlOf: (story) => {
      // One screen that can't be read must not take the others with it.
      const read = () => { try { return clean(bundle.screens[story] ?? '', bundle.assets, urlOfAsset); } catch { return '<!doctype html>'; } };
      return keep(`screen ${story}`, () => new Blob([read()], { type: 'text/html;charset=utf-8' }));
    },
    release: () => { made.forEach((url) => URL.revokeObjectURL(url)); made.clear(); },
  };
}

/** The page asks for iframe.html?id=... as in Storybook. A picture of another version has its address already. */
export const urlOfScreen = (from: string) => (from.startsWith('blob:') ? from : open.urlOf(new URL(from, location.origin).searchParams.get('id') ?? ''));

/**
 * A sandbox without scripts is one more lock on the frames. Safari has a fault there: this page then can't hear a button being pressed in the frame,
 * and Play needs that. So it is tried out once, and left off where it doesn't work. The rules in vercel.json stop scripts in every browser.
 */
let heard: boolean | undefined;
export function sandboxed() {
  if (heard !== undefined) return heard;
  heard = false;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-same-origin');
  f.hidden = true;
  document.body.append(f);
  try {
    const doc = f.contentDocument!;
    doc.addEventListener('click', () => { heard = true; });
    doc.dispatchEvent(new Event('click'));
  } catch { /* left off */ }
  f.remove();
  return heard;
}
