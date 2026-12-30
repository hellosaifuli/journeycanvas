import { expect, test } from 'vitest';
import { applyPatch, approvalStatus, arrange, emptyJourney, inRows, joined, makeApproval, parseJourney, printJourney, resize, screenName, stepOf, undoPatch } from '../src/journey';
import type { Journey, Screen } from '../src/journey';
import { NAME, alignScreens, boxOf, copyScreens, dropSpot, forNames, halfway, leftToRight, nameRoom, routes, spaceScreens, touching } from '../src/page/geometry';
import type { Point } from '../src/page/geometry';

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

/** The points along a line, close to each other. Its corners are round, but never outside the points that they are drawn with. */
const along = (d: string): Point[] => {
  const pts = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  return pts.slice(1).flatMap((b, i) => Array.from({ length: 41 }, (_, n) => ({ x: pts[i].x + ((b.x - pts[i].x) * n) / 40, y: pts[i].y + ((b.y - pts[i].y) * n) / 40 })));
};
const behind = (j: Journey, id: string, line: string) => { const b = boxOf(j, j.screens.find((s) => s.id === id)!); return along(line).some((p) => p.x > b.x + 1 && p.x < b.x + b.width - 1 && p.y > b.y + 1 && p.y < b.y + b.height - 1); };

test('lines to the right look as they always did', () => {
  const j = make({ screens: [...three.screens, screen('low', 350, 600)], links: [...three.links, { id: 'l3', from: 'home', to: 'low' }, { id: 'l4', from: 'low', to: 'wide' }] });
  expect(routes(j).map((r) => [r.d, r.end, r.turn, r.label, r.room])).toEqual([
    ['M200 216.5L218 216.5Q234 216.5 234 232.5L234 240.5Q234 256.5 250 256.5L350 256.5', { x: 350, y: 256.5 }, 0, { x: 292, y: 256.5 }, 92],
    ['M550 256.5L568 256.5Q584 256.5 584 240.5L584 153Q584 137 600 137L700 137', { x: 700, y: 137 }, 0, { x: 642, y: 137 }, 92],
    ['M200 216.5L218 216.5Q234 216.5 234 232.5L234 800.5Q234 816.5 250 816.5L350 816.5', { x: 350, y: 816.5 }, 0, { x: 292, y: 816.5 }, 92],
    ['M550 816.5L568 816.5Q584 816.5 584 800.5L584 187Q584 171 600 171L700 171', { x: 700, y: 171 }, 0, { x: 642, y: 171 }, 92],
  ]);
});

test('a line never runs behind the screens it connects, wherever they are', () => {
  for (const size of ['phone', 'desktop'] as const) for (let x = -900; x <= 900; x += 75) for (let y = -900; y <= 900; y += 75) for (const name of [NAME, 94]) {
    const j = make({ screens: [screen('a', 0, 0), screen('b', x, y, { size })], links: [{ id: 'l', from: 'a', to: 'b' }] });
    if (touching(boxOf(j, j.screens[0]), boxOf(j, j.screens[1]), 14)) continue;
    const [line] = routes(j, name);
    expect([x, y, behind(j, 'a', line.d), behind(j, 'b', line.d)]).toEqual([x, y, false, false]);
  }
});

test('down goes straight into a screen below, up into one above, and back under both', () => {
  const at = (x: number, y: number) => routes(make({ screens: [screen('a', 0, 0), screen('b', x, y)], links: [{ id: 'l', from: 'a', to: 'b' }] }))[0];
  expect(at(0, 533)).toMatchObject({ end: { x: 100, y: 503 }, turn: 90, label: { x: 100, y: 468 } });
  expect(at(-700, 533)).toMatchObject({ end: { x: -600, y: 503 }, turn: 90, label: { x: -250, y: 468 } });
  expect(at(-380, -533)).toMatchObject({ end: { x: -280, y: -100 }, turn: -90 });
  expect(at(-380, 0)).toMatchObject({ end: { x: -280, y: 433 }, turn: -90, label: { x: -90, y: 467 } });
});

test('lines that come in on the same side stay apart, and one that is alone there is in the middle', () => {
  const j = make({ screens: [screen('b', 0, 0), screen('near', 380, 0), screen('far', 760, 0), screen('left', -380, 0), screen('below', 0, 533)], links: ['near', 'far', 'left', 'below'].map((from) => ({ id: from, from, to: 'b' })) });
  const [near, far, left, below] = routes(j);
  expect(left.end).toEqual({ x: 0, y: 216.5 });
  expect(new Set([near, far, below].map((r) => r.end.x)).size).toBe(3);
  expect(far.label.y - near.label.y).toBeGreaterThan(14);
  // One that leaves at the bottom has the middle to itself.
  const both = routes(make({ screens: j.screens, links: [{ id: 'in', from: 'near', to: 'b' }, { id: 'out', from: 'b', to: 'below' }] }));
  expect(both.map((r) => r.end.x)).toEqual([134, 100]);
});

test('a new screen lands with its way in at the pointer, or as near as there is room', () => {
  const row = make({ screens: [screen('a', 0, 0), screen('b', 380, 0), screen('c', 760, 0)] }), a = row.screens[0], c = row.screens[2];
  expect(dropSpot(row, { x: 1200, y: 300 }, c)).toEqual({ x: 1200, y: 84 }); // on the right, by its left side
  expect(dropSpot(row, { x: 120, y: 700 }, a)).toEqual({ x: 20, y: 730 }); // below, by its top
  expect(dropSpot(row, { x: 120, y: -300 }, a)).toEqual({ x: 20, y: -733 }); // above, by its bottom
  expect(dropSpot(row, { x: 90, y: 450 }, a)).toEqual({ x: -10, y: 523 }); // too close, so a little further down
  expect(dropSpot(row, { x: 1100, y: 316.5 })).toEqual({ x: 1100, y: 100 });
  // Wherever it is let go: on nothing, under no name, and with a line that doesn't run behind it.
  for (const name of [NAME, 94]) for (const from of row.screens) for (let x = -600; x < 1600; x += 90) for (let y = -700; y < 1200; y += 90) {
    const spot = dropSpot(row, { x, y }, from, name), j = { ...row, screens: [...row.screens, screen('new', spot.x, spot.y)], links: [{ id: 'l', from: from.id, to: 'new' }] };
    const box = boxOf(j, j.screens[3]), [line] = routes(j, name);
    expect(row.screens.some((s) => touching({ ...box, y: box.y - name, height: box.height + 2 * name }, boxOf(j, s)))).toBe(false);
    expect([x, y, behind(j, 'new', line.d)]).toEqual([x, y, false]);
    if (line.turn === 0) expect(line.room).toBeGreaterThan(20);
  }
});

test('a name gets room below the screen above it', () => {
  const b = (y: number, x = 0) => ({ x, y, width: 200, height: 433 });
  expect(forNames([b(440)], [b(0)])).toBe(23);
  expect(forNames([b(463)], [b(0)])).toBe(0);
  expect(forNames([b(440, 300)], [b(0)])).toBe(0);
  expect(forNames([b(400)], [b(0)])).toBe(0); // put on it on purpose
  expect(forNames([b(440)], [b(0), b(880)])).toBe(0); // no room to go down
  expect(forNames([b(440), b(500, 300)], [b(0), b(60, 300)])).toBe(23);
});
