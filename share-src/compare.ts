/** What is different between two versions of a journey, screen by screen. */
import { sizeOf } from '../src/journey';
import { leftToRight } from '../src/page/geometry';
import type { Screen } from '../src/journey';
import type { Bundle } from '../src/share/bundle';

export type Kind = 'changed' | 'added' | 'removed' | 'same';
export interface Pair { kind: Kind; before?: Screen; after?: Screen }

/** Pictures in a copy are written as their hash, so the same text is the same picture. */
const look = (b: Bundle, s: Screen) => JSON.stringify([sizeOf(b.journey, s), s.missing ? [s.missing, s.note] : Object.hasOwn(b.screens, s.story!) ? b.screens[s.story!] : null]);
const ORDER: Kind[] = ['changed', 'added', 'removed', 'same'];

/** A screen is the same one by its id, or else by its story: somebody can take a screen off the canvas and put it back. What needs a look comes first, from left to right. */
export function compare(before: Bundle, after: Bundle): Pair[] {
  const left = new Set(before.journey.screens), found = new Map<Screen, Screen>();
  for (const fits of [(a: Screen, b: Screen) => a.id === b.id, (a: Screen, b: Screen) => !!a.story && a.story === b.story]) {
    for (const s of after.journey.screens) {
      const was = found.has(s) ? undefined : [...left].find((o) => fits(o, s));
      if (was) { found.set(s, was); left.delete(was); }
    }
  }
  const pairs: Pair[] = [
    ...leftToRight(after.journey).map((s): Pair => { const was = found.get(s); return { kind: !was ? 'added' : look(before, was) === look(after, s) ? 'same' : 'changed', before: was, after: s }; }),
    ...leftToRight(before.journey).filter((s) => left.has(s)).map((s): Pair => ({ kind: 'removed', before: s })),
  ];
  return pairs.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
