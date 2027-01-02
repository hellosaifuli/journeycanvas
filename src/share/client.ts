/** Talks to the server that keeps links with a password. Nothing here runs until somebody presses Sign in, or has signed in before. */
import type { Journey, Prints, Stories } from '../journey';
import { SERVICE } from './api';
import type { Account, Failure, Feedback, Polled, SharedLink, Started } from './api';
import type { Known } from './clients';
import { makeBundle } from './freeze';
import { pack } from './pack';

/** What went wrong, with a sentence for the person. `cancelled` needs no sentence: they did it themselves. */
export class Refused extends Error implements Failure {
  constructor(public error: string, message: string) { super(message); this.name = 'Refused'; }
}

const KEY = 'journey-canvas/token';
export const FREE_DAYS = 30;
const QUICK = 15_000, SLOW = 5 * 60_000;
/** For a browser that keeps nothing, such as a private window: signed in until the page reloads. */
let kept = '';
const token = () => { try { return localStorage.getItem(KEY) ?? kept; } catch { return kept; } };
const keep = (t: string) => { kept = t; try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private window */ } };
export const signedIn = () => !!token();

/** Tells the rest of the page that somebody signed in or out here, or that their links changed. */
const watching = new Set<() => void>();
export const watch = (tell: () => void) => { watching.add(tell); return () => { watching.delete(tell); }; };
const changed = () => { for (const tell of watching) tell(); };

/** Runs one request with a time limit. Covers the body too, which can also hang. */
async function within<T>(ms: number, outer: AbortSignal | undefined, act: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const cancelled = () => new Refused('cancelled', '');
  if (outer?.aborted) throw cancelled();
  const stop = new AbortController(), end = () => stop.abort();
  let late = false;
  const clock = setTimeout(() => { late = true; end(); }, ms);
  outer?.addEventListener('abort', end);
  try { return await act(stop.signal); } catch (e) {
    if (outer?.aborted) throw cancelled();
    if (e instanceof Refused) throw e;
    throw late ? new Refused('timeout', 'That took too long. Try again.') : new Refused('offline', 'Can’t reach Journey Canvas. Check your connection.');
  } finally { clearTimeout(clock); outer?.removeEventListener('abort', end); }
}

async function call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, { body, signal, open }: { body?: object; signal?: AbortSignal; open?: boolean } = {}): Promise<T> {
  const mine = open ? '' : token();
  if (!open && !mine) throw new Refused('signed_out', 'Sign in again.');
  const service = String((globalThis as any).JOURNEY_CANVAS_SERVICE ?? SERVICE).replace(/\/+$/, '');
  return within(QUICK, signal, async (stop) => {
    const r = await fetch(`${service}/api${path}`, {
      method, signal: stop, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(mine && { Authorization: `Bearer ${mine}` }) }, body: body && JSON.stringify(body),
    });
    const text = await r.text();
    let said: any;
    try { said = JSON.parse(text); } catch { /* not from our server, such as a hotel's sign-in page */ }
    if (r.ok && said && typeof said === 'object') return said as T;
    if (r.status === 401 && mine) {
      // Somebody can have signed in again in another window meanwhile.
      if (token() === mine) keep('');
      throw new Refused('signed_out', 'Sign in again.');
    }
    throw new Refused(typeof said?.error === 'string' ? said.error : 'bad_answer', typeof said?.message === 'string' && said.message ? said.message : 'Something went wrong. Try again.');
  });
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((done) => {
  const end = () => { clearTimeout(t); signal?.removeEventListener('abort', end); done(); };
  const t = setTimeout(end, ms);
  signal?.addEventListener('abort', end);
});
const isWeb = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//i.test(url);

/** What the panel shows while it waits. `url` is for a browser that blocked the tab. */
export interface Asking { code: string; url?: string }

/** Call this straight from the press: a browser only lets a press open a tab, so the tab opens empty and gets its address a moment later. */
export async function signIn({ onCode, signal }: { onCode: (a: Asking) => void; signal?: AbortSignal }): Promise<Account> {
  const tab = globalThis.open?.('about:blank', '_blank') ?? null;
  // The same as noopener, which would leave us without a way to give the tab its address.
  if (tab) tab.opener = null;
  let started: Started;
  try {
    started = await call<Started>('POST', '/connect/start', { signal, open: true });
    if (!isWeb(started.url)) throw new Refused('bad_answer', 'Something went wrong. Try again.');
  } catch (e) { tab?.close(); throw e; }
  tab?.location.replace(started.url);
  onCode({ code: started.code, url: started.url });
  for (const end = Date.now() + started.expiresIn * 1000; Date.now() < end;) {
    await wait((started.every || 3) * 1000, signal);
    let answer: Polled;
    try { answer = await call<Polled>('POST', '/connect/poll', { body: { device: started.device }, signal, open: true }); } catch (e) {
      // One lost answer is no reason to start over.
      if (['offline', 'timeout', 'bad_answer'].includes((e as Refused).error)) continue;
      throw e;
    }
    if (answer.status === 'done') { keep(answer.token); changed(); return { user: answer.user, team: answer.team }; }
  }
  throw new Refused('code_gone', 'The code ran out. Sign in again.');
}

export async function signOut() {
  // Signed out here at once, also when the server can't be reached.
  const gone = call('POST', '/signout').catch(() => {});
  keep('');
  changed();
  await gone;
}

export const me = (signal?: AbortSignal) => call<Account>('GET', '/me', { signal });
export const shares = async (signal?: AbortSignal) => (await call<{ shares: SharedLink[] }>('GET', '/shares', { signal })).shares;
export const setPassword = async (id: string, password: string, signal?: AbortSignal) => { await call('POST', `/shares/${encodeURIComponent(id)}/password`, { body: { password }, signal }); };
export const remove = async (id: string, signal?: AbortSignal) => { await call('DELETE', `/shares/${encodeURIComponent(id)}`, { signal }); changed(); };

const heard = (f: Feedback) => { if (![f.comments, f.removed, f.approvals].every(Array.isArray)) throw new Refused('bad_answer', 'Something went wrong. Try again.'); return f; };
/** Sends what happened here to the comments of a link, and gets everything that was said there. In the Team plan. */
export const sync = async (id: string, comments: Known[], signal?: AbortSignal) => heard(await call<Feedback>('POST', `/shares/${encodeURIComponent(id)}/sync`, { body: { comments }, signal }));
/** Resolves a comment on the link, or opens it again. */
export const turn = async (id: string, comment: string, done: boolean, signal?: AbortSignal) => heard(await call<Feedback>('POST', `/shares/${encodeURIComponent(id)}/turn`, { body: { comment, done }, signal }));

/** How far it is. Without numbers the copies are on their way to the server. */
export interface Progress { done?: number; of?: number }
export interface ToShare { /** Asked for only when a new link is made, because that is when a project gets its id. */ project: () => Promise<string>; slug: string; journey: Journey; prints: Prints; stories: Stories; comments: boolean; onProgress: (p: Progress) => void; signal?: AbortSignal }

/** Copies every screen and puts the copies online: a new link, or new copies behind a link that is there. Without the Team plan a new link has no password, and is online for 30 days. */
export async function publish({ project, onProgress, signal, ...what }: ToShare, to: { password?: string } | SharedLink): Promise<SharedLink> {
  const { slug, journey } = what;
  let file: Blob, screens: number;
  try {
    const bundle = await makeBundle({ ...what, signal, onProgress: (done, of) => onProgress({ done, of }) });
    screens = Object.keys(bundle.screens).length;
    if (!screens) throw new Error('This journey has no screens to copy yet.');
    file = await pack(bundle);
  } catch (e) {
    if (signal?.aborted) throw new Refused('cancelled', '');
    throw new Refused('copy', e instanceof Error && e.message ? e.message : 'The screens can’t be copied.');
  }
  if (signal?.aborted) throw new Refused('cancelled', '');
  onProgress({});
  const old = 'id' in to ? to : undefined;
  let home = old?.project ?? '';
  if (!old) try { home = await project(); } catch (e) { throw new Refused('project', e instanceof Error ? e.message : String(e)); }
  const about = { name: journey.name, screens, bytes: file.size };
  const made = old
    ? { id: old.id, ...await call<{ upload: { url: string } }>('POST', `/shares/${encodeURIComponent(old.id)}/update`, { body: about, signal }) }
    : await call<{ id: string; upload: { url: string } }>('POST', '/shares', { body: { ...about, project: home, slug, ...to }, signal });
  try {
    await within(SLOW, signal, async (stop) => {
      // The address is the permission, so the token stays out of it.
      const r = await fetch(made.upload.url, { method: 'PUT', body: file, signal: stop, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/gzip' } });
      if (!r.ok) throw new Refused('upload', 'The screens didn’t arrive. Try again.');
    });
    const { id, url } = await call<{ id: string; url: string }>('POST', `/shares/${encodeURIComponent(made.id)}/done`, { signal });
    const now = new Date().toISOString(), password = !old && !!(to as { password?: string }).password;
    changed();
    return { project: home, slug, views: 0, createdAt: now, password, until: password ? undefined : new Date(Date.now() + FREE_DAYS * 86_400_000).toISOString(), ...old, online: true, version: (old?.version ?? 0) + 1, ...about, id, url, updatedAt: now };
  } catch (e) {
    // Leaves no half link behind. After an update the old copies simply stay.
    if (!old) void remove(made.id).catch(() => {});
    throw e;
  }
}

/** 256 short words, so that one random byte picks one without favouring any. */
export const WORDS = `
acorn agave alder amber apple apron arrow aspen atlas azure badge bagel baker balmy bamboo banjo barn basil basin beach
bean berry birch bison blaze bloom blue board boat bonus book brass bread breeze brick bridge brook broom brown brush
cabin cable cactus camel camp candy canoe canvas cargo carol carrot castle cedar chalk charm cherry chess cider cinema circle
citrus clay clever cloud clover coast cobalt cocoa comet copper coral cosmic cotton cove crane crayon creek crisp crown cumin
daily daisy dance dawn delta denim desk dingo dome dove dream drift drum dune eagle early earth echo elder elm
ember fable falcon fancy fern fiddle field finch fjord flame flint flora flute foam forest fossil fox fresh frost fruit
galaxy garden garlic gecko ginger glade glass globe gold grape grass green grove guitar gull harbor hazel heron hill honey
hotel igloo indigo iris island ivory ivy jade jazz jelly jolly juniper kayak kettle kite koala ladder lagoon lake lantern
lark laurel lava leaf lemon lilac lily lime linen lion lotus lunar lynx magnet mango maple marble meadow melon mint
mirror misty mocha moon moss mural nectar nest noble north nova nutmeg oak oasis ocean olive onyx opal orange orbit
orchid otter oxide paint palm panda paper papaya parade peach pearl pebble pecan pepper piano pilot pine pixel planet
plum polar pond poppy prism puffin quartz quilt radio rain raven reef ribbon river robin rocket rose ruby saddle sage
sail salsa sand satin scarf seal shell silk silver sky snow spruce stone storm sugar tulip violet
`.trim().split(/\s+/);

/** A password that can be read out over the phone, such as maple-otter-brass-lake-47. */
export function suggest(): string {
  const [a, b, c, d, n] = crypto.getRandomValues(new Uint8Array(5));
  return [...[a, b, c, d].map((at) => WORDS[at]), 10 + (n % 90)].join('-');
}
