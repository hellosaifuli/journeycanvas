/** What can be pressed on a screen, and what it is called. The canvas offers these names for a connection, and Play finds the connection back with them. */

const CONTROLS = 'button, a[href], summary, input:is([type=submit],[type=button],[type=reset],[type=image]), [role=button], [role=link], [role=tab], [role^=menuitem], [role=option]';
const ROWS = 'tr, li, [role=row]';
const FIELDS = 'label, input, select, textarea, [role=combobox]';
const DIALOGS = 'dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]';
const TOP = 'nav, [role=navigation], [role=banner], [role=menubar], [role=menu], header:not(:is(main, article, section, form) header)';
const STORYBOOK = '.sb-wrapper, .sb-errordisplay, [id^="sb-"], [id^="storybook-"]:not(#storybook-root), vite-error-overlay';
const LONG = 40, MOST = 300;

const cleanText = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Names are the same when only the spaces or the capitals differ. */
const plain = (t: string) => t.replace(/\s+/g, '').toLowerCase();
const says = (t: string) => (t.match(/[\p{L}\p{N}]/gu)?.length ?? 0) > 1;
const styleOf = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);

/** The texts in an element, apart where a person sees them apart: "Order 1043", "Donut" and "Paid" in the cells of a row. A word can be hidden, or be the name of an icon. It only counts with `hidden`. */
function textsIn(el: Element, hidden = false): string[] {
  const out: string[] = [], walk = el.ownerDocument.createTreeWalker(el, 5 /* elements and texts */);
  let last: Element | undefined;
  for (let n = walk.nextNode(), i = 0; n && i < 400; n = walk.nextNode(), i++) {
    if (n.nodeType === 1) { if (/^(br|hr|img|svg)$/i.test(n.nodeName)) last = undefined; continue; }
    let box = n.parentElement!;
    const secret = box.closest('style, script, [aria-hidden=true]');
    if ((secret && secret !== el && el.contains(secret) && !(hidden && secret.ariaHidden)) || (!hidden && box.checkVisibility?.() === false)) continue;
    while (box !== el && styleOf(box).display === 'inline') box = box.parentElement!;
    if (box === last) out[out.length - 1] += n.nodeValue; else out.push(n.nodeValue!);
    last = box;
  }
  return out.map(cleanText).filter(Boolean);
}

/** Every name a pressable thing goes by. The first one is what the canvas offers: all of a button, but only the first part of a row or a card. */
function namesOf(el: Element, control: boolean): string[] {
  const parts = textsIn(el), text = parts.join(' '), label = cleanText(el.getAttribute('aria-label')), short = parts.find((t) => says(t) && t.length <= LONG);
  const value = el.matches('input, button') ? cleanText((el as HTMLInputElement).value) : '', other = cleanText(el.getAttribute('title')) || cleanText(el.querySelector('img[alt]')?.getAttribute('alt'));
  const best = control && says(text) && text.length <= LONG ? text : control && !says(text) ? label || text || value || other : short ?? label;
  return [best, text, label, value, other, textsIn(el, true).join(' '), ...parts].filter(Boolean);
}

/** React keeps what an element does beside it. For another library there is no telling. */
const acts = (el: Element) => { const key = Object.keys(el).find((k) => k.startsWith('__reactProps$')); return key ? !!(el as any)[key]?.onClick : undefined; };
const points = (el: Element) => styleOf(el).cursor === 'pointer';
/** A row or a box that only a script makes pressable. */
const isBox = (el: Element) => {
  const does = acts(el);
  if (does && el.matches(ROWS)) return true;
  return does !== false && points(el) && (does || !el.parentElement || !points(el.parentElement));
};

function isSeen(el: Element) {
  if (el.matches(':disabled, [aria-disabled=true], [inert] *') || !(el.checkVisibility?.({ visibilityProperty: true }) ?? true)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.right > 0 && r.left < el.ownerDocument.defaultView!.innerWidth) return true;
  // Beside the window: something that is folded away, unless it can be scrolled to.
  for (let up = el.parentElement; up; up = up.parentElement) if (up.scrollWidth > up.clientWidth + 1 && /auto|scroll/.test(styleOf(up).overflowX)) return true;
  return false;
}

/** Everything on the page that can be pressed, and whether it is a real control. */
function things(doc: Document): [el: Element, control: boolean][] {
  const boxes = [...doc.body.querySelectorAll('*')].slice(0, 6000).filter((el) => !el.closest(`${CONTROLS}, ${FIELDS}, svg`) && isBox(el));
  return [...[...doc.body.querySelectorAll(CONTROLS)].map((el): [Element, boolean] => [el, true]), ...boxes.map((el): [Element, boolean] => [el, false])].filter(([el]) => !el.closest(STORYBOOK) && isSeen(el));
}

/** The names of what can be pressed: in what lies open over the page first, then in the page, and the bars around it at the end. */
export function pressable(doc: Document): string[] {
  const root = doc.getElementById('storybook-root'), dialogs = [...doc.querySelectorAll(DIALOGS)];
  const found: { name: string; at: number }[] = [];
  for (const [el, control] of things(doc)) {
    const name = namesOf(el, control)[0];
    if (!name || name.length > LONG) continue;
    const dialog = dialogs.findLastIndex((d) => d.contains(el));
    // Of two dialogs the last one is on top. What hangs in the body without being one is a menu, or a drawer that doesn't say so.
    const place = dialog >= 0 ? dialogs.length - 1 - dialog : dialogs.length + (root && !root.contains(el) ? 0 : el.closest(TOP) ? 2 : 1);
    found.push({ name, at: place * 2 + (control ? 0 : 1) });
  }
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.name))].slice(0, MOST);
}

/** The words in a name, without its capitals and punctuation. */
const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** "Cart" is the name of the screen "Cart", and of "Cart, empty". */
const isCalled = (name: string, screen: string) => { const n = words(name).join(''); return !!n && [screen, screen.replace(/,[^,]*$/, '')].some((s) => words(s).join('') === n); };
/** All words of the one are in the other, in the same order. Small words alone don't say enough. */
function alike(a: string, b: string) {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
  let at = 0;
  for (const w of long) if (w === short[at]) at++;
  return at === short.length && short.some((w) => /\p{L}{3}/u.test(w));
}

const withText = <L extends { label?: string }>(names: string[], links: L[]) => { const all = new Set(names.map(plain)); return links.filter((l) => l.label && all.has(plain(l.label))); };

/**
 * The connections that something with these names leads along: the ones with exactly its text, or else the ones without a text to a screen that is called the same.
 * People also type a name as they remember it, "Harbour Jazz Night" for "Jazz Night". That counts when there is only one connection it can be.
 */
export function follows<L extends { label?: string }>(names: string[], links: L[], screenOf: (l: L) => string): L[] {
  const exact = withText(names, links);
  if (exact.length) return exact;
  const there = links.filter((l) => !l.label && names.some((n) => isCalled(n, screenOf(l))));
  if (there.length) return there;
  const near = links.filter((l) => l.label && names.some((n) => alike(n, l.label!)));
  return near.length === 1 ? near : [];
}

/**
 * What somebody pressed: the names it goes by, and the connections it leads along. A control inside a row counts for itself, and not for the row.
 * Nothing when it isn't something to press.
 */
export function pressed<L extends { label?: string }>(target: Element, links: L[], screenOf: (l: L) => string): { el: Element; name: string; links: L[] } | undefined {
  const hit = (el: Element, names: string[]) => {
    const found = follows(names, links, screenOf);
    // "Cart" isn't the button for "Add to cart" when that one is on the screen too.
    const taken = !!found[0]?.label && !withText(names, found).length && things(el.ownerDocument).some(([o, control]) => withText(namesOf(o, control), found).length);
    return { el, name: names[0] ?? '', links: taken ? [] : found };
  };
  const control = target.closest(CONTROLS);
  if (control) return hit(control, namesOf(control, true));
  if (target.closest(FIELDS)) return;
  let first: { el: Element; names: string[] } | undefined;
  for (let el: Element | null = target; el && el !== el.ownerDocument.body; el = el.parentElement) {
    const box = isBox(el);
    if (!box && !el.matches(ROWS)) continue;
    const names = namesOf(el, false), found = withText(names, links);
    if (found.length) return { el, name: names[0], links: found };
    if (box && points(el)) first ??= { el, names };
  }
  return first && hit(first.el, first.names);
}

/** The dialog or menu that lies open over the page, if there is one. */
export function openOver(doc: Document): Element | undefined {
  const root = doc.getElementById('storybook-root'), menus = [...doc.querySelectorAll('[role=menu], [role=listbox]')].filter((el) => root && !root.contains(el));
  return [...doc.querySelectorAll(DIALOGS), ...menus, ...doc.querySelectorAll('[aria-haspopup][aria-expanded=true], [role=combobox][aria-expanded=true]')].filter((el) => el.checkVisibility?.({ visibilityProperty: true }) ?? true).at(-1);
}
