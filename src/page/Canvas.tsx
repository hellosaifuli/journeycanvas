/** The canvas: live screens, the lines between them, and everything you can do to them. */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { AddIcon, PlusIcon, TrashIcon } from './icons';
import { SIZES, freeSpot, newId, screenName, sizeOf, sizeOfStory, stateOf } from '../journey';
import type { Journey, Link, Patch, Screen, Stories } from '../journey';
import { Button, Popover, keyboard, typing, useKeys } from './bits';
import type { Press } from './bits';
import { useField } from './drafts';
import { Live, buttonsOn, frames } from './Live';
import { Pins } from './Pins';
import { scrollAt } from './scroll';
import { colorsOf } from './look';
import { Do } from './Tools';
import type { Tool } from './Tools';
import { NAME, STOPS, around, boxOf, clamp, copyScreens, dropSpot, fitView, forNames, halfway, inside, leftToRight, nameRoom, realZoom, rounded, routes, touching } from './geometry';
import type { Box, Point, View } from './geometry';

export type Selection = { screens: string[] } | { link: string } | null;
export interface Pin { screen: string; x: number; y: number; scroll?: number }

interface Props {
  slug: string;
  journey: Journey;
  stories: Stories;
  storiesLoaded: boolean;
  readOnly: boolean;
  mayComment: boolean;
  selection: Selection;
  tool: Tool;
  /** Shows how to connect two screens, with a line that draws itself. */
  hint: boolean;
  /** The screen that somebody points at in the list on the right. */
  pointed?: string;
  activeComment?: string;
  draftPin?: Pin;
  onTool: (t: Tool) => void;
  onAdd: () => void;
  onPlay: (screen: string) => void;
  onSelect: (s: Selection) => void;
  onEdit: (p: Patch) => void;
  /** A small move with the arrow keys. A few of them in a row are undone together. */
  onNudge: (p: Patch) => void;
  onPin: (p: Pin) => void;
  onComment: (id: string) => void;
  /** What is in the small box beside the new pin. Without it the comment is written somewhere else. */
  write?: ReactNode;
  onUnpin: () => void;
  onOpenStory: (story: string) => void;
  onPickStory: (screen: string) => void;
  /** The zoom, where 1 shows the journey's screens at their real size, and whether this is the view of every screen. */
  onView: (zoom: { at: number; all: boolean }) => void;
  /** Where the mouse is on the canvas, or nothing when it left. */
  onPoint: (at?: Point) => void;
  children?: ReactNode;
}

export interface CanvasHandle {
  fit: () => void;
  /** One stop in with 1, or out with -1. */
  zoom: (way: number) => void;
  /** Shows screens at their real size, starting with the chosen one. */
  real: () => void;
  /** Chooses a screen and goes there. With `near` it only goes there when the screen is out of sight. */
  show: (screen: string, near?: boolean) => void;
  /** Adds a story at a place on the page, or next to the selected screen. Returns the new screen's id. */
  add: (story: string, at?: { clientX: number; clientY: number }) => string | undefined;
  addMissing: () => void;
  /** Opens the list of screens that this one can lead to. */
  connect: (screen: string) => void;
  /** Goes to a line and opens it. */
  line: (id: string) => void;
  duplicate: () => void;
  remove: () => void;
  /** Goes to what is chosen, as large as it fits. */
  chosen: () => void;
  /** One screen on with 1, or back with -1. */
  next: (way: number) => void;
  /** Ctrl or Cmd with a letter. Says whether it did something. */
  command: (letter: string) => boolean;
  /** A key that was pressed beside the canvas, where nothing needed it. */
  key: (e: Press) => void;
}

/** Where each journey was left, for as long as the window is open. */
const views = new Map<string, View>();
/** What was copied last, also from another journey. */
let copied: { screens: Screen[]; links: Link[] } | undefined;

type Drag =
  | { kind: 'pan'; from: Point; view: View }
  /**
   * `copy`: the Alt key is down, so the screens stay and copies of them go along.
   * Without a drag, `tap` is what stays chosen, and `field` is the text that was pressed on a screen that was chosen already.
   */
  | { kind: 'cards'; from: Point; ids: string[]; dx: number; dy: number; moved: boolean; lead: string; copy?: boolean; tap?: string[]; field?: HTMLInputElement | HTMLTextAreaElement }
  /** A box drawn around screens to choose them, in canvas units. `keep` was chosen before. */
  | { kind: 'box'; from: Point; to: Point; keep: string[]; moved: boolean; start: Point }
  /** `end`: the line that gets another end. `dot`: it started at the dot of a screen. `free`: the Connect tool was let go on the first screen, so the line follows the mouse until the next press. */
  | { kind: 'line'; from: string; to: Point; over?: string; moved: boolean; start: Point; end?: string; dot?: boolean; free?: boolean };

/** How far something has to move to lie between two places, or to start at the first one when it is too big. */
const short = (at: number, size: number, lo: number, hi: number) => (at < lo || size > hi - lo ? lo - at : Math.min(0, hi - at - size));
const boxed = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

/** The way the hand goes when it shows how to connect: from the first screen that leads nowhere to the one beside it. */
function example(j: Journey) {
  const all = leftToRight(j), from = all.find((s, i) => i < all.length - 1 && !j.links.some((l) => l.from === s.id)), a = from && boxOf(j, from);
  const to = from && all.slice(all.indexOf(from) + 1).map((s) => boxOf(j, s)).sort((p, q) => Math.hypot(p.x - a!.x, p.y - a!.y) - Math.hypot(q.x - a!.x, q.y - a!.y))[0];
  if (!a || !to) return undefined;
  const start = { x: a.x + a.width, y: a.y + a.height / 2 }, end = { x: to.x + to.width * 0.2, y: to.y + to.height / 2 }, bend = Math.max(40, Math.abs(end.x - start.x) / 2);
  return `M${start.x} ${start.y}C${start.x + bend} ${start.y} ${end.x - bend} ${end.y} ${end.x} ${end.y}`;
}

export const Canvas = forwardRef<CanvasHandle, Props>(function Canvas(props, handle) {
  const { slug, journey: j, stories, storiesLoaded, readOnly, mayComment, selection, tool, hint, pointed, activeComment, draftPin, onTool, onAdd, onPlay, onSelect, onEdit, onNudge, onPin, onComment, onOpenStory, onPickStory, onView, onPoint } = props;
  const root = useRef<HTMLDivElement>(null), commenting = tool === 'comment';
  const [view, setView] = useState<View>(() => views.get(slug) ?? { x: 0, y: 0, k: 1 });
  const [glide, setGlide] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number; room?: string }>({});
  const [menu, setMenu] = useState<{ from: string; end?: string } | null>(null);
  const [naming, setNaming] = useState<string>(), [renaming, setRenaming] = useState<string>();
  /** The menu of the right mouse button: where on the page, where on the canvas, and on which screen. */
  const [press, setPress] = useState<{ x: number; y: number; at: Point; screen?: string } | null>(null);
  /** Where the next screen goes, chosen from that menu. */
  const spot = useRef<Point>(undefined);
  const live = useRef({ view, j, drag });
  live.current = { view, j, drag };

  /** The last view that showed everything. While nobody has moved away from it, it's kept as the page changes size. */
  const fitted = useRef<View>(undefined);
  const real = realZoom(j.size);
  useEffect(() => { views.set(slug, view); onView({ at: view.k / real, all: fitted.current === view }); }, [slug, view, real]);

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const r = root.current!.getBoundingClientRect(), v = live.current.view;
    return { x: (clientX - r.left - v.x) / v.k, y: (clientY - r.top - v.y) / v.k };
  }, []);
  const move = useCallback((v: View) => { setGlide(true); setView(v); }, []);
  const zoomAt = useCallback((k: number, px: number, py: number) => setView((v) => {
    const to = clamp(k, 0.1, STOPS.at(-1)! * realZoom(live.current.j.size));
    return { k: to, x: px - ((px - v.x) / v.k) * to, y: py - ((py - v.y) / v.k) * to };
  }), []);
  const fit = useCallback((screens: Screen[] = live.current.j.screens) => {
    const el = root.current;
    if (!el) return; // the page can close between a resize and this
    fitted.current = fitView(screens.map((s) => boxOf(live.current.j, s)), el.clientWidth, el.clientHeight);
    move(fitted.current);
  }, []);

  /** Goes to a screen at its real size, and back to where you were the second time. A screen that doesn't fit starts at its top left. */
  const before = useRef<{ view: View; screen: string }>(undefined);
  const toReal = useCallback((id: string) => {
    const el = root.current, j = live.current.j, s = j.screens.find((o) => o.id === id), v = live.current.view;
    if (!el || !s) return;
    const k = realZoom(sizeOf(j, s)), b = boxOf(j, s), w = el.clientWidth, h = el.clientHeight, close = Math.abs(v.k - k) < 0.01;
    if (close && before.current?.screen === id) { move(before.current.view); before.current = undefined; return; }
    before.current = { view: close && before.current ? before.current.view : v, screen: id };
    // Room for the name above it, and for the tools at the bottom.
    const top = 44;
    move({
      k, x: (b.width * k + 48 <= w ? (w - b.width * k) / 2 : 24) - b.x * k,
      y: (b.height * k + top + 64 <= h ? (h + top - 64 - b.height * k) / 2 : top) - b.y * k,
    });
  }, []);

  // The first look at a journey shows all of it.
  useLayoutEffect(() => {
    const el = root.current!;
    if (!views.has(slug)) setView((fitted.current = fitView(j.screens.map((s) => boxOf(j, s)), el.clientWidth, el.clientHeight)));
  }, []);
  // So does the moment when a journey gets its screens all at once.
  const had = useRef(j.screens.length);
  useEffect(() => { if (!had.current && j.screens.length > 1) fit(); had.current = j.screens.length; }, [j.screens.length]);
  // Keep what's in the middle in the middle when a side panel opens.
  useEffect(() => {
    let last = { width: root.current!.clientWidth, height: root.current!.clientHeight };
    const watch = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect, x = (width - last.width) / 2, y = (height - last.height) / 2;
      if (last.width && last.height && (x || y)) { if (fitted.current === live.current.view) fit(); else setView((v) => ({ ...v, x: v.x + x, y: v.y + y })); }
      last = { width, height };
    });
    watch.observe(root.current!);
    return () => watch.disconnect();
  }, []);

  /* Wheel has to be a real listener: React's can't stop the browser from zooming the whole page. */
  useEffect(() => {
    const el = root.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setGlide(false);
      const r = el.getBoundingClientRect(), line = e.deltaMode ? 16 : 1;
      // One notch of a mouse wheel is about a quarter in or out. Two fingers on a trackpad make many small steps, which stay below that.
      if (e.ctrlKey || e.metaKey) zoomAt(live.current.view.k * Math.exp(-clamp(e.deltaY * line, -24, 24) * 0.009), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * line, y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * line }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  /* ---------- Adding ---------- */

  const chosen = selection && 'screens' in selection ? selection.screens : [];
  const add = (story: string, at?: { clientX: number; clientY: number }) => {
    if (readOnly) return undefined;
    // A story made for a phone gets a phone, also between screens for a desktop.
    const id = newId(), fits = stories[story] && sizeOfStory(stories[story]), size = fits && fits !== j.size ? fits : undefined, card = SIZES[size ?? j.size].card;
    let to = spot.current;
    if (at) { const p = toWorld(at.clientX, at.clientY); to = { x: p.x - card.width / 2, y: p.y - 24 }; }
    if (to) to = { ...to, y: to.y + forNames([{ ...to, ...card }], j.screens.map((s) => boxOf(j, s)), nameRoom(live.current.view.k)) };
    to ??= freeSpot(j, size ?? j.size, j.screens.find((s) => s.id === chosen.at(-1)));
    spot.current = undefined;
    const screen: Screen = { id, story, ...(size ? { size } : {}), x: Math.round(to.x), y: Math.round(to.y) };
    onEdit({ screens: { [id]: screen } });
    onSelect({ screens: [id] });
    if (!at) settle([...j.screens, screen], id);
    return id;
  };
  /** After a new screen: all of them while they can still be told apart, so that the ones to connect it to are in sight too. */
  const settle = (screens: Screen[], id: string) => {
    const el = root.current!, all = fitView(screens.map((s) => boxOf(j, s)), el.clientWidth, el.clientHeight);
    if (hidden(screens.find((s) => s.id === id)!)) { if (all.k >= 0.3) fit(screens); else reveal(screens, id); }
  };
  const hidden = (s: Screen) => {
    const el = root.current!, b = boxOf(j, s), v = live.current.view, left = b.x * v.k + v.x, top = (b.y - NAME) * v.k + v.y;
    return left < 0 || top < 0 || left + b.width * v.k > el.clientWidth || top + (b.height + NAME) * v.k > el.clientHeight - 60;
  };
  /** Moves the canvas only when the card is out of sight. */
  const reveal = (screens: Screen[], id: string, center = false) => {
    const s = screens.find((o) => o.id === id), el = root.current;
    if (!s || !el) return;
    const b = boxOf(j, s), v = live.current.view, w = el.clientWidth, h = el.clientHeight;
    if (!center && !hidden(s)) return;
    const k = clamp(v.k, 0.35, Math.min((w - 60) / b.width, (h - 160) / b.height, 1.2));
    move({ k, x: w / 2 - (b.x + b.width / 2) * k, y: (h - 50) / 2 - (b.y + b.height / 2) * k });
  };
  const addMissing = (at?: Point, from?: string, end?: string) => {
    const id = newId(), old = j.links.find((l) => l.id === end);
    const spot = at ? dropSpot(j, at, j.screens.find((s) => s.id === from), nameRoom(live.current.view.k)) : freeSpot(j, j.size, j.screens.find((s) => s.id === (from ?? chosen.at(-1))));
    const screen: Screen = { id, missing: 'New screen', x: Math.round(spot.x), y: Math.round(spot.y) };
    const link = old?.id ?? newId();
    onEdit({ screens: { [id]: screen }, ...(from ? { links: { [link]: { ...old, id: link, from, to: id } } } : {}) });
    onSelect({ screens: [id] });
    setNaming(id);
    if (!at) return settle([...j.screens, screen], id);
    // The name is typed right away, so all of it comes into sight.
    const el = root.current!, v = live.current.view, b = onScreen({ x: screen.x, y: screen.y - NAME }), card = SIZES[j.size].card;
    const dx = short(b.x, card.width * v.k, 24, el.clientWidth - 24), dy = short(b.y, (card.height + NAME) * v.k, 24, el.clientHeight - 64);
    if (dx || dy) move({ ...v, x: v.x + dx, y: v.y + dy });
  };
  /** The connection that was made just now. Only in the box of that one the cursor is in the field already. */
  const made = useRef<string>(undefined);
  useEffect(() => { if (!selection || !('link' in selection) || selection.link !== made.current) made.current = undefined; }, [selection]);
  /** Connects two screens, or leads the line `end` to another one. */
  const connect = (from: string, to: string, end?: string) => {
    const old = j.links.find((l) => l.id === end);
    if (from === to || (end && (!old || old.to === to))) return;
    const same = j.links.find((l) => l.from === from && l.to === to);
    if (same) return pickLine(same.id);
    const id = old?.id ?? (made.current = newId());
    onEdit({ links: { [id]: { ...old, id, from, to } } });
    if (old) pickLine(id); else onSelect({ link: id });
  };
  /** Chooses a line, with the keys on its label, so that Delete and Enter are about the line. */
  const pickLine = (id: string) => {
    onSelect({ link: id });
    ([...root.current!.querySelectorAll<HTMLElement>('.jc-label')].find((el) => el.dataset.link === id) ?? root.current!).focus({ preventScroll: true });
  };
  /** Starts typing what is on the chosen line. */
  const type = () => { const field = root.current!.querySelector<HTMLInputElement>('.jc-link-pop input'); field?.focus(); field?.select(); };

  const step = (way: number) => {
    const el = root.current!, now = live.current.view.k / real;
    const to = way > 0 ? STOPS.find((s) => s > now * 1.02) : STOPS.findLast((s) => s < now * 0.98);
    if (to) { setGlide(true); zoomAt(to * real, el.clientWidth / 2, el.clientHeight / 2); }
  };
  /** The chosen screen, or the one in the middle. When every screen shows, the first one. */
  const toSomeScreen = () => {
    const el = root.current!, v = live.current.view, all = fitted.current === v;
    const far = (s: Screen) => { const b = boxOf(j, s); return all ? b.x : Math.hypot((b.x + b.width / 2) * v.k + v.x - el.clientWidth / 2, (b.y + b.height / 2) * v.k + v.y - el.clientHeight / 2); };
    const id = chosen.at(-1) ?? [...j.screens].sort((a, b) => far(a) - far(b))[0]?.id;
    if (id) toReal(id);
  };

  /** Goes to some screens, as large as they fit but never larger than real. */
  const goTo = (screens: Screen[]) => {
    const el = root.current!;
    if (screens.length) move(fitView(screens.map((s) => boxOf(j, s)), el.clientWidth, el.clientHeight, Math.min(...screens.map((s) => realZoom(sizeOf(j, s))))));
  };
  const chosenScreens = () => j.screens.filter((s) => chosen.includes(s.id));
  const next = (way: number) => {
    const all = leftToRight(j), at = all.findIndex((s) => s.id === chosen.at(-1)), to = all[at < 0 ? (way > 0 ? 0 : all.length - 1) : (at + way + all.length) % all.length];
    if (to) { onSelect({ screens: [to.id] }); goTo([to]); }
  };
  /** Copies land beside the first ones, or as far from them as `by` says. */
  const paste = (from: { screens: Screen[]; links: Link[] }, by?: Point) => {
    if (readOnly || !from.screens.length) return;
    const { patch, ids } = copyScreens(j, from, newId, by);
    onEdit(patch);
    onSelect({ screens: ids });
    if (!by) settle([...j.screens, ...Object.values(patch.screens!) as Screen[]], ids[0]);
  };
  const duplicate = (by?: Point) => paste({ screens: chosenScreens(), links: j.links }, by);
  const command = (letter: string) => {
    if (letter === '+' || letter === '=') step(1);
    else if (letter === '-') step(-1);
    else if (letter === '0') toSomeScreen();
    else if (letter === 'a') onSelect(j.screens.length ? { screens: j.screens.map((s) => s.id) } : null);
    else if (readOnly) return false;
    else if (letter === 'd' && chosen.length) duplicate();
    else if ((letter === 'c' || letter === 'x') && chosen.length) { copied = { screens: chosenScreens(), links: j.links }; if (letter === 'x') removeChosen(); }
    else if (letter === 'v' && copied) paste(copied);
    else return false;
    return true;
  };

  useImperativeHandle(handle, () => ({
    fit: () => fit(), addMissing: () => addMissing(), next, command, duplicate: () => duplicate(), remove: () => removeChosen(), chosen: () => goTo(chosenScreens()),
    connect: (id) => { reveal(j.screens, id); setMenu({ from: id }); },
    line: (id) => { const l = j.links.find((o) => o.id === id); if (!l) return; pickLine(id); const ends = j.screens.filter((s) => s.id === l.from || s.id === l.to); if (ends.some(hidden)) goTo(ends); },
    // After a drop the keys should work here, not in the list the story came from.
    add: (story, at) => { const id = add(story, at); if (at) root.current?.focus({ preventScroll: true }); return id; },
    zoom: step, real: toSomeScreen,
    show: (id, near) => { onSelect({ screens: [id] }); reveal(j.screens, id, !near); }, key: (e) => key(e),
  }));

  /* ---------- Pointer ---------- */

  /* Holding the space bar turns the mouse into a hand, while the mouse is over the addon or the keys go there. */
  const [hand, setHand] = useState(false);
  useEffect(() => {
    let held = false;
    const press = (e: globalThis.KeyboardEvent) => {
      if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const t = e.target as HTMLElement, all = root.current!.closest('.jc')!, here = all.contains(t);
      if (!held && ((!here && !all.matches(':hover')) || t.closest?.('[role=dialog]'))) return;
      // Somebody who reached a button with the keyboard means to press it.
      if (!held && keyboard.used && (t.closest?.('button, a, summary') || (!here && t !== document.body))) return;
      e.preventDefault();
      held = true;
      setHand(true);
    };
    const release = (e: globalThis.KeyboardEvent) => { if (held && e.key === ' ') { e.preventDefault(); stop(); } };
    const stop = () => { held = false; setHand(false); };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', release, true);
    window.addEventListener('blur', stop);
    return () => { window.removeEventListener('keydown', press, true); window.removeEventListener('keyup', release, true); window.removeEventListener('blur', stop); };
  }, []);

  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ far: number; k: number } | null>(null);
  /** How things were before this press, for when the browser takes the finger to scroll the page. */
  const asWas = useRef<{ view: View; selection: Selection }>(undefined);

  const down = (e: ReactPointerEvent) => {
    if (e.button > 1 || writing(e)) return;
    setPress(null);
    const el = root.current!, target = e.target as HTMLElement;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGlide(false);
    if (fingers.current.size === 1) asWas.current = { view, selection };
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      pinch.current = { far: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
      return setDrag(null);
    }
    const here = { x: e.clientX, y: e.clientY };
    // The second press of the Connect tool.
    if (e.button === 0 && !hand && drag?.kind === 'line') {
      e.preventDefault();
      capture(e);
      return setDrag(lineTo(drag, e));
    }
    const port = target.closest<HTMLElement>('[data-port]'), card = target.closest<HTMLElement>('[data-screen]'), end = j.links.find((l) => l.id === target.closest<HTMLElement>('.jc-end')?.dataset.link);
    if (e.button === 0 && !readOnly && (port || end || (card && tool === 'connect'))) {
      e.preventDefault();
      (port ?? card ?? el).focus({ preventScroll: true });
      capture(e);
      return setDrag({ kind: 'line', from: end?.from ?? port?.dataset.port ?? card!.dataset.screen!, to: toWorld(e.clientX, e.clientY), moved: false, start: here, end: end?.id, dot: !!port });
    }
    if (target.closest('button, [data-keep]')) return;
    if (e.button === 0 && card && !commenting) {
      // A screen that is chosen already may be the start of a drag of all of them. So what else the press means has to wait until it ends.
      const id = card.dataset.screen!, had = chosen.includes(id), ids = had ? chosen : e.shiftKey ? [...chosen, id] : [id];
      const tap = !had ? undefined : e.shiftKey ? chosen.filter((c) => c !== id) : chosen.length > 1 ? [id] : undefined;
      if (!had) onSelect({ screens: ids });
      if (readOnly) return tap && choose(tap);
      capture(e);
      return setDrag({ kind: 'cards', from: here, ids, dx: 0, dy: 0, moved: false, lead: id, tap, field: had && !tap && typing(e) ? target as HTMLInputElement : undefined });
    }
    if (commenting && card) return;
    const pan = hand || tool === 'hand' || e.button === 1;
    if (!pan) { if (!e.shiftKey) onSelect(null); el.focus({ preventScroll: true }); }
    e.preventDefault();
    capture(e);
    // With a finger, or with nothing to choose for, dragging the background moves it.
    if (pan || readOnly || e.pointerType === 'touch') return setDrag({ kind: 'pan', from: here, view });
    const at = toWorld(e.clientX, e.clientY);
    setDrag({ kind: 'box', from: at, to: at, keep: e.shiftKey ? chosen : [], moved: false, start: here });
  };
  const lineTo = (line: Drag & { kind: 'line' }, e: ReactPointerEvent): Drag => {
    const to = toWorld(e.clientX, e.clientY);
    return { ...line, to, over: j.screens.find((s) => s.id !== line.from && inside(boxOf(j, s), to, 14))?.id, moved: line.moved || Math.hypot(e.clientX - line.start.x, e.clientY - line.start.y) > 5 };
  };
  // A line that follows the mouse goes when somebody takes another tool.
  useEffect(() => { if (tool !== 'connect') setDrag((d) => (d?.kind === 'line' && d.free ? null : d)); }, [tool]);
  const choose = (ids: string[]) => onSelect(ids.length ? { screens: ids } : null);
  /** In a field that somebody is typing in, the mouse is for its text. */
  const writing = (e: { target: EventTarget | null }) => typing(e) && e.target === document.activeElement;
  const capture = (e: ReactPointerEvent) => { try { root.current!.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };

  const onMove = (e: ReactPointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()], r = root.current!.getBoundingClientRect();
      return zoomAt(pinch.current.k * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.far), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    }
    if (e.pointerType === 'mouse') onPoint(toWorld(e.clientX, e.clientY));
    if (!drag) return;
    if (drag.kind === 'pan') return setView({ ...drag.view, x: drag.view.x + e.clientX - drag.from.x, y: drag.view.y + e.clientY - drag.from.y });
    if (drag.kind === 'box') {
      const to = toWorld(e.clientX, e.clientY), moved = drag.moved || Math.hypot(e.clientX - drag.start.x, e.clientY - drag.start.y) > 3;
      if (moved) {
        const area = boxed(drag.from, to), ids = [...new Set([...drag.keep, ...j.screens.filter((s) => touching(area, boxOf(j, s))).map((s) => s.id)])];
        if (ids.join() !== chosen.join()) onSelect(ids.length ? { screens: ids } : null);
      }
      return setDrag({ ...drag, to, moved });
    }
    if (drag.kind === 'line') return setDrag(lineTo(drag, e));
    let dx = (e.clientX - drag.from.x) / view.k, dy = (e.clientY - drag.from.y) / view.k;
    const moved = drag.moved || Math.hypot(e.clientX - drag.from.x, e.clientY - drag.from.y) > 4;
    if (!moved) return;
    // With Shift it goes straight to the side, or straight up and down.
    const flat = !e.shiftKey ? undefined : Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    if (flat === 'x') dy = 0; else if (flat) dx = 0;
    // Line up with the edges and middles of the other cards, or stand halfway between two of them.
    const lead = j.screens.find((s) => s.id === drag.lead)!, box = boxOf(j, lead), near = 7 / view.k;
    const others = j.screens.filter((s) => !drag.ids.includes(s.id)).map((s) => boxOf(j, s));
    const snap = (at: number, size: number, lines: number[], half?: { at: number; room: number }) => {
      let best: { by: number; line?: number; room?: number } | undefined;
      for (const line of lines) for (const edge of [at, at + size / 2]) if (Math.abs(line - edge) < Math.abs(best?.by ?? near)) best = { by: line - edge, line };
      if (half && Math.abs(half.at - at) < Math.abs(best?.by ?? near)) best = { by: half.at - at, room: half.room };
      return best;
    };
    const free = e.ctrlKey || e.metaKey, half = drag.ids.length > 1 ? {} : halfway({ ...box, x: box.x + dx, y: box.y + dy }, others);
    const sx = free || flat === 'y' ? undefined : snap(box.x + dx, box.width, others.flatMap((o) => [o.x, o.x + o.width / 2]), half.x);
    const sy = free || flat === 'x' ? undefined : snap(box.y + dy, box.height, others.flatMap((o) => [o.y, o.y + o.height / 2]), half.y);
    dx += sx?.by ?? 0;
    dy += sy?.by ?? 0;
    // Not at the middle, where the lines run.
    const x = box.x + dx, y = box.y + dy, mx = x + box.width / 4, my = y + box.height / 4;
    const room = [sx?.room && `M${x - sx.room} ${my}h${sx.room}m${box.width} 0h${sx.room}`, sy?.room && `M${mx} ${y - sy.room}v${sy.room}m0 ${box.height}v${sy.room}`].filter(Boolean).join('');
    setGuides({ x: sx?.line, y: sy?.line, room: room || undefined });
    setDrag({ ...drag, dx, dy, moved, copy: e.altKey });
  };

  const up = (e: ReactPointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (e.type === 'pointercancel' && !pinch.current && asWas.current) { onSelect(asWas.current.selection); setView(asWas.current.view); }
    if (fingers.current.size < 2) pinch.current = null;
    if (!drag) return;
    if (drag.kind === 'line' && !drag.moved && !drag.dot && !drag.end && e.type !== 'pointercancel') return setDrag({ ...drag, moved: true, free: true });
    setDrag(null);
    setGuides({});
    if (e.type === 'pointercancel') return;
    if (drag.kind === 'cards' && !drag.moved && drag.tap) choose(drag.tap);
    if (drag.kind === 'cards' && !drag.moved && drag.field) { const { field } = drag; field.focus({ preventScroll: true }); field.setSelectionRange(field.matches('input') ? 0 : field.value.length, field.value.length); }
    if (drag.kind === 'cards' && drag.moved && drag.copy) return duplicate({ x: drag.dx, y: drag.dy });
    if (drag.kind === 'cards' && drag.moved) {
      const its = (s: Screen) => drag.ids.includes(s.id), to = j.screens.filter(its).map((s) => ({ ...boxOf(j, s), x: s.x + drag.dx, y: s.y + drag.dy }));
      // Its name gets room below the screen above it, unless it was lined up with something or let go with Ctrl.
      const dy = drag.dy + (guides.y !== undefined || e.ctrlKey || e.metaKey ? 0 : forNames(to, j.screens.filter((s) => !its(s)).map((s) => boxOf(j, s)), nameRoom(view.k)));
      onEdit({ screens: Object.fromEntries(j.screens.filter(its).map((s) => [s.id, { ...s, x: Math.round(s.x + drag.dx), y: Math.round(s.y + dy) }])) });
    }
    if (drag.kind === 'line') {
      // A press beside every screen lets go of the line, and the tool stays.
      if (drag.free && !drag.over) return;
      onTool('move');
      if (!drag.moved) setMenu({ from: drag.from, end: drag.end });
      else if (drag.over) connect(drag.from, drag.over, drag.end);
      else if (!drag.end && !inside(boxOf(j, j.screens.find((s) => s.id === drag.from)!), drag.to, 20)) addMissing(drag.to, drag.from);
    }
  };

  /** The right mouse button, and the menu key of a keyboard. */
  const openPress = (e: { clientX: number; clientY: number; target: EventTarget; preventDefault: () => void }) => {
    const el = root.current!, t = e.target as HTMLElement;
    if (writing(e) || t.closest('.jc-pop')) return;
    e.preventDefault();
    setDrag(null); // on a Mac, Ctrl and a press open this menu
    const r = el.getBoundingClientRect(), card = t.closest<HTMLElement>('[data-screen]'), line = t.closest<HTMLElement>('[data-link]')?.dataset.link, id = card?.dataset.screen;
    if (line) return pickLine(line);
    if (id && !chosen.includes(id)) onSelect({ screens: [id] });
    // The menu key says nothing about a place, so then it opens at the screen.
    const c = card?.getBoundingClientRect(), x = e.clientX || (c?.left ?? r.left) + 24, y = e.clientY || (c?.top ?? r.top) + 24;
    setPress({ x: x - r.left, y: y - r.top, at: toWorld(x, y), screen: id });
  };

  const pinAt = (e: ReactPointerEvent | React.MouseEvent, s: Screen) => {
    const b = boxOf(j, s), p = toWorld(e.clientX, e.clientY);
    const x = clamp((p.x - b.x) / b.width, 0, 1), y = clamp((p.y - b.y) / b.height, 0, 1);
    onPin({ screen: s.id, x, y, scroll: scrollAt(frames.get(s.id)?.contentDocument, x, y) });
  };

  /* ---------- Keyboard ---------- */

  const removeChosen = () => {
    if (readOnly || !selection) return;
    onEdit('link' in selection ? { links: { [selection.link]: null } } : { screens: Object.fromEntries(selection.screens.map((id) => [id, null])) });
    onSelect(null);
    root.current?.focus({ preventScroll: true });
  };
  const letGo = () => { if (asWas.current) onSelect(asWas.current.selection); if (drag?.kind === 'pan') setView(drag.view); setDrag(null); setGuides({}); };
  /** The keys also come here from the panel and the bar around the canvas, when nothing there needs them. */
  const key = (e: Press) => {
    if (typing(e) || e.defaultPrevented) return;
    const t = e.target as Element, beside = !root.current!.contains(t);
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const by = steps[e.key];
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    // Letting go of the mouse after this does nothing any more.
    if (e.key === 'Escape' && drag) { used(); letGo(); return; }
    if (by && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Somebody who came to a list with the keyboard goes through it with these. And a page around this one can be scrolled with them.
      if (t.closest('[role=dialog]') || (beside && keyboard.used && t.closest('[data-row], [role=tab]')) || (t === document.body && !chosen.length)) return;
      used();
      const far = e.shiftKey ? 10 : 1;
      if (chosen.length && !readOnly) onNudge({ screens: Object.fromEntries(j.screens.filter((s) => chosen.includes(s.id)).map((s) => [s.id, { ...s, x: s.x + by[0] * far, y: s.y + by[1] * far }])) });
      else setView((v) => ({ ...v, x: v.x - by[0] * 60, y: v.y - by[1] * 60 }));
    // On a comment, or in the list of screens to connect, these keys aren't about the screen.
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && (t === root.current || (beside ? !t.closest('.jc-panel:has(.jc-thread)') : 'link' in selection ? itsLine(t as HTMLElement) : t.matches('[data-screen], .jc-port')))) { used(); removeChosen(); }
    else if (e.key === 'Escape' && tool === 'move' && selection) { used(); onSelect(null); }
    else if (e.key === 'Enter' && picked && (t === root.current || t.matches('.jc-link-pop') || (beside && !t.closest('button, a, summary')))) { used(); type(); }
    else if (e.key === 'Enter' && chosen.length && (t === root.current || (beside && !t.closest('button, a, summary')))) { used(); enter(chosen.at(-1)!); }
    else if (!beside && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) { used(); openPress({ clientX: 0, clientY: 0, target: t, preventDefault: () => {} }); }
  };
  /** The label and the end of the chosen line, and the box that is open for it. */
  const itsLine = (el: HTMLElement) => el.matches('.jc-link-pop') || (!!picked && el.dataset.link === picked.link.id);
  /** Goes into a screen: to its name while it isn't built yet, and otherwise to its real size. */
  const enter = (id: string) => (!readOnly && j.screens.find((s) => s.id === id)?.missing ? setNaming(id) : toReal(id));
  useKeys((k, e) => {
    // By the place of the key, because what Shift makes of it differs from keyboard to keyboard.
    if (e.shiftKey && /^Digit[012]$/.test(e.code)) { if (e.code === 'Digit1') fit(); else if (e.code === 'Digit2') goTo(chosenScreens()); else toSomeScreen(); }
    else if (k === '0') fit();
    else if (k === '1') toSomeScreen();
    else if (k === 'n' || k === 'N') next(e.shiftKey ? -1 : 1);
    else if (k === '+' || k === '=') step(1);
    else if (k === '-') step(-1);
    else return false;
    return true;
  });
  /** Brings what Tab reached into sight. The browser would scroll the canvas for it, which has no scroll position. */
  const follow = (e: FocusEvent<HTMLElement>) => {
    const t = e.target, el = root.current!, world = t.closest<HTMLElement>('.jc-world');
    // A frame around the whole canvas is for somebody who tabbed to it, not for the first click.
    if (t === el) el.toggleAttribute('data-ring', keyboard.used);
    if (!world || typing(e) || !t.matches(':focus-visible')) return;
    // The canvas can still be gliding, so measure from where it is now to where it is going.
    const now = new DOMMatrix(getComputedStyle(world).transform), box = el.getBoundingClientRect(), r = t.getBoundingClientRect(), v = live.current.view;
    const place = (from: number, size: number, shift: number, to: number) => ({ at: ((from - shift) / now.a) * v.k + to, size: (size / now.a) * v.k });
    const x = place(r.left - box.left, r.width, now.e, v.x), y = place(r.top - box.top, r.height, now.f, v.y);
    const dx = short(x.at, x.size, 24, el.clientWidth - 24), dy = short(y.at, y.size, 44, el.clientHeight - 64);
    if (dx || dy) move({ ...v, x: v.x + dx, y: v.y + dy });
  };

  /* ---------- Drawing ---------- */

  const placed = useMemo<Journey>(() => {
    if (drag?.kind !== 'cards' || !drag.moved || drag.copy) return j;
    return { ...j, screens: j.screens.map((s) => (drag.ids.includes(s.id) ? { ...s, x: s.x + drag.dx, y: s.y + drag.dy } : s)) };
  }, [j, drag]);
  const above = nameRoom(view.k);
  const lines = useMemo(() => routes(placed, above), [placed, above]);
  const colors = useMemo(() => colorsOf(j), [j]);
  const names = useMemo(() => Object.fromEntries(j.screens.map((s) => [s.id, screenName(s, stories)])), [j, stories]);
  const byId = new Map(placed.screens.map((s) => [s.id, s]));
  const line = drag?.kind === 'line' && drag.moved && byId.has(drag.from) ? drag : undefined;
  const lineFrom = line && boxOf(placed, byId.get(line.from)!);
  const picked = selection && 'link' in selection ? lines.find((r) => r.link.id === selection.link) : undefined;
  const onScreen = (p: Point) => ({ x: p.x * view.k + view.x, y: p.y * view.k + view.y });
  const seen = (b: Box) => { const el = root.current, a = onScreen(b); return !el || (a.x < el.clientWidth && a.y < el.clientHeight && a.x + b.width * view.k > 0 && a.y + b.height * view.k > 0); };
  const lost = !drag && j.screens.length > 0 && !j.screens.some((s) => seen(boxOf(j, s)));
  const several = chosen.length > 1 ? around(chosen.flatMap((id) => { const s = byId.get(id); return s ? [boxOf(placed, s)] : []; })) : undefined;
  const shape = (b: Box) => ({ transform: `translate(${b.x}px, ${b.y}px)`, width: b.width, height: b.height });
  const lesson = useMemo(() => (hint && !drag ? example(j) : undefined), [hint, !drag, j]);

  return (
    <div
      ref={root} className="jc-canvas" tabIndex={0} role="application" aria-label={`Canvas for ${j.name}. ${j.screens.length} screens. Use Tab to reach each screen.`}
      data-drag={drag?.kind} data-tool={tool} data-glide={glide || undefined} data-far={view.k < 0.5 || undefined} data-tiny={view.k < 0.2 || undefined}
      style={{ '--k': view.k } as CSSProperties} onContextMenu={openPress}
      onPointerDown={down} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => onPoint()} onKeyDown={key} onFocus={follow}
      onDoubleClick={(e) => {
        // The canvas holds on to the mouse while a card is pressed, so the event itself doesn't say which card it was.
        const t = document.elementFromPoint(e.clientX, e.clientY), id = t?.closest<HTMLElement>('[data-screen]')?.dataset.screen;
        if (!id || tool !== 'move' || t?.closest('button, input, textarea, [data-keep]')) return;
        if (!t?.closest('.jc-name')) toReal(id); else if (!readOnly) setRenaming(id);
      }}
    >
      <div className="jc-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="jc-lines" aria-hidden="true">
          {lines.filter((r) => r.link.id !== line?.end).map((r) => {
            const on = picked?.link.id === r.link.id, touching = chosen.includes(r.link.from) || chosen.includes(r.link.to);
            return (
              <g key={r.link.id} data-link={r.link.id} className="jc-line" data-on={on || undefined} data-near={touching || undefined} style={{ '--c': colors.get(r.link.to) } as CSSProperties}>
                <path d={r.d} className="jc-line-hit" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => { if (e.button === 0) { e.stopPropagation(); pickLine(r.link.id); } }} />
                <path d={r.d} className="jc-line-ink" />
                <path className="jc-line-tip" d="M-7 -5L0 0L-7 5" transform={`translate(${r.end.x} ${r.end.y}) rotate(${r.turn}) scale(${Math.min(1, 1.4 / view.k)})`} />
              </g>
            );
          })}
          {line && lineFrom && (() => {
            const a = { x: lineFrom.x + lineFrom.width, y: lineFrom.y + lineFrom.height / 2 }, mid = Math.max(a.x + 24, (a.x + line.to.x) / 2);
            return <path className="jc-line-ink jc-line-new" style={{ '--c': colors.get(line.from) } as CSSProperties} d={rounded([a, { x: mid, y: a.y }, { x: mid, y: line.to.y }, line.to])} />;
          })()}
          {guides.x !== undefined && <path className="jc-guide" d={`M${guides.x} -99999V99999`} />}
          {guides.y !== undefined && <path className="jc-guide" d={`M-99999 ${guides.y}H99999`} />}
          {guides.room && <path className="jc-guide" d={guides.room} />}
        </svg>

        {placed.screens.map((s) => (
          <Card
            key={s.id} journey={j} screen={s} color={colors.get(s.id)!} name={names[s.id]} stories={stories} storiesLoaded={storiesLoaded} readOnly={readOnly}
            on={chosen.includes(s.id)} pointed={pointed === s.id} only={chosen.length === 1 && !drag} target={!!line && (line.over === s.id || (line.from === s.id && !!line.free))} tool={tool} naming={naming === s.id} renaming={renaming === s.id} ends={j.links.some((l) => l.from === s.id)}
            activeComment={activeComment} draftPin={draftPin?.screen === s.id ? draftPin : undefined}
            leads={j.links.filter((l) => l.from === s.id).map((l) => names[l.to])}
            onNamed={() => { setNaming(undefined); setRenaming(undefined); }} onEdit={onEdit} onComment={onComment} onPickStory={onPickStory}
            onFocus={() => { if (!chosen.includes(s.id)) onSelect({ screens: [s.id] }); }}
            onEnter={() => (line?.free ? (setDrag(null), onTool('move'), connect(line.from, s.id)) : tool === 'connect' ? (onTool('move'), setMenu({ from: s.id })) : commenting ? onPin({ screen: s.id, x: 0.5, y: 0.5 }) : enter(s.id))}
            onPress={(e) => { root.current!.focus({ preventScroll: true }); pinAt(e, s); }} onPort={() => setMenu({ from: s.id })}
          />
        ))}

        {lines.map((r) => (r.link.label || !readOnly) && r.link.id !== line?.end && (
          <button
 key={r.link.id} type="button" data-link={r.link.id} className="jc-label" data-empty={!r.link.label || undefined} data-on={picked?.link.id === r.link.id || undefined}
            aria-haspopup={readOnly ? undefined : 'dialog'} aria-expanded={readOnly ? undefined : picked?.link.id === r.link.id}
            style={{ left: r.label.x, top: r.label.y, '--room': `${Math.max(56, r.room)}px`, '--c': colors.get(r.link.to) } as CSSProperties}
            aria-label={`${names[r.link.from]} leads to ${names[r.link.to]}${r.link.label ? ` with "${r.link.label}"` : ''}`}
            title={r.link.label}
            onClick={() => (picked?.link.id === r.link.id ? type() : pickLine(r.link.id))}
          >
            {r.link.label || <PlusIcon size={9} />}
          </button>
        ))}
        {picked && !readOnly && (
          <button
            type="button" className="jc-end" data-link={picked.link.id} aria-label="Change where it leads" title="Drag to another screen"
            style={{ left: line?.end ? line.to.x : picked.end.x, top: line?.end ? line.to.y : picked.end.y, '--c': colors.get(picked.link.to) } as CSSProperties}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setMenu({ from: picked.link.from, end: picked.link.id }); } }}
          />
        )}
        {several && <div className="jc-bounds" style={shape(several)} />}
        {drag?.kind === 'cards' && drag.moved && drag.copy && j.screens.filter((s) => drag.ids.includes(s.id)).map((s) => <div key={s.id} className="jc-twin" style={shape({ ...boxOf(j, s), x: s.x + drag.dx, y: s.y + drag.dy })} />)}
        {drag?.kind === 'box' && drag.moved && <div className="jc-marquee" style={shape(boxed(drag.from, drag.to))} />}
        {lesson && <div className="jc-lesson" style={{ '--path': `path("${lesson}")` } as CSSProperties} aria-hidden="true"><svg><path d={lesson} pathLength="1" /></svg><i /><svg className="jc-lesson-hand" width="20" height="22" viewBox="0 0 16 18"><path d="M1.5 1.5l12.6 6.3-5.6 1.7-2.9 5.6z" /></svg></div>}
        {props.children}
      </div>
      {(hand || tool === 'hand') && <div className="jc-hand" />}

      {lost && <p className="jc-tip" data-keep>No screens here <Button onClick={() => fit()}>Show them</Button></p>}
      {picked && !readOnly && (
        <LinkEditor
          key={picked.link.id} link={picked.link} from={names[picked.link.from]} to={names[picked.link.to]} at={onScreen(picked.label)} fresh={made.current === picked.link.id} away={!!menu || drag?.kind === 'line'}
          onSave={(label) => onEdit({ links: { [picked.link.id]: { ...picked.link, label: label || undefined } } })}
          onRemove={removeChosen} onClose={() => (drag ? letGo() : onSelect(null))}
        />
      )}
      {draftPin && props.write && byId.has(draftPin.screen) && (() => {
        // Beside the pin, on the side where there is room.
        const b = boxOf(placed, byId.get(draftPin.screen)!), p = onScreen({ x: b.x + draftPin.x * b.width, y: b.y + draftPin.y * b.height }), wide = 272;
        return <Popover x={p.x + 32 + wide + 8 > root.current!.clientWidth ? p.x - wide - 10 : p.x + 32} y={p.y - 32} foot={64} label="New comment" className="jc-note" onClose={props.onUnpin}>{props.write}</Popover>;
      })()}
      {press && (() => {
        const s = press.screen ? byId.get(press.screen) : undefined, many = chosen.length > 1 && !!s, done = (run: () => void) => () => { setPress(null); run(); };
        const story = s?.story && stories[s.story] ? s.story : undefined;
        return (
          <Popover x={press.x} y={press.y} label={s ? names[s.id] : 'Canvas'} className="jc-menu jc-press" onClose={() => setPress(null)}>
            {s && !many && (
              <>
                {story && <Do onClick={done(() => onOpenStory(story))}>Open story</Do>}
                <Do keys="P" onClick={done(() => onPlay(s.id))}>Play from here</Do>
                {!s.missing && <Do onClick={done(() => toReal(s.id))}>Real size</Do>}
              </>
            )}
            {s && !readOnly && !many && <Do onClick={done(() => setMenu({ from: s.id }))}>Connect to…</Do>}
            {s && mayComment && !many && <Do onClick={done(() => { const b = boxOf(j, s); onPin({ screen: s.id, x: clamp((press.at.x - b.x) / b.width, 0, 1), y: clamp((press.at.y - b.y) / b.height, 0, 1) }); })}>Comment here</Do>}
            {s && !readOnly && (
              <>
                {!many && <Do onClick={done(() => onPickStory(s.id))}>{s.missing ? 'Pick a story' : 'Use another story'}</Do>}
                <Do keys="mod D" onClick={done(() => duplicate())}>Duplicate</Do>
                <Do keys="delete" onClick={done(removeChosen)}>Remove</Do>
              </>
            )}
            {!s && !readOnly && (
              <>
                <Do keys="F" onClick={done(() => { spot.current = press.at; onAdd(); })}>Add a screen here</Do>
                <Do onClick={done(() => addMissing(press.at))}>Plan a screen here</Do>
                <Do keys="mod V" disabled={!copied} onClick={done(() => { const b = around(copied!.screens.map((o) => boxOf(j, o))); paste(copied!, { x: press.at.x - b.x, y: press.at.y - b.y }); })}>Paste here</Do>
              </>
            )}
            {!s && <Do keys="shift 1" disabled={!j.screens.length} onClick={done(() => fit())}>Show every screen</Do>}
          </Popover>
        );
      })()}
      {menu && byId.get(menu.from) && (() => {
        const s = byId.get(menu.from)!, b = boxOf(j, s), p = onScreen({ x: b.x + b.width, y: b.y + b.height / 2 });
        const has = new Set(j.links.filter((l) => l.from === s.id).map((l) => l.to));
        const close = () => setMenu(null);
        return (
          <Popover x={p.x + 16} y={p.y - 20} label={`Connect ${names[s.id]} to`} onClose={close}>
            <p className="jc-pop-title">{names[s.id]} leads to</p>
            <div className="jc-pop-list">
              {j.screens.filter((o) => o.id !== s.id && !has.has(o.id)).map((o) => <button key={o.id} type="button" data-row className="jc-row" onClick={() => { close(); connect(s.id, o.id, menu.end); }}>{names[o.id]}</button>)}
              <button type="button" data-row className="jc-row jc-row-add" onClick={() => { close(); addMissing(undefined, s.id, menu.end); }}><AddIcon size={12} /> A screen that isn’t built yet</button>
            </div>
          </Popover>
        );
      })()}
    </div>
  );
});

/* ---------- One screen ---------- */

interface CardProps {
  journey: Journey; screen: Screen; color: string; name: string; stories: Stories; storiesLoaded: boolean; readOnly: boolean; on: boolean; pointed: boolean; only: boolean; target: boolean; tool: Tool; naming: boolean; renaming: boolean; ends: boolean;
  activeComment?: string; draftPin?: Pin; leads: string[];
  onNamed: () => void; onEdit: (p: Patch) => void; onComment: (id: string) => void; onPickStory: (screen: string) => void; onFocus: () => void; onEnter: () => void; onPress: (e: React.MouseEvent) => void; onPort: () => void;
}

function Card({ journey, screen: s, color, name, stories, storiesLoaded, readOnly, on, pointed, only, target, tool, naming, renaming, ends, activeComment, draftPin, leads, onNamed, onEdit, onComment, onPickStory, onFocus, onEnter, onPress, onPort }: CardProps) {
  const size = sizeOf(journey, s), real = SIZES[size], card = real.card, commenting = tool === 'comment';
  const story = s.story ? stories[s.story] : undefined, gone = !!s.story && !story && storiesLoaded;
  const state = story && stateOf(story);
  const note = s.missing ? 'not built yet' : gone ? 'its story is gone' : leads.length ? `leads to ${leads.join(', ')}` : '';
  return (
    <div
      className="jc-card" data-screen={s.id} data-on={on || undefined} data-pointed={pointed || undefined} data-target={target || undefined} data-kind={s.missing ? 'missing' : gone ? 'gone' : 'story'} data-ends={ends || undefined}
      style={{ transform: `translate(${s.x}px, ${s.y}px)`, width: card.width, height: card.height, '--c': color } as CSSProperties}
      tabIndex={0} role="group" aria-label={`${name}${note ? `, ${note}` : ''}`}
      onFocus={(e) => { if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible')) onFocus(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); onEnter(); } }}
      onClick={(e) => { if (commenting && !(e.target as HTMLElement).closest('button')) onPress(e); }}
    >
      <div className="jc-name" title={name}>
        {renaming ? <NameInput name={name} onSave={(now) => { onNamed(); if (now && now !== name) onEdit({ screens: { [s.id]: s.missing ? { ...s, missing: now } : { ...s, name: now } } }); }} /> : <span>{name}</span>}{state && <i data-state={state}>{state}</i>}{size !== journey.size && <i>{real.label.toLowerCase()}</i>}
      </div>
      <div className="jc-face">
        {s.missing ? <Missing screen={s} naming={naming} readOnly={readOnly} onNamed={onNamed} onEdit={onEdit} />
          : gone ? (
            <div className="jc-gone">
              <b>This story is gone</b>
              <p>It was renamed or removed: <code>{s.story}</code></p>
              {!readOnly && <Button kind="line" onClick={() => onPickStory(s.id)}>Pick another story</Button>}
            </div>
          ) : <Live screen={s.id} story={s.story!} name={name} width={real.width} height={real.height} scale={card.width / real.width} key={`${s.story} ${size}`} />}
      </div>
      <Pins journey={journey} screen={s} active={activeComment} draft={draftPin} back onComment={onComment} />
      {on && only && <span className="jc-real" aria-hidden="true">{real.width} × {real.height}</span>}
      {!readOnly && !commenting && (
        <button type="button" className="jc-port" data-port={s.id} aria-label={`Connect ${name} to another screen`} title="Drag to the next screen" onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPort(); } }}><PlusIcon size={11} /></button>
      )}
    </div>
  );
}

/** The name of a screen, while you change it above the screen itself. */
function NameInput({ name, onSave }: { name: string; onSave: (name?: string) => void }) {
  const [text, setText] = useState(name), input = useRef<HTMLInputElement>(null), done = useRef(false);
  useEffect(() => { input.current!.focus({ preventScroll: true }); input.current!.select(); }, []);
  const end = (keep: boolean) => { if (done.current) return; done.current = true; input.current?.closest<HTMLElement>('.jc-canvas')?.focus({ preventScroll: true }); onSave(keep ? text.trim() : undefined); };
  return <input ref={input} data-keep value={text} size={Math.max(8, text.length)} aria-label="Screen name" onChange={(e) => setText(e.target.value)} onBlur={() => end(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); } }} />;
}

function Missing({ screen: s, naming, readOnly, onNamed, onEdit }: { screen: Screen; naming: boolean; readOnly: boolean; onNamed: () => void; onEdit: (p: Patch) => void }) {
  const change = (what: Partial<Screen>) => onEdit({ screens: { [s.id]: { ...s, ...what } } });
  const dropped = useRef(false), name = useField(s.missing!, (missing) => { if (missing) change({ missing }); }, dropped), note = useField(s.note ?? '', (text) => change({ note: text || undefined }));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (naming) { input.current?.focus({ preventScroll: true }); input.current?.select(); onNamed(); } }, [naming]);
  /** A press on the text is a press on its card, which can be dragged by it. Typing starts when the press ends, once the card was chosen already. */
  const press = (e: React.MouseEvent<HTMLElement>) => { if (document.activeElement !== e.currentTarget) { e.preventDefault(); e.currentTarget.closest<HTMLElement>('.jc-canvas')?.focus({ preventScroll: true }); } };
  /** Leaving the box saves it. The keys go on with the screen, or with the canvas for somebody who uses the mouse. */
  const leave = (el: HTMLElement) => el.closest<HTMLElement>(keyboard.used ? '[data-screen]' : '.jc-canvas')?.focus({ preventScroll: true });
  return (
    <div className="jc-missing">
      <span className="jc-tag">Not built yet</span>
      {readOnly ? <><b>{s.missing}</b><p>{s.note}</p></> : (
        <>
          <input ref={input} {...name} aria-label="Name of the missing screen" onMouseDown={press} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dropped.current = e.key === 'Escape'; leave(e.currentTarget); } }} />
          <textarea onMouseDown={press} rows={Math.max(2, Math.ceil(note.value.length / 24))} {...note} aria-label="What this screen should do" placeholder="What should this screen do?" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); leave(e.currentTarget); } }} />
        </>
      )}
    </div>
  );
}

/* ---------- Tools for the selected thing ---------- */

function LinkEditor({ link, from, to, at, fresh, away, onSave, onRemove, onClose }: { link: Link; from: string; to: string; at: Point; /** Made just now, so the first thing to do is to type. */ fresh: boolean; /** Out of sight while the line is led somewhere else. */ away: boolean; onSave: (label: string) => void; onRemove: () => void; onClose: () => void }) {
  const [label, setLabel] = useState(link.label ?? '');
  const [taps, setTaps] = useState(() => buttonsOn(link.from));
  // The screen may still be on its way.
  useEffect(() => { if (taps.length) return; const again = setInterval(() => setTaps((t) => (t.length ? t : buttonsOn(link.from))), 300); return () => clearInterval(again); }, [taps.length]);
  const kept = useRef(link.label ?? '');
  const save = (text = label) => { const t = text.trim(); if (t !== kept.current) { kept.current = t; onSave(t); } };
  const latest = useRef(save);
  latest.current = save;
  // Only typing narrows the list: who opens a connection that has a name may want another button. So may somebody whose words are on none of them.
  const typed = label === (link.label ?? '') ? '' : label.trim().toLowerCase(), near = taps.filter((t) => t.toLowerCase().includes(typed)), others = (near.length ? near : taps).filter((t) => t !== label.trim()), show = others.slice(0, 8);
  return (
    <Popover x={at.x - 130} y={at.y + 20} over={at.y - 20} foot={64} focus={fresh} its={`[data-link="${CSS.escape(link.id)}"]`} label={`Connection from ${from} to ${to}`} className={`jc-link-pop ${away ? 'jc-away' : ''}`} onClose={() => { latest.current(); onClose(); }}>
      <label className="jc-field">
        <span>What moves people from {from} to {to}?</span>
        <input data-first value={label} placeholder="The button they press" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') kept.current = label.trim(); if (e.key === 'Enter') { e.preventDefault(); save(); onClose(); } }} />
      </label>
      {show.length > 0 && (
        <div className="jc-chips">
          <span>Buttons on {from}</span>
          {show.map((t) => <button key={t} type="button" className="jc-chip" onClick={() => { setLabel(t); save(t); onClose(); }}>{t}</button>)}
          {others.length > 8 && <span>{typed ? `and ${others.length - 8} more` : `Type to find ${others.length - 8} more`}</span>}
        </div>
      )}
      <Button kind="danger" icon={<TrashIcon size={12} />} onClick={onRemove}>Remove connection</Button>
    </Popover>
  );
}
