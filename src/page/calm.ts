/**
 * Keeps the keyboard where the person is. A story may focus itself: a drawer, a search field, a play function that types. In a frame that takes
 * the keyboard away from the canvas, or from the comment somebody is writing.
 *
 * A frame can't be stopped from the outside: `inert` and `tabindex` don't hold back a script inside. Giving the focus back afterwards isn't enough
 * either, because boxes save when they are left, and a play function that types would lose what it types into. So the story only believes that it has
 * the focus: `focus()`, `blur()` and `activeElement` work among its own elements, and the browser's own focus stays here.
 */
type Win = Window & typeof globalThis;

const FOCUSABLE = 'a[href], area[href], button, input:not([type=hidden]), select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable]:not([contenteditable=false])';

/** Returns what ends it, so that the story has the real focus from then on. */
function pretend(win: Win): () => void {
  const doc = win.document, real = Object.getOwnPropertyDescriptor(win.Document.prototype, 'activeElement')!;
  let on: HTMLElement | undefined, over = false;
  const tell = (el: Element, type: string, other?: Element) => el.dispatchEvent(new win.FocusEvent(type, { bubbles: type.length > 5, composed: true, relatedTarget: other }));
  const turn = (to?: HTMLElement) => {
    const was = on?.isConnected ? on : undefined;
    if (was === to) return;
    on = to;
    if (was) { tell(was, 'blur', to); tell(was, 'focusout', to); }
    if (to && on === to) { tell(to, 'focus', was); tell(to, 'focusin', was); }
  };
  for (const proto of [win.HTMLElement.prototype, win.SVGElement.prototype] as HTMLElement[]) {
    const { focus, blur } = proto;
    proto.focus = function (this: HTMLElement, how) {
      if (over || this.ownerDocument !== doc) focus.call(this, how);
      else if (this.matches(FOCUSABLE) && !this.matches(':disabled') && (this.checkVisibility?.({ visibilityProperty: true }) ?? true)) turn(this);
    };
    proto.blur = function (this: HTMLElement) { if (over) blur.call(this); else if (on === this) turn(); };
  }
  Object.defineProperty(win.Document.prototype, 'activeElement', {
    ...real,
    get(this: Document) {
      if (over || this !== doc || !on?.isConnected) return real.get!.call(this);
      let el: Element = on;
      for (let root = el.getRootNode(); root !== doc && (root as ShadowRoot).host; root = el.getRootNode()) el = (root as ShadowRoot).host;
      return el;
    },
  });
  return () => { if (over) return; over = true; if (on?.isConnected) on.focus({ preventScroll: true }); };
}

/** The frames that may not have the keyboard now, and what lets them. */
const held = new Map<Element, (() => unknown) | undefined>();

/** Frames whose document is still on its way. Storybook needs far longer to draw a story than the few milliseconds between two looks. */
const coming = new Map<HTMLIFrameElement, { not?: Document; until: number; act: (win: Win) => void }>();
let timer = 0;
const look = () => {
  for (const [frame, { not, until, act }] of coming) {
    const doc = frame.contentDocument;
    if (doc && doc !== not && doc.URL !== 'about:blank') { coming.delete(frame); act(doc.defaultView as Win); } else if (Date.now() > until) coming.delete(frame);
  }
  if (!coming.size) { clearInterval(timer); timer = 0; }
};

/**
 * Holds a frame back from the keyboard, until the answer is called. With `enter`, somebody can press in it or come in with Tab, and from then on it is theirs, unless `enter` answers false.
 */
export function calm(frame: HTMLIFrameElement, enter?: () => unknown): () => void {
  let stopped = false;
  const wait = (not?: Document) => {
    if (stopped) return;
    coming.set(frame, { not, until: Date.now() + 20_000, act });
    timer ||= window.setInterval(look, 8);
  };
  const act = (win: Win) => {
    const end = pretend(win);
    // Vite loads the page in a frame again after some changes to the code.
    win.addEventListener('pagehide', () => { if (held.has(frame)) wait(win.document); });
    if (!enter) return;
    const let_ = () => { if (!held.has(frame) || enter() === false) return; held.delete(frame); end(); };
    held.set(frame, let_);
    win.addEventListener('pointerdown', let_, true);
  };
  held.set(frame, undefined);
  wait();
  return () => { stopped = true; held.delete(frame); coming.delete(frame); };
}

/* What a script can't be kept from, such as showModal(), still takes the real focus. That one is given back at once, before the next key. */
if (typeof window !== 'undefined') {
  let left: HTMLElement | undefined, tab = false;
  window.addEventListener('focusout', (e) => { left = e.target as HTMLElement; setTimeout(() => { left = undefined; }); }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') { tab = true; setTimeout(() => { tab = false; }); } }, true);
  window.addEventListener('blur', () => {
    const was = left, frame = document.activeElement as HTMLElement | null;
    if (!frame || !held.has(frame)) return;
    const enter = held.get(frame);
    if (tab && enter) return void setTimeout(enter);
    const back = () => { if (document.activeElement !== frame) return; if (was?.isConnected) was.focus({ preventScroll: true }); else { frame.blur(); window.focus(); } };
    queueMicrotask(back);
    setTimeout(back);
  });
}
