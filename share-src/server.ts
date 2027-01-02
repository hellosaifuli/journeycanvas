/** Talks to the server about one link: opens it, says who somebody is, and keeps what people said about it up to date. See docs/hosted-links.md. */
import { useSyncExternalStore } from 'react';
import type { Failure, Feedback, Me, Version, Viewed } from 'addon/share/api';
import type { Bundle } from 'addon/share/bundle';
import { unpack } from 'addon/share/pack';

export type Why = 'ask' | 'wrong' | 'again' | 'many' | 'gone' | 'offline' | 'damaged' | 'down';
/** `says` is the server's own sentence for the person, and `code` its name for what went wrong. */
export class Trouble extends Error { constructor(public why: Why, public says?: string, public code?: string) { super(why); } }

export const id = /^\/s\/([\w-]{1,64})\/?$/.exec(location.pathname)?.[1];

/* ---------- What the browser keeps ---------- */

/** One value that is also there in a private window, until the page is closed. */
function kept(box: () => Storage, key: string) {
  let here: string | undefined;
  return {
    get: () => { try { return box().getItem(key) ?? here; } catch { return here; } },
    set: (to?: string) => { here = to; try { if (to) box().setItem(key, to); else box().removeItem(key); } catch { /* private window */ } },
  };
}
/** In this tab only, so a reload doesn't ask again. The password itself isn't kept. */
export const pass = kept(() => sessionStorage, `journey-canvas/pass/${id}`);
/** Who somebody is on this link. A teammate gets a key for this tab from the account page, and that one goes first. */
const GUEST = `journey-canvas/guest/${id}`, teammate = kept(() => sessionStorage, GUEST), client = kept(() => localStorage, GUEST);
const guest = { get: () => teammate.get() ?? client.get(), drop: () => (teammate.get() ? teammate : client).set() };

/* ---------- What the page knows ---------- */

interface State { feedback?: Feedback; me: Me | null; /** The version that is open. */ version: number; newer: boolean; /** Whether the older versions can be seen. */ history: boolean; /** The password is asked for again, while the page waits behind it. */ locked: boolean }
let state: State = { me: null, version: 0, newer: false, history: false, locked: false };
const watching = new Set<() => void>();
const change = (part: Partial<State>) => { state = { ...state, ...part }; watching.forEach((f) => f()); };
export const now = () => state;
export const useServer = () => useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, now);

/** Most answers say nothing new, and then nothing is drawn again. */
const hear = (f: Feedback) => { if (JSON.stringify(f) !== JSON.stringify(state.feedback)) change({ feedback: f, newer: state.newer || f.version > state.version }); };

/* ---------- Calls ---------- */

const get = (...of: Parameters<typeof window.fetch>) => window.fetch(...of).catch(() => { throw new Trouble('offline'); });

async function post<T>(what: string, body: object): Promise<T> {
  if (!id) throw new Trouble('gone');
  const r = await get(`/api/view/${id}${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const said = await r.json().catch(() => undefined);
  if (r.ok && said) return said;
  const { error, message } = (said ?? {}) as Partial<Failure>;
  throw new Trouble(r.status === 401 ? 'ask' : r.status === 429 ? 'many' : error === 'gone' ? 'gone' : 'down', message, error);
}

/** Gets in with a password, or with what this browser still has. A link without a password opens by itself. */
export async function enter(password?: string): Promise<Viewed> {
  const old = password ? undefined : pass.get(), who = guest.get();
  try {
    const seen = await post<Viewed>('', { ...(password && { password }), ...(old && { pass: old }), ...(who && { guest: who }) });
    // A teammate's key works for 12 hours. Whoever had a name here before gets that one back.
    if (who && !seen.me) { guest.drop(); if (guest.get()) return enter(password); }
    pass.set(seen.pass);
    change({ me: seen.me, history: seen.history, locked: false });
    if (state.version) hear(seen.feedback);
    return seen;
  } catch (e) {
    if (!(e instanceof Trouble) || e.why !== 'ask') throw e;
    pass.set();
    if (teammate.get()) { teammate.set(); return enter(password); }
    throw new Trouble(password ? 'wrong' : old ? 'again' : 'ask');
  }
}

async function bundleAt(address: () => Promise<string>, again = true): Promise<Bundle> {
  const file = await get(await address(), { credentials: 'omit' });
  // The address of a file works for a minute, and a team can put up a new copy in between. So ask once more.
  if (!file.ok) { if (again) return bundleAt(address, false); throw new Trouble('down'); }
  const bytes = await file.blob().catch(() => { throw new Trouble('offline'); });
  try { return await unpack(bytes); } catch { throw new Trouble('damaged'); }
}

/** Opens the link. Until the password is right, the server doesn't say anything about it. */
export async function open(password?: string): Promise<Bundle> {
  let seen: Viewed | undefined = await enter(password), last = seen;
  const b = await bundleAt(async () => { last = seen ?? await enter(); seen = undefined; return last.file; });
  change({ version: last.version, newer: false, feedback: last.feedback });
  return b;
}

/** The pass ended, or the password is a new one. What was being written waits behind the password. */
let renewing: Promise<unknown> | undefined;
const renew = () => (renewing ??= enter().catch((e) => { if (e.why === 'ask' || e.why === 'again') change({ locked: true }); throw e; }).finally(() => { renewing = undefined; }));
async function call<T>(what: string, more: object = {}): Promise<T> {
  const send = () => post<T>(what, { pass: pass.get(), guest: guest.get(), ...more });
  try { return await send(); } catch (e) {
    if (!(e instanceof Trouble) || e.why !== 'ask') throw e;
    await renew();
    return send();
  }
}

/* ---------- What people say ---------- */

/** One after another. Each answer holds everything, so the last one is right. `turns` goes up when one starts and when it ends. */
let line: Promise<unknown> = Promise.resolve(), turns = 0, name = '';
/** The name goes along with the first thing that somebody writes. */
export const sign = (to: string) => { name = to.trim(); };
function write(what: string, body: () => object): Promise<Feedback & { comment?: string }> {
  const run = async () => {
    turns++;
    try {
      if (!state.me) {
        const made = await call<{ guest: string; me: Me }>('/name', { name });
        client.set(made.guest);
        change({ me: made.me });
      }
      const said = await call<Feedback & { comment?: string }>(what, body()), { comment, ...feedback } = said;
      hear(feedback);
      return said;
    } catch (e) {
      if (e instanceof Trouble && e.code === 'no_name') { guest.drop(); change({ me: null }); }
      // Somebody removed what this was about, for example.
      if (e instanceof Trouble && e.code) setTimeout(ask);
      throw e;
    } finally { turns++; }
  };
  const mine = line.then(run);
  line = mine.catch(() => {});
  return mine;
}
export const comment = (c: { screen: string; x: number; y: number; scroll?: number; text: string }) => write('/comment', () => ({ version: state.version, screen: c.screen, x: c.x, y: c.y, scroll: c.scroll, text: c.text }));
export const reply = (to: string, text: string) => write('/reply', () => ({ comment: to, text }));
export const turn = (which: string, done: boolean) => write('/turn', () => ({ comment: which, done }));
export const remove = (which: string) => write('/remove', () => ({ comment: which }));
export const approve = () => write('/approve', () => ({ version: state.version })).catch((e) => { if (e.code === 'changed') change({ newer: true }); throw e; });
export const unapprove = () => write('/unapprove', () => ({}));

let asked = 0;
async function ask() {
  if (state.locked) return;
  asked = Date.now();
  const from = turns;
  // While somebody writes, that answer is the newer one. And when this can't be reached, the next one may.
  try { const f = await call<Feedback>('/feedback'); if (from === turns) hear(f); } catch { /* next time */ }
}
/** New things show without a reload: every 20 seconds, and at once for somebody who comes back to the page. Nothing is asked while nobody looks. */
export function listen() {
  let timer = 0;
  const back = () => { if (!document.hidden && Date.now() - asked > 3000) void ask(); };
  const turned = () => { clearInterval(timer); if (!document.hidden) { timer = window.setInterval(ask, 20_000); back(); } };
  asked = Date.now();
  document.addEventListener('visibilitychange', turned);
  window.addEventListener('focus', back);
  turned();
}

/* ---------- Older versions ---------- */

export const versions = () => call<{ versions: Version[] }>('/versions').then((r) => r.versions);

/** The ones looked at last. Each can be 80 MB, so only a few stay. */
const bundles = new Map<number, Promise<Bundle>>();
export function bundleOf(n: number): Promise<Bundle> {
  const found = bundles.get(n) ?? bundleAt(() => call<{ file: string }>('/version', { n }).then((r) => r.file));
  bundles.delete(n);
  bundles.set(n, found);
  found.catch(() => { if (bundles.get(n) === found) bundles.delete(n); });
  for (const old of [...bundles.keys()].slice(0, -3)) bundles.delete(old);
  return found;
}
export const keepBundle = (n: number, b: Bundle) => { bundles.set(n, Promise.resolve(b)); };
