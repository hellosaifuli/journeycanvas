import { expect, test } from 'vitest';
import { applyPatch, approvalStatus, arrange, emptyJourney, inRows, joined, makeApproval, parseJourney, printJourney, resize, screenName, stepOf, undoPatch } from '../src/journey';
import type { Journey, Screen } from '../src/journey';
import { alignScreens, boxOf, copyScreens, leftToRight, nameRoom, touching } from '../src/page/geometry';

const screen = (id: string, x: number, y: number, more: Partial<Screen> = {}): Screen => ({ id, x, y, story: `${id}--default`, ...more });
const make = (more: Partial<Journey>): Journey => ({ ...emptyJourney('Order a snack', 'phone'), ...more });
const counter = () => { let n = 0; return () => `new${++n}`; };
const names = (list: Screen[]) => list.map((s) => s.id).join(' ');
const three = make({ screens: [screen('home', 0, 0), screen('cart', 350, 40), screen('wide', 700, 10, { size: 'desktop' })], links: [{ id: 'l1', from: 'home', to: 'cart', label: 'Add to cart' }, { id: 'l2', from: 'cart', to: 'wide' }] });

test('the first screens lie in rows and never on each other', () => {
  for (const size of ['phone', 'tablet', 'desktop'] as const) for (const count of [1, 2, 5, 12]) {
    const list = inRows(Array.from({ length: count }, (_, i) => `s${i}--default`), size), j = make({ size, screens: list });
    expect(list.map((s) => s.story)).toEqual(Array.from({ length: count }, (_, i) => `s${i}--default`));
    expect(new Set(list.map((s) => s.id)).size).toBe(count);
    expect(list.some((a, i) => list.slice(i + 1).some((b) => touching(boxOf(j, a), boxOf(j, b), 20)))).toBe(false);
    expect(names(leftToRight(j))).toBe(names(list));
  }
  expect(inRows([], 'phone')).toEqual([]);
});

test('screens line up on every side, also when they have different sizes', () => {
  const after = (side: Parameters<typeof alignScreens>[2], ids = ['home', 'cart', 'wide']) => applyPatch(three, alignScreens(three, ids, side)).screens.map((s) => [s.x, s.y]);
  expect(after('left')).toEqual([[0, 0], [0, 40], [0, 10]]);
  expect(after('right')).toEqual([[960, 0], [960, 40], [700, 10]]);
  expect(after('center')).toEqual([[480, 0], [480, 40], [350, 10]]);
  expect(after('top')).toEqual([[0, 0], [350, 0], [700, 0]]);
  expect(after('bottom')).toEqual([[0, 40], [350, 40], [700, 185]]);
  expect(after('middle', ['home', 'cart'])).toEqual([[0, 20], [350, 20], [700, 10]]);
});

test('copies keep the lines between them and find a free place', () => {
  const { patch, ids } = copyScreens(three, { screens: three.screens.slice(0, 2), links: three.links }, counter());
  const j = applyPatch(three, patch), copies = j.screens.filter((s) => ids.includes(s.id));
  expect(copies.map((s) => s.story)).toEqual(['home--default', 'cart--default']);
  expect(copies.some((c) => three.screens.some((s) => touching(boxOf(j, c), boxOf(j, s), 20)))).toBe(false);
  expect(j.links.slice(2)).toEqual([{ id: 'new3', from: ids[0], to: ids[1], label: 'Add to cart' }]);
  expect(applyPatch(j, undoPatch(three, patch))).toEqual(three);
});

test('a copy that is dragged lands where you let go', () => {
  const { patch } = copyScreens(three, { screens: [three.screens[0]], links: [] }, counter(), { x: 12.4, y: 700 });
  expect(patch).toEqual({ screens: { new1: { ...three.screens[0], id: 'new1', x: 12, y: 700 } } });
});

test('a screen moved a few times in a row is one step to undo', () => {
  const move = (j: Journey, x: number) => { const patch = { screens: { home: { ...j.screens[0], x } } }; return { step: stepOf(j, patch), j: applyPatch(j, patch) }; };
  const one = move(three, 1), two = move(one.j, 11), step = joined(one.step, two.step);
  expect(step.was.screens!.home!.x).toBe(0);
  expect(step.is.screens!.home!.x).toBe(11);
});

test('a screen can have its own name, and goes back to the story’s name without one', () => {
  const stories = { 'cart--default': { id: 'cart--default', title: 'Screens/Cart', name: 'Default', importPath: './x.tsx' } };
  const named = (name?: string) => parseJourney(printJourney(make({ screens: [screen('cart', 0, 0, { name })] }))).screens[0];
  expect(screenName(named('  Your basket '), stories)).toBe('Your basket');
  expect(screenName(named('   '), stories)).toBe('Cart');
  expect(named()).not.toHaveProperty('name');
});

test('names leave room for themselves at every zoom', () => {
  for (const k of [0.05, 0.25, 0.5, 1, 2]) expect(nameRoom(k)).toBeGreaterThanOrEqual(4 + 26 * Math.max(Math.min(1, 1 / k), Math.min(4, 0.95 / k)));
});

const places = (j: Journey) => Object.fromEntries(j.screens.map((s) => [s.id, [s.x, s.y]]));
const onEachOther = (j: Journey) => j.screens.flatMap((a, i) => j.screens.slice(i + 1).filter((b) => touching(boxOf(j, a), boxOf(j, b))).map((b) => `${a.id} ${b.id}`));

test('the screens move along when the journey gets another size', () => {
  const grid = make({ screens: [screen('a', 40, -20), screen('b', 420, -20), screen('c', 800, -20), screen('d', 420, 513), screen('e', 230, 1046)] });
  const wide = applyPatch(grid, resize(grid, 'desktop'));
  expect(wide.size).toBe('desktop');
  // The same gaps of 180 and 100 as before, and the one in between stays in between.
  expect(places(wide)).toEqual({ a: [40, -20], b: [680, -20], c: [1320, -20], d: [680, 368], e: [360, 756] });
  expect(applyPatch(wide, resize(wide, 'phone'))).toEqual(grid);
  const tidyUp = applyPatch(three, arrange(three));
  for (const size of ['tablet', 'desktop'] as const) {
    const there = applyPatch(tidyUp, resize(tidyUp, size)), back = applyPatch(there, resize(there, 'phone'));
    expect(onEachOther(there)).toEqual([]);
    back.screens.forEach((s, i) => { expect(Math.abs(s.x - tidyUp.screens[i].x)).toBeLessThan(2); expect(Math.abs(s.y - tidyUp.screens[i].y)).toBeLessThan(2); });
  }
});

test('another size puts no screens on each other that weren’t before', () => {
  let seed = 7;
  const random = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; }, sizes = ['phone', 'tablet', 'desktop'] as const;
  for (let round = 0; round < 300; round++) {
    const j = make({ size: sizes[random(3)], screens: Array.from({ length: 7 }, (_, i) => screen(`s${i}`, random(1800), random(1500), random(4) ? {} : { size: sizes[random(3)] })) });
    const before = onEachOther(j), one = j.screens[random(7)].id;
    for (const size of sizes) for (const only of [undefined, one]) expect(onEachOther(applyPatch(j, resize(j, size, only))).filter((pair) => !before.includes(pair))).toEqual([]);
  }
});

test('a bigger screen pushes on what it would cover, and nothing else', () => {
  const j = make({ screens: [screen('a', 0, 0), screen('b', 380, 0), screen('c', 760, 0), screen('below', 0, 533), screen('under', 380, 533)] }), big = applyPatch(j, resize(j, 'desktop', 'a'));
  expect(big.screens[0].size).toBe('desktop');
  expect(big.size).toBe('phone');
  expect(places(big)).toEqual({ a: [0, 0], b: [640, 0], c: [1020, 0], below: [0, 533], under: [640, 533] });
  expect(resize(j, 'tablet', 'c')).toEqual({ screens: { c: { ...j.screens[2], size: 'tablet' } } });
  expect(resize(big, 'phone', 'a').screens!.a).not.toHaveProperty('size');
  expect(applyPatch(big, undoPatch(j, resize(j, 'desktop', 'a')))).toEqual(j);
});

test('an approval sees the new size, and not that the screens moved', () => {
  const j = make({ screens: three.screens, links: three.links }), prints = {}, approved = { ...j, approvals: [makeApproval(j, prints, 'Ana')] };
  const wide = applyPatch(approved, resize(approved, 'desktop')), back = applyPatch(wide, resize(wide, 'phone'));
  expect(approvalStatus(wide, prints)[0]).toMatchObject({ sizeChanged: true, changed: [] });
  expect(approvalStatus(back, prints)[0].current).toBe(true);
});
