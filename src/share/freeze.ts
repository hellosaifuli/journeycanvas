/** Makes the file behind a link with a password: a frozen copy of every screen in a journey. Runs in Storybook's own window. */
import { SIZES, screenName, sizeOf } from '../journey';
import type { Journey, Prints, Stories } from '../journey';
import { MAX_SCREENS, checkSize } from './bundle';
import type { Bundle } from './bundle';
import { Files } from './files';
import { freeze } from './screen';

export { freeze };
export type { Frozen } from './screen';

const LANES = 3, DRAW = 45_000, QUIET = 400;

export interface Wish {
  slug: string;
  journey: Journey;
  prints: Prints;
  stories: Stories;
  /** Send the team's comments too. Those that came from a link are there already. */
  comments: boolean;
  /** Where Storybook is. The window's own address if left out. */
  base?: string;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => {
  signal.throwIfAborted();
  const end = () => { clearTimeout(timer); stop(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', end); done(); }, ms);
  signal.addEventListener('abort', end, { once: true });
});

/** Counts what the page is still waiting for, and notes when it last changed. */
interface Watch { doc: Document; asked: number; changed: number }
function watch(win: Window & typeof globalThis, doc: Document): Watch {
  const w: Watch = { doc, asked: 0, changed: Date.now() }, { fetch: ask } = win, { send } = win.XMLHttpRequest.prototype;
  const over = () => { w.asked--; w.changed = Date.now(); };
  win.fetch = (...args) => { w.asked++; const answer = ask.apply(win, args); answer.then(over, over); return answer; };
  win.XMLHttpRequest.prototype.send = function (...args) { w.asked++; this.addEventListener('loadend', over, { once: true }); return send.apply(this, args); };
  new win.MutationObserver(() => { w.changed = Date.now(); }).observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
  return w;
}

/** Waits until Storybook has drawn the story, and says what went wrong if it can't. */
async function drawn(frame: HTMLIFrameElement, name: string, signal: AbortSignal): Promise<Watch> {
  let w: Watch | undefined, full = 0, empty = 0;
  for (const end = Date.now() + DRAW; Date.now() < end; await wait(50, signal)) {
    const win = frame.contentWindow as (Window & typeof globalThis & { __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } } }) | null, doc = frame.contentDocument;
    if (!win || !doc?.body || doc.URL === 'about:blank') continue;
    if (w?.doc !== doc) w = watch(win, doc);
    const { classList } = doc.body, root = doc.getElementById('storybook-root');
    if (classList.contains('sb-show-errordisplay')) {
      const why = doc.getElementById('error-message')?.textContent?.replace(/\u001b\[[\d;]*m/g, '').trim().split('\n')[0].slice(0, 200);
      throw new Error(`"${name}" can't be copied, because its story shows an error${why ? `: ${why}` : '.'}`);
    }
    if (classList.contains('sb-show-nopreview')) throw new Error(`"${name}" can't be copied, because Storybook has no story for it.`);
    if (!classList.contains('sb-show-main')) continue;
    const phase = win.__STORYBOOK_PREVIEW__?.currentRender?.phase, done = !phase || /^(completing|completed|afterEach|finished|played|errored)$/.test(phase);
    if (root && (root.childElementCount || root.shadowRoot || root.textContent?.trim())) {
      full ||= Date.now();
      // A play function that never ends must not hold up the copy.
      if (done || Date.now() - full > 10_000) return w;
    } else if (done && phase) {
      // Dialogs are often drawn beside the root.
      if ([...doc.body.children].some((el) => el !== root && !/^(script|style)$/.test(el.localName) && !/\bsb-|storybook/.test(`${el.className} ${el.id}`) && (el.textContent?.trim() || el.querySelector('img, svg, canvas')) && el.getClientRects().length)) return w;
      empty ||= Date.now();
      if (Date.now() - empty > 2000) throw new Error(`"${name}" can't be copied, because its story draws nothing.`);
    }
  }
  throw new Error(`"${name}" can't be copied, because its story didn't show up within ${DRAW / 1000} seconds.`);
}

/** Waits for pictures, fonts and data, but not for ever: a story about loading never finishes loading. */
async function settled(w: Watch, signal: AbortSignal) {
  const { doc } = w, from = Date.now();
  const calm = () => {
    for (const img of doc.images) if (img.loading === 'lazy') img.loading = 'eager';
    const waited = Date.now() - from;
    return waited > 8000 || (!w.asked && doc.readyState === 'complete' && doc.fonts.status === 'loaded' && [...doc.images].every((i) => i.complete) && (Date.now() - w.changed > QUIET || waited > 3000));
  };
  while (!calm()) await wait(50, signal);
  // Brings fades and slides that a script started to their end. Endless ones can't be finished.
  let moved = false;
  for (const a of doc.getAnimations()) if (!('animationName' in a) && Number.isFinite(a.effect?.getComputedTiming().endTime as number)) try { a.finish(); moved = true; } catch { /* stopped already */ }
  if (moved) { await wait(QUIET, signal); while (!calm()) await wait(50, signal); }
  await Promise.race([Promise.all([...doc.images].map((i) => i.decode().catch(() => {}))), wait(3000, signal)]);
}

export async function makeBundle({ slug, journey: j, prints, stories, comments, base, onProgress, signal }: Wish): Promise<Bundle> {
  // A story that is gone has nothing to copy. Its card says so, as it does here.
  const jobs = [...new Map(j.screens.filter((s) => s.story && stories[s.story]).map((s) => [s.story!, s])).values()], ids = jobs.map((s) => s.story!);
  if (jobs.length > MAX_SCREENS) throw new Error(`A link holds up to ${MAX_SCREENS} screens, and this journey has ${jobs.length}.`);
  checkSize(j);
  const files = new Files(), screens: Bundle['screens'] = {}, assets: Bundle['assets'] = {};
  const stop = new AbortController(), either = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  let done = 0;
  onProgress?.(0, jobs.length);

  const copy = async (s: (typeof jobs)[number]) => {
    const name = screenName(s, stories), { width, height } = SIZES[sizeOf(j, s)], frame = document.createElement('iframe'), focus = document.activeElement as HTMLElement | null;
    // Storybook doesn't listen to a frame that is marked as a picture.
    frame.setAttribute('data-is-storybook-thumbnail', 'true');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.title = name;
    // Full size inside, tiny and see-through outside. It stays within the window, or things that appear when they scroll into view never would.
    frame.style.cssText = `all:initial;position:fixed;left:0;top:0;width:${width}px;height:${height}px;border:0;opacity:0;pointer-events:none;transform-origin:0 0;transform:scale(${40 / Math.max(width, height)});z-index:-1`;
    // A field that takes the focus by itself must not take it from what the person is typing in.
    const giveBack = setInterval(() => { if (document.activeElement === frame) { frame.blur(); if (focus?.isConnected && focus !== document.body) focus.focus({ preventScroll: true }); } }, 50);
    try {
      frame.src = new URL(`iframe.html?id=${encodeURIComponent(s.story!)}&viewMode=story`, base ?? location.href).href;
      document.body.append(frame);
      const w = await drawn(frame, name, either);
      await settled(w, either);
      either.throwIfAborted();
      const frozen = await freeze(w.doc, files).catch((e) => { throw new Error(`"${name}" can't be copied. ${(e as Error).message}`, { cause: e }); });
      either.throwIfAborted();
      screens[s.story!] = frozen.html;
      Object.assign(assets, frozen.assets);
      onProgress?.(++done, jobs.length);
    } finally { clearInterval(giveBack); frame.remove(); }
  };
  const queue = [...jobs];
  try { await Promise.all(Array.from({ length: LANES }, async () => { for (let s = queue.shift(); s; s = queue.shift()) await copy(s); })); } catch (e) { stop.abort(e); throw e; }

  const only = <T>(all: Record<string, T>) => Object.fromEntries(ids.filter((id) => Object.hasOwn(all, id)).map((id) => [id, all[id]]));
  return {
    v: 1, slug, journey: { ...j, comments: comments ? j.comments.filter((c) => !c.link) : [] }, prints: only(prints),
    stories: Object.fromEntries(ids.map((id) => [id, { id, title: stories[id].title, name: stories[id].name }])),
    screens: only(screens), assets,
  };
}
