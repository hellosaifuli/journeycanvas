/** The opened file, and an address for each frozen screen in it. */
import type { Snapshot } from 'addon/protocol';
import type { Bundle } from 'addon/share/bundle';
import { clean } from 'addon/share/clean';

let bundle: Bundle;
const made = new Map<string, string>();

/** unpack() has checked it: anybody with an account can upload a file made by hand. */
export const use = (b: Bundle) => { bundle = b; };
/** The same answer as a built Storybook gives. */
export const snapshot = (): Snapshot => ({ journeys: { [bundle.slug]: bundle.journey }, broken: {}, prints: bundle.prints, user: '' });

const keep = (key: string, blob: () => Blob) => { if (!made.has(key)) made.set(key, URL.createObjectURL(blob())); return made.get(key)!; };

/** Pictures and fonts are shared by many screens. As a blob each of them is in memory once. */
const urlOfAsset = (hash: string) => keep(`asset ${hash}`, () => {
  const [head, data] = bundle.assets[hash].split(',');
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
});

/** The page asks for iframe.html?id=... as in Storybook. This makes that screen, once, when it is first needed. */
export function urlOfScreen(from: string) {
  const id = new URL(from, location.origin).searchParams.get('id') ?? '';
  // One screen that can't be read must not take the others with it.
  const read = () => { try { return clean(bundle.screens[id] ?? '', bundle.assets, urlOfAsset); } catch { return '<!doctype html>'; } };
  return keep(`screen ${id}`, () => new Blob([read()], { type: 'text/html;charset=utf-8' }));
}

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
