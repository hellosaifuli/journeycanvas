import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyJourney } from '../src/journey';
import type { Refused as RefusedType } from '../src/share/client';

const frozen = vi.hoisted(() => ({ makeBundle: vi.fn(), pack: vi.fn() }));
vi.mock('../src/share/freeze', () => ({ makeBundle: frozen.makeBundle }));
vi.mock('../src/share/pack', () => ({ pack: frozen.pack }));

const KEY = 'journey-canvas/token', API = 'https://api.test/api', FILE = 'https://files.test/put/1';
type Sent = { method: string; url: string; body: any; headers: Record<string, string>; init: RequestInit };
type Reply = { status?: number; json?: unknown; text?: string; hang?: boolean; down?: boolean };
let sent: Sent[], replies: Record<string, Reply | Reply[]>, client: typeof import('../src/share/client'), store: Map<string, string>;

const paid = { user: { name: 'Sam' }, team: { name: 'Snacks', paid: true } };
const journey = { ...emptyJourney('Order a snack', 'phone'), screens: [{ id: 'a', x: 0, y: 0, story: 's--a' }, { id: 'b', x: 1, y: 0, story: 's--a' }, { id: 'c', x: 2, y: 0, story: 's--c' }, { id: 'd', x: 3, y: 0, missing: 'Later' }] };
const PROJECT = '0123456789abcdef', what = (more = {}) => ({ project: vi.fn(async () => PROJECT), slug: 'order-a-snack', journey, prints: {}, stories: {}, comments: false, onProgress: vi.fn(), ...more });
const paths = () => sent.map((s) => `${s.method} ${s.url.replace(API, '')}`);
const failure = (p: Promise<unknown>) => p.then(() => { throw new Error('It should have failed.'); }, (e: RefusedType) => ({ error: e.error, message: e.message }));

beforeEach(async () => {
  sent = []; replies = {}; store = new Map();
  vi.useFakeTimers();
  vi.stubGlobal('JOURNEY_CANVAS_SERVICE', 'https://api.test/');
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const at = `${init.method} ${String(url).replace(API, '')}`, known = replies[at], r = (Array.isArray(known) ? known.shift() : known) ?? { status: 404, json: { error: 'gone', message: 'Not there.' } };
    sent.push({ method: init.method!, url: String(url), body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body, headers: init.headers as Record<string, string>, init });
    if (r.hang) await new Promise((_, no) => init.signal!.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError'))));
    if (r.down) throw new TypeError('Failed to fetch');
    return new Response(r.text ?? JSON.stringify(r.json ?? { ok: true }), { status: r.status ?? 200 });
  }));
  frozen.makeBundle.mockReset().mockResolvedValue({ v: 1, screens: { 's--a': '', 's--c': '' } });
  frozen.pack.mockReset().mockResolvedValue(new Blob(['packed']));
  vi.resetModules();
  client = await import('../src/share/client');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('before anybody signs in', () => {
  it('sends nothing, also when asked for something', async () => {
    expect(client.signedIn()).toBe(false);
    expect(await failure(client.me())).toMatchObject({ error: 'signed_out' });
    expect(await failure(client.shares())).toMatchObject({ error: 'signed_out' });
    expect(sent).toEqual([]);
  });
});

describe('signing in', () => {
  const started = { device: 'secret-device', code: 'ABCD-EFGH', url: 'https://api.test/connect?code=ABCD-EFGH', expiresIn: 600, every: 3 };
  const tab = () => { const t = { opener: {} as unknown, close: vi.fn(), location: { replace: vi.fn() } }; vi.stubGlobal('open', vi.fn(() => t)); return t; };

  it('opens the tab on the press, cuts it loose, and keeps the token', async () => {
    const t = tab(), onCode = vi.fn();
    replies = { 'POST /connect/start': { json: started }, 'POST /connect/poll': [{ json: { status: 'waiting' } }, { json: { status: 'done', token: 'jc_one', ...paid } }] };
    const done = client.signIn({ onCode });
    // Before anything is awaited, or a browser blocks it.
    expect(open).toHaveBeenCalledOnce();
    expect(t.opener).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.location.replace).toHaveBeenCalledWith(started.url);
    expect(onCode).toHaveBeenCalledWith({ code: 'ABCD-EFGH', url: started.url });
    await vi.advanceTimersByTimeAsync(3000);
    expect(client.signedIn()).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual(paid);
    expect(store.get(KEY)).toBe('jc_one');
    expect(sent.at(-1)!.body).toEqual({ device: 'secret-device' });
    expect(sent.every((s) => !s.headers.Authorization)).toBe(true);
  });
  it('goes on when an answer is lost on the way', async () => {
    tab();
    replies = { 'POST /connect/start': { json: started }, 'POST /connect/poll': [{ down: true }, { status: 502, text: '<html>' }, { json: { status: 'done', token: 'jc_one', ...paid } }] };
    const done = client.signIn({ onCode: vi.fn() });
    await vi.advanceTimersByTimeAsync(9000);
    expect(await done).toEqual(paid);
  });
  it('works when the browser blocks the tab', async () => {
    vi.stubGlobal('open', () => null);
    replies = { 'POST /connect/start': { json: started }, 'POST /connect/poll': { json: { status: 'done', token: 'jc_one', ...paid } } };
    const done = client.signIn({ onCode: vi.fn() });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual(paid);
  });
  it('closes the empty tab when it can’t start, and never opens an address that isn’t a web page', async () => {
    const t = tab();
    replies = { 'POST /connect/start': [{ down: true }, { json: { ...started, url: 'javascript:alert(1)' } }] };
    expect(await failure(client.signIn({ onCode: vi.fn() }))).toMatchObject({ error: 'offline' });
    expect(await failure(client.signIn({ onCode: vi.fn() }))).toMatchObject({ error: 'bad_answer' });
    expect(t.close).toHaveBeenCalledTimes(2);
    expect(t.location.replace).not.toHaveBeenCalled();
  });
  it('stops at once on cancel, when the code is gone, and when time is up', async () => {
    tab();
    replies = { 'POST /connect/start': { json: started }, 'POST /connect/poll': { json: { status: 'waiting' } } };
    const stop = new AbortController(), first = failure(client.signIn({ onCode: vi.fn(), signal: stop.signal }));
    await vi.advanceTimersByTimeAsync(3000);
    stop.abort();
    expect(await first).toMatchObject({ error: 'cancelled' });
    const before = sent.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent.length).toBe(before);
    const second = failure(client.signIn({ onCode: vi.fn() }));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(await second).toMatchObject({ error: 'code_gone' });
    replies['POST /connect/poll'] = { status: 404, json: { error: 'code_gone', message: 'This code ran out.' } };
    const third = failure(client.signIn({ onCode: vi.fn() }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(await third).toEqual({ error: 'code_gone', message: 'This code ran out.' });
  });
});

describe('signed in', () => {
  beforeEach(() => { store.set(KEY, 'jc_one'); });

  it('sends the token in a header, without cookies or the page’s address', async () => {
    replies = { 'GET /me': { json: paid }, 'GET /shares': { json: { shares: [] } } };
    expect(await client.me()).toEqual(paid);
    expect(await client.shares()).toEqual([]);
    for (const s of sent) {
      expect(s.headers.Authorization).toBe('Bearer jc_one');
      expect(s.init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
      expect(s.url).not.toContain('jc_one');
    }
  });
  it('forgets a token that stopped working, but not a newer one', async () => {
    replies = { 'GET /me': { status: 401, json: { error: 'signed_out', message: 'x' } } };
    expect(await failure(client.me())).toMatchObject({ error: 'signed_out' });
    expect(client.signedIn()).toBe(false);
    store.set(KEY, 'jc_one');
    const asked = failure(client.me());
    store.set(KEY, 'jc_two');
    await asked;
    expect(store.get(KEY)).toBe('jc_two');
  });
  it('says what went wrong in words', async () => {
    replies = { 'GET /me': [{ hang: true }, { down: true }, { status: 200, text: '<html>Hotel wifi</html>' }, { status: 429, json: { error: 'too_many', message: 'Wait a minute.' } }] };
    const slow = failure(client.me());
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await slow).toMatchObject({ error: 'timeout' });
    expect(await failure(client.me())).toMatchObject({ error: 'offline' });
    expect(await failure(client.me())).toMatchObject({ error: 'bad_answer' });
    expect(await failure(client.me())).toEqual({ error: 'too_many', message: 'Wait a minute.' });
  });
  it('signs out here also when the server can’t be reached', async () => {
    replies = { 'POST /signout': { down: true } };
    await client.signOut();
    expect(sent[0].headers.Authorization).toBe('Bearer jc_one');
    expect(store.has(KEY)).toBe(false);
  });
  it('stays signed in without storage, until the page reloads', async () => {
    const no = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
    vi.stubGlobal('open', () => null);
    replies = { 'POST /connect/start': { json: { device: 'd', code: 'c', url: 'https://x.test', expiresIn: 600, every: 3 } }, 'POST /connect/poll': { json: { status: 'done', token: 'jc_mem', ...paid } }, 'GET /me': { json: paid } };
    const done = client.signIn({ onCode: vi.fn() });
    await vi.advanceTimersByTimeAsync(3000);
    await done;
    await client.me();
    expect(sent.at(-1)!.headers.Authorization).toBe('Bearer jc_mem');
  });
  it('changes a password and removes a link', async () => {
    replies = { 'POST /shares/a%2Fb/password': {}, 'DELETE /shares/one': {} };
    await client.setPassword('a/b', 'long enough');
    await client.remove('one');
    expect(sent[0].body).toEqual({ password: 'long enough' });
    expect(paths()).toEqual(['POST /shares/a%2Fb/password', 'DELETE /shares/one']);
  });

  it('sends what the team did to the comments, and turns one', async () => {
    const said = { version: 1, updatedAt: 'x', comments: [], removed: [], approvals: [] }, known = [{ id: 'c', replies: [], done: { by: 'Sam', at: 'x' } }];
    replies = { 'POST /shares/one/sync': [{ json: said }, { json: { ok: true } }, { status: 402, json: { error: 'not_paid', message: 'This is part of the Team plan.' } }], 'POST /shares/one/turn': { json: said } };
    expect(await client.sync('one', known)).toEqual(said);
    expect(await client.turn('one', 'c', false)).toEqual(said);
    expect(sent.map((s) => s.body)).toEqual([{ comments: known }, { comment: 'c', done: false }]);
    expect(await failure(client.sync('one', []))).toMatchObject({ error: 'bad_answer' });
    expect(await failure(client.sync('one', []))).toMatchObject({ error: 'not_paid' });
  });
  it('tells the page when links change or somebody signs out, until it stops listening', async () => {
    replies = { 'DELETE /shares/one': {}, 'POST /signout': {} };
    const tell = vi.fn(), stop = client.watch(tell);
    await client.remove('one');
    expect(tell).toHaveBeenCalledTimes(1);
    await client.signOut();
    expect(tell).toHaveBeenCalledTimes(2);
    stop();
    await failure(client.remove('one'));
    expect(tell).toHaveBeenCalledTimes(2);
  });

  describe('putting a journey online', () => {
    const online = { id: 'one', url: 'https://x.test/s/one', project: 'the-old-project-1', name: 'Old name', slug: 'order-a-snack', screens: 1, bytes: 1, views: 7, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
    const good = () => ({ 'POST /shares': { json: { id: 'one', url: 'https://x.test/s/one', upload: { url: FILE } } }, [`PUT ${FILE}`]: {}, 'POST /shares/one/done': { json: { id: 'one', url: 'https://x.test/s/one' } }, 'DELETE /shares/one': {}, 'POST /shares/one/update': { json: { upload: { url: FILE } } } });

    it('makes a new link, and keeps the token and the password away from the file storage', async () => {
      replies = good();
      frozen.makeBundle.mockImplementation(async ({ onProgress }) => { onProgress(1, 2); return { v: 1, screens: { 's--a': '', 's--c': '' } }; });
      const w = what();
      expect(await client.publish(w, { password: 'long enough' })).toMatchObject({ id: 'one', url: 'https://x.test/s/one', slug: 'order-a-snack', screens: 2, bytes: 6 });
      expect(paths()).toEqual(['POST /shares', `PUT ${FILE}`, 'POST /shares/one/done']);
      expect(sent[0].body).toEqual({ project: PROJECT, name: 'Order a snack', slug: 'order-a-snack', password: 'long enough', screens: 2, bytes: 6 });
      expect(sent[1].headers).toEqual({ 'Content-Type': 'application/gzip' });
      expect(JSON.stringify(frozen.makeBundle.mock.calls)).not.toContain('long enough');
      expect(w.onProgress.mock.calls).toEqual([[{ done: 1, of: 2 }], [{}]]);
    });
    it('makes a free link without a password, for 30 days', async () => {
      replies = good();
      const link = await client.publish(what(), {});
      expect(sent[0].body).not.toHaveProperty('password');
      expect(link).toMatchObject({ password: false, online: true, version: 1 });
      expect(Math.round((Date.parse(link.until!) - Date.now()) / 86_400_000)).toBe(30);
      expect(await client.publish(what(), { password: 'long enough' })).toMatchObject({ password: true, until: undefined });
      expect(await client.publish(what(), { ...link, version: 3 })).toMatchObject({ password: false, until: link.until, version: 4 });
    });
    it('puts new copies behind the same link', async () => {
      replies = good();
      const w = what({ comments: true });
      expect(await client.publish(w, online)).toMatchObject({ id: 'one', project: 'the-old-project-1', slug: 'order-a-snack', views: 7, createdAt: online.createdAt, screens: 2 });
      expect(w.project).not.toHaveBeenCalled();
      expect(frozen.makeBundle.mock.calls[0][0]).toMatchObject({ comments: true });
      expect(sent[0].body).toEqual({ name: 'Order a snack', screens: 2, bytes: 6 });
      expect(paths()).toEqual(['POST /shares/one/update', `PUT ${FILE}`, 'POST /shares/one/done']);
    });
    it('clears away a new link that didn’t get its file, and leaves an old link alone', async () => {
      replies = { ...good(), [`PUT ${FILE}`]: { status: 500 } };
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toMatchObject({ error: 'upload' });
      expect(paths().at(-1)).toBe('DELETE /shares/one');
      sent = [];
      expect(await failure(client.publish(what(), online))).toMatchObject({ error: 'upload' });
      expect(paths()).toEqual(['POST /shares/one/update', `PUT ${FILE}`]);
    });
    it('stops during the upload', async () => {
      replies = { ...good(), [`PUT ${FILE}`]: { hang: true } };
      const stop = new AbortController(), going = failure(client.publish(what({ signal: stop.signal }), { password: 'long enough' }));
      await vi.advanceTimersByTimeAsync(20_000);
      stop.abort();
      expect(await going).toMatchObject({ error: 'cancelled' });
      expect(paths()).not.toContain('POST /shares/one/done');
    });
    it('sends nothing when the screens can’t be copied, are too big or aren’t there', async () => {
      frozen.makeBundle.mockRejectedValueOnce(new Error('Cart didn’t open.'));
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toEqual({ error: 'copy', message: 'Cart didn’t open.' });
      frozen.pack.mockRejectedValueOnce(new Error('These screens are 21 MB when packed.'));
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toEqual({ error: 'copy', message: 'These screens are 21 MB when packed.' });
      frozen.makeBundle.mockResolvedValueOnce({ v: 1, screens: {} });
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toMatchObject({ error: 'copy' });
      expect(sent).toEqual([]);
    });
    it('gives the project no id before the screens are copied, and says it when that fails', async () => {
      frozen.makeBundle.mockRejectedValueOnce(new Error('no'));
      const w = what();
      await failure(client.publish(w, { password: 'long enough' }));
      expect(w.project).not.toHaveBeenCalled();
      expect(await failure(client.publish(what({ project: () => Promise.reject('Storybook isn’t answering.') }), { password: 'long enough' }))).toEqual({ error: 'project', message: 'Storybook isn’t answering.' });
      expect(sent).toEqual([]);
    });
    it('passes on the server’s words when a team has too many projects', async () => {
      const said = { error: 'too_many_projects', message: 'Your team has links from 10 projects.' };
      replies = { 'POST /shares': { status: 409, json: said } };
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toEqual(said);
      expect(paths()).toEqual(['POST /shares']);
    });
    it('says it when the team hasn’t paid', async () => {
      replies = { 'POST /shares': { status: 402, json: { error: 'not_paid', message: 'This is part of the Team plan.' } } };
      expect(await failure(client.publish(what(), { password: 'long enough' }))).toMatchObject({ error: 'not_paid' });
    });
  });
});

describe('a suggested password', () => {
  it('has four words and a number, and every word can come up equally often', () => {
    expect(client.WORDS).toHaveLength(256);
    expect(new Set(client.WORDS).size).toBe(256);
    const all = Array.from({ length: 300 }, () => client.suggest());
    for (const p of all) expect(p).toMatch(/^([a-z]{3,8}-){4}[1-9]\d$/);
    expect(new Set(all).size).toBe(300);
  });
});
