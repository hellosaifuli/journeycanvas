/** Where cards sit and how the lines run between them. All in canvas units. */
import { SIZES, cardOf } from '../journey';
import type { Journey, Link, Patch, Screen, Size } from '../journey';

export interface Box { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
export interface View { x: number; y: number; k: number }

export const boxOf = (j: Journey, s: Screen): Box => ({ x: s.x, y: s.y, ...cardOf(j, s) });
export const inside = (b: Box, p: Point, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.width + pad && p.y >= b.y - pad && p.y <= b.y + b.height + pad;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The smallest box around some boxes. */
export const around = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
};
export const touching = (a: Box, b: Box, pad = 0) => a.x < b.x + b.width + pad && a.x + a.width + pad > b.x && a.y < b.y + b.height + pad && a.y + a.height + pad > b.y;

/** The screens the way you read the canvas: along the lines from left to right, or row by row while there are no lines. */
export const leftToRight = (j: Journey) => {
  if (!j.links.length) return [...j.screens].sort((a, b) => Math.round(a.y / 200) - Math.round(b.y / 200) || a.x - b.x);
  const step = SIZES[j.size].card.width / 2;
  return [...j.screens].sort((a, b) => Math.round(a.x / step) - Math.round(b.x / step) || a.y - b.y);
};

export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export function alignScreens(j: Journey, ids: string[], side: Side): Patch {
  const list = j.screens.filter((s) => ids.includes(s.id)), all = around(list.map((s) => boxOf(j, s)));
  const at = (s: Screen) => {
    const b = boxOf(j, s), part = { left: 0, top: 0, center: 0.5, middle: 0.5, right: 1, bottom: 1 }[side];
    return side === 'left' || side === 'center' || side === 'right' ? { x: Math.round(all.x + (all.width - b.width) * part) } : { y: Math.round(all.y + (all.height - b.height) * part) };
  };
  return { screens: Object.fromEntries(list.map((s) => [s.id, { ...s, ...at(s) }])) };
}

/** The same room between screens, in the direction in which they lie furthest apart. The first and the last stay where they are, unless the rest doesn't fit between them. */
export function spaceScreens(j: Journey, ids: string[]): Patch {
  const list = j.screens.filter((s) => ids.includes(s.id)), boxes = list.map((s) => boxOf(j, s)), all = around(boxes);
  const far = (middles: number[]) => Math.max(...middles) - Math.min(...middles);
  const [at, size] = far(boxes.map((b) => b.x + b.width / 2)) >= far(boxes.map((b) => b.y + b.height / 2)) ? (['x', 'width'] as const) : (['y', 'height'] as const);
  const room = (all[size] - boxes.reduce((sum, b) => sum + b[size], 0)) / (list.length - 1), gap = room < 0 ? 60 : room;
  let next = all[at];
  return { screens: Object.fromEntries(list.sort((a, b) => a[at] - b[at]).map((s) => { const to = Math.round(next); next += boxOf(j, s)[size] + gap; return [s.id, { ...s, [at]: to }]; })) };
}

/** Where a box has as much room on its left as on its right, and above it as below it, between the boxes beside it. */
export function halfway(b: Box, others: Box[]): { x?: { at: number; room: number }; y?: { at: number; room: number } } {
  const mid = (at: 'x' | 'y', size: 'width' | 'height', across: 'x' | 'y', length: 'width' | 'height') => {
    const beside = others.filter((o) => o[across] < b[across] + b[length] && o[across] + o[length] > b[across]), middle = (o: Box) => o[at] + o[size] / 2;
    const from = Math.max(...beside.filter((o) => middle(o) < middle(b)).map((o) => o[at] + o[size])), to = Math.min(...beside.filter((o) => middle(o) >= middle(b)).map((o) => o[at]));
    const room = (to - from - b[size]) / 2;
    return Number.isFinite(room) && room >= 0 ? { at: from + room, room } : undefined;
  };
  return { x: mid('x', 'width', 'y', 'height'), y: mid('y', 'height', 'x', 'width') };
}

/** Copies of some screens and the lines between them, on the first free place beside or below them. `by` puts them somewhere else. */
export function copyScreens(j: Journey, from: { screens: Screen[]; links: Link[] }, newId: () => string, by?: Point): { patch: Patch; ids: string[] } {
  const ids = new Map(from.screens.map((s) => [s.id, newId()])), boxes = from.screens.map((s) => boxOf(j, s)), all = around(boxes);
  let shift = by ?? { x: all.width + 60, y: 0 };
  const blocked = () => boxes.some((b) => j.screens.some((s) => touching({ ...b, x: b.x + shift.x, y: b.y + shift.y }, boxOf(j, s), 20)));
  if (!by) for (let n = 1; n < 200 && blocked(); n++) shift = { x: 0, y: n * (all.height + 60) };
  const screens = from.screens.map((s) => ({ ...s, id: ids.get(s.id)!, x: Math.round(s.x + shift.x), y: Math.round(s.y + shift.y) }));
  const links = from.links.filter((l) => ids.has(l.from) && ids.has(l.to)).map((l) => ({ ...l, id: newId(), from: ids.get(l.from)!, to: ids.get(l.to)! }));
  return { patch: { screens: Object.fromEntries(screens.map((s) => [s.id, s])), ...(links.length ? { links: Object.fromEntries(links.map((l) => [l.id, l])) } : {}) }, ids: [...ids.values()] };
}

/** A line through the points with its corners rounded. */
export function rounded(points: Point[], radius = 16): string {
  const pts = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5);
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const before = Math.hypot(b.x - a.x, b.y - a.y), after = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(radius, before / 2, after / 2);
    d += `L${b.x + ((a.x - b.x) / before) * r} ${b.y + ((a.y - b.y) / before) * r}Q${b.x} ${b.y} ${b.x + ((c.x - b.x) / after) * r} ${b.y + ((c.y - b.y) / after) * r}`;
  }
  const end = pts[pts.length - 1];
  return `${d}L${end.x} ${end.y}`;
}

export interface Route { link: Link; d: string; end: Point; down: boolean; label: Point; room: number }

/** How far to zoom in on a card before its screen has its real size. */
export const realZoom = (size: Size) => SIZES[size].width / SIZES[size].card.width;
/** Where the zoom buttons stop. 1 is the real size. */
export const STOPS = [0.05, 0.1, 0.15, 0.25, 0.35, 0.5, 0.75, 1, 1.5, 2];

/** Room above a card for its name. */
export const NAME = 30;

/** The same room when names are drawn bigger or smaller than the cards, as in the stylesheet. */
export const nameRoom = (k: number) => 4 + Math.ceil((26 * Math.max(Math.min(1, 1 / k), Math.min(4, 0.95 / k))) / 2) * 2;

function route(a: Box, b: Box, shift: number, name: number): Omit<Route, 'link'> {
  const from = { x: a.x + a.width, y: a.y + a.height / 2 };
  const to = { x: b.x, y: b.y + b.height / 2 + shift };
  const gap = to.x - from.x;
  if (gap >= 44) {
    const turn = from.x + Math.min(34, gap / 2);
    const straight = Math.abs(from.y - to.y) < 1;
    const left = straight ? from.x : turn;
    return { d: rounded([from, { x: turn, y: from.y }, { x: turn, y: to.y }, to]), end: to, down: false, label: { x: (left + to.x) / 2, y: to.y }, room: to.x - left - 24 };
  }
  // The next screen sits right below: go straight down into it.
  const bottom = a.y + a.height, top = Math.max(b.y - name, bottom + 14), over = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  if (b.y - NAME - bottom > 24 && over > 30) {
    const x = a.x + a.width / 2, x2 = b.x + b.width / 2, y = (bottom + top) / 2;
    return { d: rounded([{ x, y: bottom }, { x, y }, { x: x2, y }, { x: x2, y: top }]), end: { x: x2, y: top }, down: true, label: { x: x2, y }, room: 160 };
  }
  // Going back: loop under both cards.
  const under = Math.max(a.y + a.height, b.y + b.height) + 34 + Math.abs(shift);
  const points = [from, { x: from.x + 26, y: from.y }, { x: from.x + 26, y: under }, { x: to.x - 26, y: under }, { x: to.x - 26, y: to.y }, to];
  return { d: rounded(points), end: to, down: false, label: { x: (from.x + to.x) / 2, y: under }, room: 200 };
}

export function routes(j: Journey, name = NAME): Route[] {
  const boxes = new Map(j.screens.map((s) => [s.id, boxOf(j, s)]));
  const into = new Map<string, Link[]>();
  for (const l of j.links) into.set(l.to, [...(into.get(l.to) ?? []), l]);
  // Lines into the same screen arrive side by side, ordered by where they come from, so they never cover each other.
  for (const list of into.values()) list.sort((a, b) => boxes.get(a.from)!.y - boxes.get(b.from)!.y || boxes.get(a.from)!.x - boxes.get(b.from)!.x);
  return j.links.map((link) => {
    const list = into.get(link.to)!;
    return { link, ...route(boxes.get(link.from)!, boxes.get(link.to)!, (list.indexOf(link) - (list.length - 1) / 2) * 34, name) };
  });
}

/** The view that shows every card, or just the given ones. */
export function fitView(boxes: Box[], width: number, height: number, max = 1): View {
  if (!boxes.length || !width || !height) return { x: width / 2, y: height / 2, k: 1 };
  const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y)) - NAME;
  const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const k = clamp(Math.min((width - 96) / (right - left), (height - 132) / (bottom - top)), 0.1, max);
  return { k, x: (width - (right - left) * k) / 2 - left * k, y: (height - 36 - (bottom - top) * k) / 2 - top * k };
}
