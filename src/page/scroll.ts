/** What is scrolled inside a screen, so that a comment stays with the thing it is about. Many apps scroll a box inside the page, and not the page itself. */
import type { Pin } from './Canvas';

/** Takes the next press in a page for a comment. The page can still be scrolled, and nothing in it hears of the press. */
export function pressFor(doc: Document, wanted: () => ((x: number, y: number) => void) | undefined) {
  let down: PointerEvent | undefined, ours = false, placed = false, over = 0;
  const hush = (e: Event) => { if (!ours && !wanted()) return; e.stopImmediatePropagation(); if (e.cancelable && (placed || !e.type.startsWith('touch'))) e.preventDefault(); };
  const on = (type: string, act: (e: any) => void) => doc.defaultView!.addEventListener(type, act, { capture: true, passive: type === 'touchstart' });
  on('pointerdown', (e: PointerEvent) => { clearTimeout(over); ours = !!wanted(); placed = false; down = ours && e.isPrimary && !e.button ? e : undefined; if (ours) e.stopImmediatePropagation(); });
  // On the way up, because a finger that moves is scrolling, and because a button that is switched off never gets a click.
  on('pointerup', (e: PointerEvent) => {
    if (ours) e.stopImmediatePropagation();
    const place = wanted(), view = doc.defaultView!;
    if (place && down && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 8) { placed = true; place(e.clientX / view.innerWidth, e.clientY / view.innerHeight); }
    down = undefined;
    // The click of this press is still to come. After a finger it would land on the panel that opens here, so the end of the touch is stopped too.
    over = window.setTimeout(() => { ours = false; }, 500);
  });
  on('pointercancel', () => { down = undefined; });
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend']) on(type, hush);
}

/** What scrolls under a spot, the innermost first. The spot is in pixels from the top left of the frame. */
export function scrollersAt(doc: Document, x: number, y: number, anyway = false): Element[] {
  const found: Element[] = [], page = doc.scrollingElement, look = doc.defaultView!;
  let el: Element | null | undefined = doc.elementFromPoint(x, y), stuck = 0;
  for (let hit; el?.shadowRoot && (hit = el.shadowRoot.elementFromPoint(x, y)) && hit !== el;) el = hit;
  for (; el && el !== page; el = el.parentElement ?? (el.getRootNode() as ShadowRoot).host) {
    const { position, overflowY } = look.getComputedStyle(el);
    if (/auto|scroll|overlay/.test(overflowY) && el.scrollHeight > el.clientHeight + 1 && !(stuck && stuck--)) found.push(el);
    // A bar or a button that is fixed to the window stays where it is.
    if (position === 'fixed' && !anyway) return found;
    if (position === 'sticky' && !anyway) stuck++;
  }
  if (page && page.scrollHeight > page.clientHeight + 1 && !stuck) found.push(page);
  return found;
}

export const scrolled = (all: Element[]) => all.reduce((sum, el) => sum + el.scrollTop, 0);

/** How far the page is scrolled under a pin. A comment keeps it next to its place in the window, so an older version still shows the pin where it did. */
export const scrollAt = (doc: Document | null | undefined, x: number, y: number) => {
  const view = doc?.defaultView;
  return (view && Math.round(scrolled(scrollersAt(doc, x * view.innerWidth, y * view.innerHeight)))) || undefined;
};

/** The same scrollers for as long as the page has them: after scrolling something else can lie under the spot where the pin was put. */
const known = new WeakMap<Document, Map<string, Element[]>>();
export function scrollersOf(doc: Document, { x, y, scroll = 0 }: Pin): Element[] {
  const view = doc.defaultView!, key = `${x} ${y} ${scroll}`, all = known.get(doc) ?? new Map<string, Element[]>();
  known.set(doc, all);
  const had = all.get(key);
  if (had?.length && had.every((el) => el.isConnected)) return had;
  const look = (anyway: boolean) => scrollersAt(doc, x * view.innerWidth, y * view.innerHeight, anyway);
  let found = look(false);
  // Now a fixed bar can lie where the page was when the comment was made.
  if (!found.length && scroll) found = look(true);
  all.set(key, found);
  return found;
}

/** Scrolls to where the page was when the comment was made. Answers what puts it back, or nothing while the page isn't that long yet. With `anyway` it goes as far as it can. */
export function scrollTo(all: Element[], scroll: number, anyway = false): (() => void) | undefined {
  const was = all.map((el) => el.scrollTop), back = () => all.forEach((el, i) => el.scrollTo({ top: was[i], behavior: 'instant' }));
  let left = scroll;
  for (const el of all) { el.scrollTo({ top: left, behavior: 'instant' }); left -= el.scrollTop; }
  if (left < 2 || anyway) return back;
  back();
}
