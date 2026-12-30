/** The canvas: live screens, the lines between them, and everything you can do to them. */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { AddIcon, ChevronSmallDownIcon, OpenInNewTabIcon, TrashIcon } from './icons';
import { SIZES, cardOf, freeSpot, newId, screenName, sizeOf, stateOf } from '../journey';
import type { Journey, Link, Patch, Screen, Size, Stories } from '../journey';
import { Button, Popover, keyboard, typing, useKeys } from './bits';
import { Live, buttonsOn, frames } from './Live';
import { Pins } from './Pins';
import { scrollAt } from './scroll';
import { colorsOf, iconOf } from './look';
import { NAME, STOPS, boxOf, clamp, fitView, inside, nameRoom, realZoom, rounded, routes } from './geometry';
import type { Box, Point, View } from './geometry';

export type Selection = { screens: string[] } | { link: string } | null;
export interface Pin { screen: string; x: number; y: number; scroll?: number }

interface Props {
  slug: string;
  journey: Journey;
  stories: Stories;
  storiesLoaded: boolean;
  readOnly: boolean;
  selection: Selection;
  commenting: boolean;
  activeComment?: string;
  draftPin?: Pin;
  onSelect: (s: Selection) => void;
  onEdit: (p: Patch) => void;
  onPin: (p: Pin) => void;
  onComment: (id: string) => void;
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
  show: (screen: string) => void;
  /** Adds a story at a place on the page, or next to the selected screen. Returns the new screen's id. */
  add: (story: string, at?: { clientX: number; clientY: number }) => string | undefined;
  addMissing: () => void;
}

/** Where each journey was left, for as long as the window is open. */
const views = new Map<string, View>();

type Drag =
  | { kind: 'pan'; from: Point; view: View }
  | { kind: 'cards'; from: Point; ids: string[]; dx: number; dy: number; moved: boolean; lead: string }
  | { kind: 'line'; from: string; to: Point; over?: string; moved: boolean; start: Point };

export const Canvas = forwardRef<CanvasHandle, Props>(function Canvas(props, handle) {
  const { slug, journey: j, stories, storiesLoaded, readOnly, selection, commenting, activeComment, draftPin, onSelect, onEdit, onPin, onComment, onOpenStory, onPickStory, onView, onPoint } = props;
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => views.get(slug) ?? { x: 0, y: 0, k: 1 });
  const [glide, setGlide] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [menu, setMenu] = useState<{ from: string } | null>(null);
  const [naming, setNaming] = useState<string>();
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
  const fit = useCallback(() => {
    const el = root.current;
    if (!el) return; // the page can close between a resize and this
    fitted.current = fitView(live.current.j.screens.map((s) => boxOf(live.current.j, s)), el.clientWidth, el.clientHeight);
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
    // Room for the name and the tools above it, and for the tools at the bottom.
    const top = readOnly ? 44 : 84;
    move({
      k, x: (b.width * k + 48 <= w ? (w - b.width * k) / 2 : 24) - b.x * k,
      y: (b.height * k + top + 64 <= h ? (h + top - 64 - b.height * k) / 2 : top) - b.y * k,
    });
  }, [readOnly]);

  // The first look at a journey shows all of it.
  useLayoutEffect(() => {
    const el = root.current!;
    if (!views.has(slug)) setView((fitted.current = fitView(j.screens.map((s) => boxOf(j, s)), el.clientWidth, el.clientHeight)));
  }, []);
  // Keep what's in the middle in the middle when a side panel opens.
  useEffect(() => {
    let last = root.current!.clientWidth;
    const watch = new ResizeObserver(([e]) => {
      const now = e.contentRect.width;
      const by = (now - last) / 2;
      if (last && by) { if (fitted.current === live.current.view) fit(); else setView((v) => ({ ...v, x: v.x + by })); }
      last = now;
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
      if (e.ctrlKey || e.metaKey) zoomAt(live.current.view.k * Math.exp(-clamp(e.deltaY * line, -60, 60) * 0.009), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * line, y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * line }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  /* ---------- Adding ---------- */

  const chosen = selection && 'screens' in selection ? selection.screens : [];
  const add = (story: string, at?: { clientX: number; clientY: number }) => {
    if (readOnly) return undefined;
    const id = newId(), card = SIZES[j.size].card;
    let spot: Point;
    if (at) { const p = toWorld(at.clientX, at.clientY); spot = { x: p.x - card.width / 2, y: p.y - 24 }; }
    else spot = freeSpot(j, j.size, j.screens.find((s) => s.id === chosen.at(-1)));
    const screen: Screen = { id, story, x: Math.round(spot.x), y: Math.round(spot.y) };
    onEdit({ screens: { [id]: screen } });
    onSelect({ screens: [id] });
    if (!at) reveal([...j.screens, screen], id);
    return id;
  };
  /** Moves the canvas only when the card is out of sight. */
  const reveal = (screens: Screen[], id: string, center = false) => {
    const s = screens.find((o) => o.id === id), el = root.current;
    if (!s || !el) return;
    const b = boxOf(j, s), v = live.current.view, w = el.clientWidth, h = el.clientHeight;
    const left = b.x * v.k + v.x, top = (b.y - NAME) * v.k + v.y;
    if (!center && left >= 0 && top >= 0 && left + b.width * v.k <= w && top + (b.height + NAME) * v.k <= h - 60) return;
    const k = clamp(v.k, 0.35, Math.min((w - 60) / b.width, (h - 160) / b.height, 1.2));
    move({ k, x: w / 2 - (b.x + b.width / 2) * k, y: (h - 50) / 2 - (b.y + b.height / 2) * k });
  };
  const addMissing = (at?: Point, from?: string) => {
    const id = newId(), card = SIZES[j.size].card;
    const spot = at ? { x: at.x, y: at.y - card.height / 2 } : freeSpot(j, j.size, j.screens.find((s) => s.id === (from ?? chosen.at(-1))));
    const screen: Screen = { id, missing: 'New screen', x: Math.round(spot.x), y: Math.round(spot.y) };
    const link = newId();
    onEdit({ screens: { [id]: screen }, ...(from ? { links: { [link]: { id: link, from, to: id } } } : {}) });
    onSelect({ screens: [id] });
    setNaming(id);
    if (!at) reveal([...j.screens, screen], id);
  };
  const connect = (from: string, to: string) => {
    if (from === to) return;
    const same = j.links.find((l) => l.from === from && l.to === to);
    if (same) return onSelect({ link: same.id });
    const id = newId();
    onEdit({ links: { [id]: { id, from, to } } });
    onSelect({ link: id });
  };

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

  useImperativeHandle(handle, () => ({
    fit, addMissing: () => addMissing(),
    // After a drop the keys should work here, not in the list the story came from.
    add: (story, at) => { const id = add(story, at); if (at) root.current?.focus({ preventScroll: true }); return id; },
    zoom: step, real: toSomeScreen,
    show: (id) => { onSelect({ screens: [id] }); reveal(j.screens, id, true); },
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
    if (e.button > 1 || typing(e)) return;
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
    const port = target.closest<HTMLElement>('[data-port]'), card = target.closest<HTMLElement>('[data-screen]');
    if (e.button === 0 && port && !readOnly) {
      e.preventDefault();
      port.focus({ preventScroll: true });
      capture(e);
      return setDrag({ kind: 'line', from: port.dataset.port!, to: toWorld(e.clientX, e.clientY), moved: false, start: here });
    }
    if (target.closest('button, [data-keep]')) return;
    if (e.button === 0 && card && !commenting) {
      const id = card.dataset.screen!;
      const ids = e.shiftKey ? (chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]) : chosen.includes(id) ? chosen : [id];
      onSelect(ids.length ? { screens: ids } : null);
      if (readOnly || !ids.includes(id)) return;
      capture(e);
      return setDrag({ kind: 'cards', from: here, ids, dx: 0, dy: 0, moved: false, lead: id });
    }
    if (commenting && card) return;
    if (e.button === 0 && !hand) { onSelect(null); el.focus({ preventScroll: true }); }
    e.preventDefault();
    capture(e);
    setDrag({ kind: 'pan', from: here, view });
  };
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
    if (drag.kind === 'line') {
      const to = toWorld(e.clientX, e.clientY);
      const over = j.screens.find((s) => s.id !== drag.from && inside(boxOf(j, s), to, 14))?.id;
      return setDrag({ ...drag, to, over, moved: drag.moved || Math.hypot(e.clientX - drag.start.x, e.clientY - drag.start.y) > 5 });
    }
    let dx = (e.clientX - drag.from.x) / view.k, dy = (e.clientY - drag.from.y) / view.k;
    const moved = drag.moved || Math.hypot(e.clientX - drag.from.x, e.clientY - drag.from.y) > 4;
    if (!moved) return;
    // Line up with the edges and middles of the other cards.
    const lead = j.screens.find((s) => s.id === drag.lead)!, box = boxOf(j, lead), near = 7 / view.k;
    const others = j.screens.filter((s) => !drag.ids.includes(s.id)).map((s) => boxOf(j, s));
    const snap = (at: number, size: number, lines: number[]) => {
      let best: { by: number; line: number } | undefined;
      for (const line of lines) for (const edge of [at, at + size / 2]) if (Math.abs(line - edge) < Math.abs(best?.by ?? near)) best = { by: line - edge, line };
      return best;
    };
    const sx = e.altKey ? undefined : snap(box.x + dx, box.width, others.flatMap((o) => [o.x, o.x + o.width / 2]));
    const sy = e.altKey ? undefined : snap(box.y + dy, box.height, others.flatMap((o) => [o.y, o.y + o.height / 2]));
    dx += sx?.by ?? 0;
    dy += sy?.by ?? 0;
    setGuides({ x: sx?.line, y: sy?.line });
    setDrag({ ...drag, dx, dy, moved });
  };

  const up = (e: ReactPointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (e.type === 'pointercancel' && !pinch.current && asWas.current) { onSelect(asWas.current.selection); setView(asWas.current.view); }
    if (fingers.current.size < 2) pinch.current = null;
    if (!drag) return;
    setDrag(null);
    setGuides({});
    if (e.type === 'pointercancel') return;
    if (drag.kind === 'cards' && drag.moved) {
      onEdit({ screens: Object.fromEntries(j.screens.filter((s) => drag.ids.includes(s.id)).map((s) => [s.id, { ...s, x: Math.round(s.x + drag.dx), y: Math.round(s.y + drag.dy) }])) });
    }
    if (drag.kind === 'line') {
      if (!drag.moved) setMenu({ from: drag.from });
      else if (drag.over) connect(drag.from, drag.over);
      else if (!inside(boxOf(j, j.screens.find((s) => s.id === drag.from)!), drag.to, 20)) addMissing(drag.to, drag.from);
    }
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
  /** The tools of the chosen screen float above the canvas, out of reach of the Tab key. So it's led there from the screen, and on to what is on the screen. */
  const tab = (e: KeyboardEvent) => {
    const el = root.current!, card = el.querySelector<HTMLElement>('.jc-card[data-on]'), tools = [...el.querySelectorAll<HTMLElement>('.jc-bar :is(button, select)')];
    if (!card || !tools.length) return;
    const stops = [...el.querySelectorAll<HTMLElement>('.jc-world :is([tabindex="0"], button, input, textarea)')];
    const way = [card, ...tools, stops[stops.indexOf(card) + 1]], at = way.indexOf(e.target as HTMLElement), to = at < 0 ? undefined : way[at + (e.shiftKey ? -1 : 1)];
    if (to) { e.preventDefault(); to.focus(); }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) return tab(e);
    if (typing(e) || e.defaultPrevented) return;
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const by = steps[e.key];
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    if (by && !e.metaKey && !e.ctrlKey && !e.altKey) {
      used();
      const far = e.shiftKey ? 50 : 10;
      if (chosen.length && !readOnly) onEdit({ screens: Object.fromEntries(j.screens.filter((s) => chosen.includes(s.id)).map((s) => [s.id, { ...s, x: s.x + by[0] * far, y: s.y + by[1] * far }])) });
      else setView((v) => ({ ...v, x: v.x - by[0] * 60, y: v.y - by[1] * 60 }));
    // On a comment, or in the list of screens to connect, these keys aren't about the screen.
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && (e.target === root.current || (e.target as Element).matches('link' in selection ? '.jc-label' : '[data-screen]'))) { used(); removeChosen(); }
    else if (e.key === 'Escape' && selection) { used(); onSelect(null); }
  };
  useKeys((k) => {
    if (k === '0') fit();
    else if (k === '1') toSomeScreen();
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
    const by = ({ at, size }: { at: number; size: number }, lo: number, hi: number) => (at < lo || size > hi - lo ? lo - at : Math.min(0, hi - at - size));
    const dx = by(x, 24, el.clientWidth - 24), dy = by(y, t.dataset.screen && !readOnly ? 84 : 44, el.clientHeight - 64);
    if (dx || dy) move({ ...v, x: v.x + dx, y: v.y + dy });
  };

  /* ---------- Drawing ---------- */

  const placed = useMemo<Journey>(() => {
    if (drag?.kind !== 'cards' || !drag.moved) return j;
    return { ...j, screens: j.screens.map((s) => (drag.ids.includes(s.id) ? { ...s, x: s.x + drag.dx, y: s.y + drag.dy } : s)) };
  }, [j, drag]);
  const above = nameRoom(view.k);
  const lines = useMemo(() => routes(placed, above), [placed, above]);
  const colors = useMemo(() => colorsOf(j), [j]);
  const names = useMemo(() => Object.fromEntries(j.screens.map((s) => [s.id, screenName(s, stories)])), [j, stories]);
  const byId = new Map(placed.screens.map((s) => [s.id, s]));
  const line = drag?.kind === 'line' && drag.moved ? drag : undefined;
  const lineFrom = line && boxOf(placed, byId.get(line.from)!);
  const picked = selection && 'link' in selection ? lines.find((r) => r.link.id === selection.link) : undefined;
  const onScreen = (p: Point) => ({ x: p.x * view.k + view.x, y: p.y * view.k + view.y });
  const seen = (b: Box) => { const el = root.current, a = onScreen(b); return !el || (a.x < el.clientWidth && a.y < el.clientHeight && a.x + b.width * view.k > 0 && a.y + b.height * view.k > 0); };
  const one = chosen.length === 1 && !(drag && drag.kind !== 'pan') ? byId.get(chosen[0]) : undefined;

  return (
    <div
      ref={root} className="jc-canvas" tabIndex={0} role="application" aria-label={`Canvas for ${j.name}. ${j.screens.length} screens. Use Tab to reach each screen.`}
      data-drag={drag?.kind} data-hand={hand || undefined} data-commenting={commenting || undefined} data-glide={glide || undefined} data-far={view.k < 0.5 || undefined} data-tiny={view.k < 0.2 || undefined}
      style={{ '--k': view.k, backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k * (view.k < 0.45 ? 2 : 1)}px ${24 * view.k * (view.k < 0.45 ? 2 : 1)}px` } as CSSProperties}
      onPointerDown={down} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => onPoint()} onKeyDown={key} onFocus={follow}
      onDoubleClick={(e) => {
        // The canvas holds on to the mouse while a card is pressed, so the event itself doesn't say which card it was.
        const t = document.elementFromPoint(e.clientX, e.clientY), id = t?.closest<HTMLElement>('[data-screen]')?.dataset.screen;
        if (id && !commenting && !t?.closest('button, input, textarea, [data-keep]')) toReal(id);
      }}
    >
      <div className="jc-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="jc-lines" aria-hidden="true">
          {lines.map((r) => {
            const on = picked?.link.id === r.link.id, touching = chosen.includes(r.link.from) || chosen.includes(r.link.to);
            return (
              <g key={r.link.id} className="jc-line" data-on={on || undefined} data-near={touching || undefined} style={{ '--c': colors.get(r.link.to) } as CSSProperties}>
                <path d={r.d} className="jc-line-hit" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => { if (e.button === 0) { e.stopPropagation(); onSelect({ link: r.link.id }); } }} />
                <path d={r.d} className="jc-line-ink" />
                <path className="jc-line-tip" d={r.down ? 'M-5 -7L0 0L5 -7' : 'M-7 -5L0 0L-7 5'} transform={`translate(${r.end.x} ${r.end.y}) scale(${Math.min(1, 1.4 / view.k)})`} />
              </g>
            );
          })}
          {line && lineFrom && (() => {
            const a = { x: lineFrom.x + lineFrom.width, y: lineFrom.y + lineFrom.height / 2 }, mid = Math.max(a.x + 24, (a.x + line.to.x) / 2);
            return <path className="jc-line-ink jc-line-new" style={{ '--c': colors.get(line.from) } as CSSProperties} d={rounded([a, { x: mid, y: a.y }, { x: mid, y: line.to.y }, line.to])} />;
          })()}
          {guides.x !== undefined && <path className="jc-guide" d={`M${guides.x} -99999V99999`} />}
          {guides.y !== undefined && <path className="jc-guide" d={`M-99999 ${guides.y}H99999`} />}
        </svg>

        {placed.screens.map((s) => (
          <Card
            key={s.id} journey={j} screen={s} color={colors.get(s.id)!} name={names[s.id]} stories={stories} storiesLoaded={storiesLoaded} readOnly={readOnly}
            on={chosen.includes(s.id)} target={line?.over === s.id} commenting={commenting} naming={naming === s.id}
            activeComment={activeComment} draftPin={draftPin?.screen === s.id ? draftPin : undefined}
            leads={j.links.filter((l) => l.from === s.id).map((l) => names[l.to])}
            onNamed={() => setNaming(undefined)} onEdit={onEdit} onComment={onComment} onPickStory={onPickStory}
            onFocus={() => { if (!chosen.includes(s.id)) onSelect({ screens: [s.id] }); }}
            onEnter={() => (commenting ? onPin({ screen: s.id, x: 0.5, y: 0.5 }) : s.missing ? setNaming(s.id) : toReal(s.id))}
            onPress={(e) => pinAt(e, s)} onPort={() => setMenu({ from: s.id })}
          />
        ))}

        {lines.map((r) => (r.link.label || !readOnly) && (
          <button
            key={r.link.id} type="button" className="jc-label" data-empty={!r.link.label || undefined} data-on={picked?.link.id === r.link.id || undefined}
            style={{ left: r.label.x, top: r.label.y, '--room': `${Math.max(56, r.room)}px`, '--c': colors.get(r.link.to) } as CSSProperties}
            aria-label={`${names[r.link.from]} leads to ${names[r.link.to]}${r.link.label ? ` with "${r.link.label}"` : ''}`}
            title={r.link.label}
            onClick={() => onSelect({ link: r.link.id })}
          >
            {r.link.label || <AddIcon size={9} />}
          </button>
        ))}
        {props.children}
      </div>
      {hand && <div className="jc-hand" />}

      {one && !readOnly && !commenting && seen(boxOf(j, one)) && (
        <CardBar
          journey={j} screen={one} at={{ x: onScreen({ x: one.x + cardOf(j, one).width / 2, y: 0 }).x, y: onScreen(one).y - Math.min(NAME * view.k, 26) }}
          onOpen={one.story && stories[one.story] ? () => onOpenStory(one.story!) : undefined}
          onSize={(size) => onEdit({ screens: { [one.id]: { ...one, size: size === j.size ? undefined : size } } })}
          onPick={() => onPickStory(one.id)} onRemove={removeChosen}
        />
      )}
      {picked && !readOnly && (
        <LinkEditor
          key={picked.link.id} link={picked.link} from={names[picked.link.from]} to={names[picked.link.to]} at={onScreen(picked.label)}
          onSave={(label) => onEdit({ links: { [picked.link.id]: { ...picked.link, label: label || undefined } } })}
          onRemove={removeChosen} onClose={() => onSelect(null)}
        />
      )}
      {menu && byId.get(menu.from) && (() => {
        const s = byId.get(menu.from)!, b = boxOf(j, s), p = onScreen({ x: b.x + b.width, y: b.y + b.height / 2 });
        const has = new Set(j.links.filter((l) => l.from === s.id).map((l) => l.to));
        const close = () => setMenu(null);
        return (
          <Popover x={p.x + 16} y={p.y - 20} label={`Connect ${names[s.id]} to`} onClose={close}>
            <p className="jc-pop-title">{names[s.id]} leads to</p>
            <div className="jc-pop-list">
              {j.screens.filter((o) => o.id !== s.id && !has.has(o.id)).map((o) => <button key={o.id} type="button" data-row className="jc-row" onClick={() => { close(); connect(s.id, o.id); }}>{names[o.id]}</button>)}
              <button type="button" data-row className="jc-row jc-row-add" onClick={() => { close(); addMissing(undefined, s.id); }}><AddIcon size={12} /> A screen that isn’t built yet</button>
            </div>
          </Popover>
        );
      })()}
    </div>
  );
});

/* ---------- One screen ---------- */

interface CardProps {
  journey: Journey; screen: Screen; color: string; name: string; stories: Stories; storiesLoaded: boolean; readOnly: boolean; on: boolean; target: boolean; commenting: boolean; naming: boolean;
  activeComment?: string; draftPin?: Pin; leads: string[];
  onNamed: () => void; onEdit: (p: Patch) => void; onComment: (id: string) => void; onPickStory: (screen: string) => void; onFocus: () => void; onEnter: () => void; onPress: (e: React.MouseEvent) => void; onPort: () => void;
}

function Card({ journey, screen: s, color, name, stories, storiesLoaded, readOnly, on, target, commenting, naming, activeComment, draftPin, leads, onNamed, onEdit, onComment, onPickStory, onFocus, onEnter, onPress, onPort }: CardProps) {
  const size = sizeOf(journey, s), real = SIZES[size], card = real.card;
  const story = s.story ? stories[s.story] : undefined, gone = !!s.story && !story && storiesLoaded;
  const state = story && stateOf(story);
  const Icon = iconOf(s, name, stories);
  const note = s.missing ? 'not built yet' : gone ? 'its story is gone' : leads.length ? `leads to ${leads.join(', ')}` : '';
  return (
    <div
      className="jc-card" data-screen={s.id} data-on={on || undefined} data-target={target || undefined} data-kind={s.missing ? 'missing' : gone ? 'gone' : 'story'}
      style={{ transform: `translate(${s.x}px, ${s.y}px)`, width: card.width, height: card.height, '--c': color } as CSSProperties}
      tabIndex={0} role="group" aria-label={`${name}${note ? `, ${note}` : ''}`}
      onFocus={(e) => { if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible')) onFocus(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); onEnter(); } }}
      onClick={(e) => { if (commenting && !(e.target as HTMLElement).closest('button')) onPress(e); }}
    >
      <div className="jc-name"><b><Icon size={11} /></b><span>{name}</span>{state && <i data-state={state}>{state}</i>}{size !== journey.size && <i>{real.label.toLowerCase()}</i>}</div>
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
      {!readOnly && !commenting && (
        <button type="button" className="jc-port" data-port={s.id} aria-label={`Connect ${name} to another screen`} title="Drag to the next screen" onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPort(); } }} />
      )}
    </div>
  );
}

function Missing({ screen: s, naming, readOnly, onNamed, onEdit }: { screen: Screen; naming: boolean; readOnly: boolean; onNamed: () => void; onEdit: (p: Patch) => void }) {
  const [name, setName] = useState(s.missing!), [note, setNote] = useState(s.note ?? '');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setName(s.missing!), [s.missing]);
  useEffect(() => setNote(s.note ?? ''), [s.note]);
  useEffect(() => { if (naming) { input.current?.focus({ preventScroll: true }); input.current?.select(); onNamed(); } }, [naming]);
  const save = () => {
    const missing = name.trim() || s.missing!;
    setName(missing);
    if (missing !== s.missing || note.trim() !== (s.note ?? '')) onEdit({ screens: { [s.id]: { ...s, missing, note: note.trim() || undefined } } });
  };
  /** Leaving the box saves it. The keys go on with the screen, or with the canvas for somebody who uses the mouse. */
  const leave = (el: HTMLElement) => el.closest<HTMLElement>(keyboard.used ? '[data-screen]' : '.jc-canvas')?.focus({ preventScroll: true });
  return (
    <div className="jc-missing">
      <span className="jc-tag">Not built yet</span>
      {readOnly ? <><b>{s.missing}</b><p>{s.note}</p></> : (
        <>
          <input ref={input} data-keep value={name} aria-label="Name of the missing screen" onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(e.currentTarget); } }} />
          <textarea data-keep rows={Math.max(2, Math.ceil(note.length / 24))} value={note} aria-label="What this screen should do" placeholder="What should this screen do?" onChange={(e) => setNote(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); leave(e.currentTarget); } }} />
        </>
      )}
    </div>
  );
}

/* ---------- Tools for the selected thing ---------- */

function CardBar({ journey, screen, at, onOpen, onSize, onPick, onRemove }: { journey: Journey; screen: Screen; at: Point; onOpen?: () => void; onSize: (s: Size) => void; onPick: () => void; onRemove: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(at.x);
  useLayoutEffect(() => { const el = ref.current!, half = el.offsetWidth / 2 + 8; setX(Math.max(half, Math.min(at.x, (el.offsetParent as HTMLElement).clientWidth - half))); }, [at.x]);
  return (
    <div ref={ref} className="jc-bar" data-keep style={{ left: x, top: Math.max(8, at.y - 44) }} onPointerDown={(e) => e.stopPropagation()}>
      {onOpen && <Button tabIndex={-1} icon={<OpenInNewTabIcon size={13} />} onClick={onOpen}>Open story</Button>}
      {screen.missing && <Button tabIndex={-1} onClick={onPick}>Use a story</Button>}
      <label className="jc-select">
        <select tabIndex={-1} value={sizeOf(journey, screen)} aria-label="Screen size" onChange={(e) => onSize(e.target.value as Size)}>
          {(Object.keys(SIZES) as Size[]).map((k) => <option key={k} value={k}>{SIZES[k].label}</option>)}
        </select>
        <ChevronSmallDownIcon size={9} />
      </label>
      <Button tabIndex={-1} icon={<TrashIcon size={13} />} aria-label="Remove from this journey" title="Remove from this journey" onClick={onRemove} />
    </div>
  );
}

function LinkEditor({ link, from, to, at, onSave, onRemove, onClose }: { link: Link; from: string; to: string; at: Point; onSave: (label: string) => void; onRemove: () => void; onClose: () => void }) {
  const [label, setLabel] = useState(link.label ?? '');
  const [taps, setTaps] = useState(() => buttonsOn(link.from));
  // The screen may still be on its way.
  useEffect(() => { if (taps.length) return; const again = setInterval(() => setTaps((t) => (t.length ? t : buttonsOn(link.from))), 300); return () => clearInterval(again); }, [taps.length]);
  const kept = useRef(link.label ?? '');
  const save = (text = label) => { const t = text.trim(); if (t !== kept.current) { kept.current = t; onSave(t); } };
  const latest = useRef(save);
  latest.current = save;
  // Only typing narrows the list: who opens a connection that has a name may want another button.
  const typed = label === (link.label ?? '') ? '' : label.trim().toLowerCase(), others = taps.filter((t) => t !== label.trim() && t.toLowerCase().includes(typed)), show = others.slice(0, 8);
  return (
    <Popover x={at.x - 130} y={at.y + 20} label={`Connection from ${from} to ${to}`} className="jc-link-pop" onClose={() => { latest.current(); onClose(); }}>
      <label className="jc-field">
        <span>What moves people from {from} to {to}?</span>
        <input data-first value={label} placeholder="Add to cart" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); onClose(); } }} />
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
