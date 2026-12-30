import { expect, test } from 'vitest';
import { applyPatch, emptyJourney, inRows, joined, parseJourney, printJourney, screenName, stepOf, undoPatch } from '../src/journey';
import type { Journey, Screen } from '../src/journey';
import { alignScreens, boxOf, copyScreens, halfway, leftToRight, nameRoom, spaceScreens, touching } from '../src/page/geometry';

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

test('screens get the same room between them, in the direction in which they lie furthest apart', () => {
  const after = (screens: Screen[], ids = screens.map((s) => s.id)) => { const j = make({ screens }), now = applyPatch(j, spaceScreens(j, ids)); expect(applyPatch(now, spaceScreens(now, ids))).toEqual(now); return now.screens.map((s) => [s.x, s.y]); };
  expect(after([screen('home', 0, 0), screen('cart', 250, 40), screen('pay', 700, 10)])).toEqual([[0, 0], [350, 40], [700, 10]]);
  // Phones are 200 by 433, and a desktop is 460 by 288.
  expect(after([screen('pay', 1000, 0), screen('wide', 210, 5, { size: 'desktop' }), screen('home', 0, 9)])).toEqual([[1000, 0], [370, 5], [0, 9]]);
  expect(after([screen('home', 0, 0), screen('wide', 50, 500, { size: 'desktop' }), screen('pay', 10, 1200)])).toEqual([[0, 0], [50, 673], [10, 1200]]);
  // Without room for all of them they still don't lie on each other.
  expect(after([screen('home', 0, 0), screen('cart', 20, 0), screen('pay', 300, 0)])).toEqual([[0, 0], [260, 0], [520, 0]]);
  expect(after([screen('home', 0, 0), screen('cart', 250, 40), screen('pay', 700, 10), screen('else', 5, 5)], ['home', 'cart', 'pay'])[3]).toEqual([5, 5]);
});

test('halfway is where a screen has as much room on both sides', () => {
  const box = (x: number, y: number, width = 100, height = 100) => ({ x, y, width, height });
  expect(halfway(box(240, 10), [box(0, 0), box(500, 0), box(900, 0)])).toEqual({ x: { at: 250, room: 150 }, y: undefined });
  expect(halfway(box(20, 310), [box(0, 0), box(0, 500, 300, 50)])).toEqual({ x: undefined, y: { at: 250, room: 150 } });
  // Not between screens in another row, beside only one of them, or where it doesn't fit.
  expect(halfway(box(240, 400), [box(0, 0), box(500, 0)])).toEqual({});
  expect(halfway(box(240, 0), [box(0, 0)])).toEqual({});
  expect(halfway(box(105, 0), [box(0, 0), box(150, 0)])).toEqual({});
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
