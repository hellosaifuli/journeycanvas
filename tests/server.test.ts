/**
 * The server for links with a password. Runs against a small database in memory, and with JC_TEST_DB also against a real Postgres
 * that has the migrations in it (supabase/tests/stub.sql says how to make one): JC_TEST_DB=postgres://... npx vitest run tests/server.test.ts
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as limits from '../src/share/bundle';
import { MAX_PACKED, MAX_SCREENS, MIN_PASSWORD, checkPass, checkPassword, cleanName, createServer, hashPassword, makePass } from '../supabase/functions/api/server';
import type { Db, NewShare, Person } from '../supabase/functions/api/server';
import { openShop, signedByPolar } from '../supabase/functions/api/billing';
import type { Shop } from '../supabase/functions/api/billing';
import { connect, secretKey } from '../supabase/functions/api/supabase';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, PROJECT = 'project-aaaaaaaaaaaa', SITE = 'https://links.test', BASE = 'https://db.test', PASSWORD = 'snacks for all';
type Say = Record<string, any>;
const PRODUCT = randomUUID(), SECRET = `whsec_${randomBytes(24).toString('base64')}`;
// Passwords are slow to check on purpose.
vi.setConfig({ testTimeout: 60_000 });

/** The tests' own world: a clock for the server, stored files, people who are signed in. */
interface World { db: Db; /** Paid so many days ago. */ paid(team: string, days?: number): Promise<void>; age(table: string, minutes: number): Promise<void> }

function memory(): World {
  const iso = (t: number) => new Date(t).toISOString();
  const teams = new Map<string, { name: string; paidAt?: number; user: string; person: string }>(), tokens = new Map<string, { team: string; at: number }>();
  const connects = new Map<string, { code: string; team?: string; at: number }>(), trash = new Map<string, { at: number; swept: boolean }>();
  const shares = new Map<string, any>(), orders = new Map<string, { team: string; at: number; refunded?: number }>();
  let tries: { id: number; what: string; who: string; at: number }[] = [], next = 1;
  const year = (t: number, n: number) => new Date(t).setUTCFullYear(new Date(t).getUTCFullYear() + n);
  const until = (team: string) => { const at = teams.get(team)?.paidAt; return at === undefined ? null : year(at, 1); };
  const count = (team: string) => {
    const theirs = [...orders.values()].filter((o) => o.team === team).sort((a, b) => a.at - b.at), refund = Math.max(...theirs.map((o) => o.refunded ?? 0));
    let start: number | undefined;
    for (const o of theirs) if (!o.refunded) start = start === undefined ? o.at : Math.max(o.at, year(start, 1));
    if (refund && (start === undefined || year(start, 1) < refund)) start = year(refund, -1);
    teams.get(team)!.paidAt = start;
  };
  const paid = (team: string) => (until(team) ?? 0) > Date.now();
  const person = (team: string): Person => { const t = teams.get(team)!, end = until(team); return { user: t.user, name: t.person, team, teamName: t.name, paid: paid(team), until: end === null ? null : iso(end) }; };
  const fresh = (c: { at: number }) => c.at > Date.now() - 10 * MINUTE;
  const byCode = (code: string) => [...connects.values()].find((c) => c.code === code && fresh(c));
  const mine = (id: string, team: string) => { const s = shares.get(id); return s?.team === team ? s : undefined; };
  const drop = (...files: (string | undefined)[]) => { for (const f of files) if (f && !trash.has(f)) trash.set(f, { at: Date.now(), swept: false }); };
  const db: Db = {
    async ensureAccount(user, name) {
      const known = [...teams].find(([, t]) => t.user === user);
      if (known) known[1].person = name;
      const id = known?.[0] ?? randomUUID();
      if (!known) teams.set(id, { name, user, person: name });
      return person(id);
    },
    async useToken(hash) { const t = tokens.get(hash); if (!t || t.at < Date.now() - 90 * 24 * 60 * MINUTE) return null; t.at = Date.now(); return person(t.team); },
    async dropToken(hash) { tokens.delete(hash); },
    async dropTokens(user) {
      const theirs = (team?: string) => !!team && teams.get(team)?.user === user;
      for (const [hash, t] of tokens) if (theirs(t.team)) tokens.delete(hash);
      for (const [device, c] of connects) if (theirs(c.team)) connects.delete(device);
    },
    async startConnect(device, code) { if (byCode(code)) return false; connects.set(device, { code, at: Date.now() }); return true; },
    async findConnect(code) { const c = byCode(code); return c && !c.team ? iso(c.at) : null; },
    async approveConnect(code, team) { const c = byCode(code); if (!c || (c.team && c.team !== team)) return false; c.team = team; return true; },
    async pollConnect(device, token) {
      const c = connects.get(device);
      if (!c || !fresh(c)) return { status: 'gone' };
      if (!c.team) return { status: 'waiting' };
      connects.delete(device); tokens.set(token, { team: c.team, at: Date.now() });
      return { status: 'done', account: person(c.team) };
    },
    async countTry(what, who, cap) {
      const since = (m: number) => tries.filter((t) => t.what === what && t.at > Date.now() - m * MINUTE);
      if (since(cap.minutes).filter((t) => t.who === who).length >= cap.max || (cap.allMax && since(cap.allMinutes!).length >= cap.allMax)) return null;
      tries.push({ id: next, what, who, at: Date.now() });
      return next++;
    },
    async forgiveTry(id) { tries = tries.filter((t) => t.id !== id); },
    async listShares(team) { return [...shares.values()].filter((s) => s.team === team && s.file).map(({ id, project, name, slug, screens, bytes, views, createdAt, updatedAt }) => ({ id, project, name, slug, screens, bytes, views, createdAt, updatedAt })); },
    async createShare(s: NewShare) {
      if (!paid(s.team)) return 'not_paid';
      const all = [...shares.values()].filter((x) => x.team === s.team);
      if (all.length >= 100) return 'too_many';
      if (new Set(all.map((x) => x.project)).add(s.project).size > 10) return 'too_many_projects';
      if (all.filter((x) => !x.file).length >= 10) return 'unfinished';
      shares.set(s.id, { id: s.id, team: s.team, project: s.project, name: s.name, slug: s.slug, passwordHash: s.passwordHash, passKey: s.passKey, views: 0, createdAt: iso(Date.now()), updatedAt: iso(Date.now()), next: { name: s.name, screens: s.screens, bytes: s.bytes, file: s.file } });
      return 'ok';
    },
    async startUpdate(id, team, n) { if (!paid(team)) return 'not_paid'; const s = mine(id, team); if (!s) return 'gone'; drop(s.next?.file); s.next = n; return 'ok'; },
    async findUpload(id, team) { const s = mine(id, team); return s ? { online: !!s.file, file: s.next?.file ?? null, bytes: s.next?.bytes ?? null } : null; },
    async finishUpload(id, team, file) { const s = mine(id, team); if (s?.next?.file !== file) return false; drop(s.file); Object.assign(s, s.next, { updatedAt: iso(Date.now()) }); delete s.next; return true; },
    async dropUpload(id, team, file) { const s = mine(id, team); if (s?.next?.file !== file) return; drop(file); delete s.next; if (!s.file) shares.delete(id); },
    async setPassword(id, team, passwordHash, passKey) { const s = mine(id, team); if (!s) return false; Object.assign(s, { passwordHash, passKey }); return true; },
    async deleteShare(id, team) { const s = mine(id, team); if (!s) return null; shares.delete(id); const old = [s.file, s.next?.file].filter(Boolean); drop(...old); return old; },
    async openShare(id) { const s = shares.get(id); return s?.file && paid(s.team) ? { name: s.name, file: s.file, passwordHash: s.passwordHash, passKey: s.passKey } : null; },
    async addView(id) { shares.get(id).views++; },
    async cleanUp() { for (const s of [...shares.values()]) if (until(s.team)! < Date.now() - 30 * DAY) { shares.delete(s.id); drop(s.file, s.next?.file); } else if (!s.file && Date.parse(s.createdAt) < Date.now() - 180 * MINUTE) { shares.delete(s.id); drop(s.next?.file); } },
    async takeTrash() {
      const out = [...trash].map(([file, t]) => ({ file, t, last: t.at < Date.now() - 180 * MINUTE })).filter(({ t, last }) => last || (!t.swept && t.at < Date.now() - 2 * MINUTE));
      return out.map(({ file, t, last }) => { t.swept = true; return { file, last }; });
    },
    async dropTrash(files) { for (const f of files) trash.delete(f); },
    async markPaid(team, order, at) {
      if (!teams.has(team)) return null;
      const known = orders.get(order);
      if (known) { if (known.team !== team) throw new Error('This order belongs to another team'); return false; }
      orders.set(order, { team, at: Math.min(Date.parse(at), Date.now()) }); count(team); return true;
    },
    async refundOrder(order, at) { const o = orders.get(order); if (!o) return null; if (o.refunded) return false; o.refunded = Math.min(Date.parse(at), Date.now()); count(o.team); return true; },
  };
  return {
    db,
    async paid(team, days = 0) { teams.get(team)!.paidAt = Date.now() - days * DAY; },
    async age(table, minutes) {
      const back = minutes * MINUTE;
      if (table === 'connects') for (const c of connects.values()) c.at -= back;
      if (table === 'attempts') for (const t of tries) t.at -= back;
      if (table === 'tokens') for (const t of tokens.values()) t.at -= back;
      if (table === 'trash') for (const t of trash.values()) t.at -= back;
      if (table === 'shares') for (const s of shares.values()) s.createdAt = iso(Date.parse(s.createdAt) - back);
    },
  };
}

const real = process.env.JC_TEST_DB;
const run = promisify(execFile);
const quote = (v: unknown): string => (v === null ? 'null' : `'${(Array.isArray(v) ? `{${v.join(',')}}` : String(v)).replace(/'/g, "''")}'`);
const sql = async (text: string) => (await run('psql', [real!, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', text])).stdout.trim();
/** Real SQL behind the real adapter: what PostgREST would do with a call, as service_role. */
function postgres(): World {
  const { db } = connect(BASE, 'sb_secret_test', (async (input: string, init: RequestInit) => {
    const name = new URL(input).pathname.replace('/rest/v1/rpc/', ''), args = JSON.parse(String(init.body)) as Say;
    const text = await sql(`set role service_role; select to_json(public.${name}(${Object.entries(args).map(([k, v]) => `${k} => ${quote(v)}`).join(', ')}))`);
    return new Response(text === '""' ? '' : text || 'null');
  }) as typeof fetch);
  const column: Say = { connects: 'created_at', attempts: 'at', tokens: 'last_used_at', trash: 'added_at', shares: 'next_at' };
  return {
    db: { ...db, async ensureAccount(user, name) { await sql(`insert into auth.users (id) values ('${user}') on conflict do nothing`); return db.ensureAccount(user, name); } },
    async paid(team, days = 0) { await sql(`update public.teams set paid_at = now() - interval '${days} days' where id = '${team}'`); },
    async age(table, minutes) { await sql(`update public.${table} set ${column[table]} = ${column[table]} - interval '${minutes} minutes'`); },
  };
}

describe.each([['memory', memory], ...(real ? [['postgres', postgres] as const] : [])] as const)('the server on %s', (_name, make) => {
  let world: World, server: ReturnType<typeof createServer>, stored: Map<string, number>, log: string[], work: Promise<unknown>[], clock: number, users: Map<string, { id: string; name: string }>, down: boolean, shop: Shop;
  beforeEach(async () => {
    if (real) await sql('truncate public.teams, public.attempts, public.connects, public.trash cascade');
    world = make(); stored = new Map(); log = []; work = []; clock = 0; users = new Map(); down = false;
    shop = { product: PRODUCT, secret: SECRET, start: async (team, back) => `https://polar.sh/checkout/${team}?back=${back}` };
    server = createServer({
      shop, db: world.db, site: SITE, log: (l) => log.push(l), later: (w) => work.push(w), now: () => Date.now() + clock,
      auth: { user: async (t) => users.get(t) ?? null },
      files: {
        uploadUrl: async (f) => `up:${f}`, downloadUrl: async (f, s) => `down:${f}:${s}`, size: async (f) => { if (down) throw new Error('storage is down'); return stored.get(f) ?? null; },
        remove: async (list) => { for (const f of list) stored.delete(f); },
      },
    });
  });

  /* ---------- Paying ---------- */

  const signed = (body: string, { secret = SECRET, at = Date.now() }: { secret?: string; at?: number } = {}) => {
    const t = String(Math.floor(at / 1000));
    return { 'webhook-id': 'msg_1', 'webhook-timestamp': t, 'webhook-signature': `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`msg_1.${t}.${body}`).digest('base64')}` };
  };
  async function polar(event: Say, headers?: Record<string, string>) {
    const body = JSON.stringify(event), r = await server.handle(new Request('https://x.test/api/polar', { method: 'POST', headers: headers ?? signed(body), body }));
    return { status: r.status, ...(await r.json() as Say) } as Say;
  }
  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  const order = (type: string, team: string | undefined, id: string, days = 0, more: Say = {}) => ({
    type, timestamp: ago(days), data: { id, paid: true, status: type === 'order.refunded' ? 'refunded' : 'paid', product_id: PRODUCT, created_at: ago(days), metadata: team ? { team } : {}, customer: { email: 'ana@example.com' }, ...more },
  });
  /** Days left, rounded. 0 when it is over, null for a team that never paid. */
  const left = async (as: string) => { const { team } = await ask('GET', '/me', { as }); return team.until === null ? null : team.paid ? Math.round((Date.parse(team.until) - Date.now()) / DAY) : 0; };
  const years = (n: number, from = 0) => { const d = new Date(Date.now() - from * DAY); return Math.round((d.setUTCFullYear(d.getUTCFullYear() + n) - Date.now()) / DAY); };

  it('starts a checkout for the team of who asks', async () => {
    const me = await addon('Ana', false);
    expect(await ask('POST', '/checkout', { as: me.user })).toEqual({ status: 200, url: `https://polar.sh/checkout/${me.team}?back=${SITE}/account` });
    expect((await ask('GET', '/me', { as: me.user })).team.buy).toBe(true);
    // The addon's token can't spend money, and nobody else can either.
    for (const as of [me.token, undefined]) expect((await ask('POST', '/checkout', { as })).error).toBe('signed_out');
    expect(await left(me.user)).toBeNull();
    for (let i = 0; i < 19; i++) await ask('POST', '/checkout', { as: me.user });
    expect((await ask('POST', '/checkout', { as: me.user })).error).toBe('too_many');
  });
  it('sells nothing until it is open, or only to one team', async () => {
    const me = await addon('Ana', false), other = person('Ben');
    shop.only = me.team;
    expect((await ask('POST', '/checkout', { as: me.user })).status).toBe(200);
    expect((await ask('POST', '/checkout', { as: other })).error).toBe('not_open');
    expect((await ask('GET', '/me', { as: other })).team.buy).toBe(false);
  });
  it('gives a year when Polar says an order is paid, once', async () => {
    const me = await addon('Ana', false), event = order('order.paid', me.team, 'o1');
    for (let i = 0; i < 3; i++) expect(await polar(event)).toEqual({ status: 200, ok: true });
    expect(await left(me.user)).toBe(years(1));
    expect(JSON.stringify(log)).not.toContain('ana@');
  });
  it('believes only Polar', async () => {
    const me = await addon('Ana', false), event = order('order.paid', me.team, 'o1'), body = JSON.stringify(event);
    const bad: Record<string, string>[] = [{}, signed(body, { secret: `whsec_${randomBytes(24).toString('base64')}` }), signed(body, { at: Date.now() - 6 * MINUTE }), signed(body, { at: Date.now() + 6 * MINUTE }), signed(`${body} `), { ...signed(body), 'webhook-id': 'msg_2' }, { ...signed(body), 'webhook-signature': 'v1,' }];
    for (const headers of bad) expect((await polar(event, headers)).status).toBe(403);
    expect(await left(me.user)).toBeNull();
  });
  it('adds a year for who pays early, and starts a new one for who pays late', async () => {
    const early = await addon('Ana', false), late = await addon('Ben', false);
    await polar(order('order.paid', early.team, 'e1', 340));
    await polar(order('order.paid', early.team, 'e2'));
    expect(await left(early.user)).toBe(years(2, 340));
    await polar(order('order.paid', late.team, 'l1', 500));
    expect(await left(late.user)).toBe(0);
    await polar(order('order.paid', late.team, 'l2'));
    expect(await left(late.user)).toBe(years(1));
  });
  it('does not sell a third year', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1'));
    expect((await ask('POST', '/checkout', { as: me.user })).status).toBe(200);
    await polar(order('order.paid', me.team, 'o2'));
    expect((await ask('POST', '/checkout', { as: me.user })).error).toBe('paid_ahead');
  });
  it('takes the links offline after a refund, and brings them back for who pays again', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 3));
    const { id, file } = await link(me.token);
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
    expect((await polar(order('order.refunded', me.team, 'o1', 0, { status: 'partially_refunded' }))).status).toBe(200);
    expect(await left(me.user)).toBe(years(1, 3));
    for (let i = 0; i < 2; i++) expect((await polar(order('order.refunded', me.team, 'o1'))).status).toBe(200);
    expect(await left(me.user)).toBe(0);
    expect((await view(id, { password: PASSWORD })).error).toBe('gone');
    expect((await ask('POST', '/shares', { as: me.token, body: wanted() })).error).toBe('not_paid');
    // Polar tells about the payment once more, late.
    await polar(order('order.paid', me.team, 'o1', 3));
    expect(await left(me.user)).toBe(0);
    await server.sweep();
    expect(stored.has(file)).toBe(true);
    await polar(order('order.paid', me.team, 'o2'));
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
  });
  it('removes the links 30 days after a refund', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 60));
    const { id } = await link(me.token);
    await polar(order('order.refunded', me.team, 'o1', 31));
    await server.sweep();
    await polar(order('order.paid', me.team, 'o2'));
    expect((await view(id, { password: PASSWORD })).error).toBe('gone');
  });
  it('takes only the refunded year away', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 340));
    await polar(order('order.paid', me.team, 'o2', 5));
    await polar(order('order.refunded', me.team, 'o2'));
    expect(await left(me.user)).toBe(years(1, 340));
  });
  it('understands a refund that arrives before its payment', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.refunded', me.team, 'o1'));
    await polar(order('order.paid', me.team, 'o1'));
    expect(await left(me.user)).toBe(0);
  });
  it('treats a lost dispute as a refund, and not one that is open or won', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 3));
    const dispute = (status: string) => polar({ type: 'dispute.updated', timestamp: ago(0), data: { id: 'd1', status, order_id: 'o1' } });
    for (const status of ['needs_response', 'under_review', 'won']) expect((await dispute(status)).status).toBe(200);
    expect(await left(me.user)).toBe(years(1, 3));
    await dispute('lost');
    expect(await left(me.user)).toBe(0);
  });
  it('says ok to what it has no use for, so that Polar does not switch it off', async () => {
    const me = await addon('Ana', false);
    for (const event of [
      { type: 'customer.created', data: {} }, { type: 'order.paid' }, order('order.paid', me.team, 'x1', 0, { product_id: randomUUID() }), order('order.paid', me.team, 'x2', 0, { paid: false }),
      order('order.paid', undefined, 'x3'), order('order.paid', 'nonsense', 'x4'), order('order.paid', randomUUID(), 'x5'), { type: 'dispute.updated', data: { status: 'lost', order_id: 'nobody' } },
    ]) expect(await polar(event)).toEqual({ status: 200, ok: true });
    expect(await left(me.user)).toBeNull();
    expect(log).toEqual(['polar: order x3 has no team', 'polar: order x4 has no team', 'polar: the team of order x5 is gone', "polar: lost a dispute about order nobody, which isn't here"]);
  });
  it('reads events that are too big for other calls, up to a limit', async () => {
    const me = await addon('Ana', false);
    expect((await polar(order('order.paid', me.team, 'o1', 0, { notes: 'x'.repeat(100_000) }))).status).toBe(200);
    expect(await left(me.user)).toBe(years(1));
    expect((await polar({ type: 'x', data: { notes: 'x'.repeat(600_000) } })).status).toBe(413);
  });

  // What goes on after an answer would get in the way of the next test.
  afterEach(async () => { await Promise.all(work); });

  async function ask(method: string, path: string, { body, as, from = '1.1.1.1', prefix = '/api' }: { body?: unknown; as?: string; from?: string; prefix?: string } = {}) {
    const r = await server.handle(new Request(`https://x.test${prefix}${path}`, {
      method, headers: { 'x-forwarded-for': `${from}, 9.9.9.9`, ...(as && { Authorization: `Bearer ${as}` }) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }));
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-credentials')).toBeNull();
    return { status: r.status, ...(await r.json() as Say) } as Say;
  }
  const person = (name: string) => { const jwt = `jwt-${name}-${randomUUID()}`; users.set(jwt, { id: randomUUID(), name }); return jwt; };
  /** Somebody with the addon connected. */
  async function addon(name = 'Ana', paid = true) {
    const user = person(name), started = await ask('POST', '/connect/start', { from: name });
    expect(await ask('POST', '/connect/approve', { as: user, body: { code: started.code } })).toEqual({ status: 200, ok: true });
    const { token } = await ask('POST', '/connect/poll', { body: { device: started.device } });
    const { team } = await ask('GET', '/me', { as: token });
    if (paid) await world.paid(team.id);
    return { user, token: token as string, team: team.id as string };
  }
  const wanted = (more: Say = {}) => ({ project: PROJECT, name: 'Order a snack', slug: 'order-a-snack', password: PASSWORD, screens: 3, bytes: 1000, ...more });
  const fileOf = (r: Say) => r.upload.url.slice(3) as string;
  async function link(token: string, more: Say = {}) {
    const made = await ask('POST', '/shares', { as: token, body: wanted(more) });
    expect(made.status).toBe(200);
    stored.set(fileOf(made), 1000);
    expect(await ask('POST', `/shares/${made.id}/done`, { as: token })).toEqual({ status: 200, id: made.id, url: `${SITE}/s/${made.id}` });
    return { id: made.id as string, file: fileOf(made) };
  }
  const view = (id: string, body: Say, from?: string) => ask('POST', `/view/${id}`, { body, from });

  it('connects the addon once', async () => {
    const user = person('Ana'), started = await ask('POST', '/connect/start');
    expect(started).toMatchObject({ status: 200, expiresIn: 600, every: 3, url: `${SITE}/connect?code=${started.code}` });
    expect(started.code).toMatch(/^[BCDFGHJKMNPQRSTVWXZ2-9]{4}-[BCDFGHJKMNPQRSTVWXZ2-9]{4}$/);
    const poll = () => ask('POST', '/connect/poll', { body: { device: started.device } });
    expect(await poll()).toEqual({ status: 'waiting' });
    // Small letters and no dash are fine.
    const info = await ask('POST', '/connect/info', { as: user, body: { code: started.code.toLowerCase().replace('-', ' ') } });
    expect(info.code).toBe(started.code);
    expect(Math.abs(Date.parse(info.startedAt) - Date.now())).toBeLessThan(MINUTE);
    expect((await ask('POST', '/connect/info', { body: { code: started.code } })).error).toBe('signed_out');
    expect((await ask('POST', '/connect/approve', { as: user, body: { code: started.code } })).ok).toBe(true);
    expect((await ask('POST', '/connect/approve', { as: person('Eve'), body: { code: started.code } })).error).toBe('code_gone');
    // Many at once: one gets the token.
    const all = await Promise.all(Array.from({ length: 8 }, poll)), done = all.filter((a) => a.token);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ status: 'done', user: { name: 'Ana' }, team: { name: 'Ana', paid: false, until: null } });
    expect(all.filter((a) => a.error === 'code_gone')).toHaveLength(7);
    expect((await ask('POST', '/signout', { as: done[0]!.token })).ok).toBe(true);
    expect((await ask('GET', '/me', { as: done[0]!.token })).error).toBe('signed_out');
  });

  it('lets a code end, and stops guessing', async () => {
    const user = person('Eve'), started = await ask('POST', '/connect/start');
    for (let i = 0; i < 10; i++) expect((await ask('POST', '/connect/info', { as: user, body: { code: 'BBBB-BBBB' } })).error).toBe('code_gone');
    expect((await ask('POST', '/connect/info', { as: user, body: { code: started.code } })).error).toBe('too_many');
    expect((await ask('POST', '/connect/approve', { as: user, body: { code: started.code } })).error).toBe('too_many');
    await world.age('connects', 11);
    expect((await ask('POST', '/connect/info', { as: person('Ana'), body: { code: started.code } })).error).toBe('code_gone');
    expect((await ask('POST', '/connect/poll', { body: { device: started.device } })).error).toBe('code_gone');
  });

  it('makes one team for each person, also when calls come together', async () => {
    const user = person('Ana');
    const all = await Promise.all(Array.from({ length: 6 }, () => ask('GET', '/me', { as: user })));
    expect(new Set(all.map((a) => a.team.id)).size).toBe(1);
    expect(all[0]).toMatchObject({ status: 200, user: { name: 'Ana' }, team: { name: 'Ana', paid: false, until: null } });
  });

  it('forgets a token after 90 days without use', async () => {
    const { token } = await addon();
    await world.age('tokens', 89 * 24 * 60);
    expect((await ask('GET', '/me', { as: token })).status).toBe(200);
    await world.age('tokens', 91 * 24 * 60);
    expect((await ask('GET', '/me', { as: token })).error).toBe('signed_out');
  });

  it('disconnects every Storybook of one person', async () => {
    const start = async (user: string) => { const s = await ask('POST', '/connect/start'); expect((await ask('POST', '/connect/approve', { as: user, body: { code: s.code } })).ok).toBe(true); return s.device as string; };
    const poll = (device: string) => ask('POST', '/connect/poll', { body: { device } });
    const ana = await addon('Ana'), bo = await addon('Bo'), { token: second } = await poll(await start(ana.user));
    // Approved, but the Storybook hasn't picked up its token yet. One of each person.
    const waiting = await start(ana.user), other = await start(bo.user);
    for (const as of [ana.token, second, bo.token]) expect((await ask('GET', '/me', { as })).status).toBe(200);
    // It takes the person, not a Storybook.
    for (const as of [undefined, ana.token]) expect((await ask('POST', '/disconnect', { as })).error).toBe('signed_out');
    expect(await ask('POST', '/disconnect', { as: ana.user })).toEqual({ status: 200, ok: true });
    for (const as of [ana.token, second]) expect((await ask('GET', '/me', { as })).error).toBe('signed_out');
    expect((await poll(waiting)).error).toBe('code_gone');
    expect((await ask('GET', '/me', { as: bo.token })).user).toEqual({ name: 'Bo' });
    expect((await poll(other)).status).toBe('done');
    // The person is still signed in on the site, and can connect again.
    expect((await poll(await start(ana.user))).token).toMatch(/^jc_/);
  });

  it('puts a link online and shows it to who knows the password', async () => {
    const { token, user } = await addon();
    const made = await ask('POST', '/shares', { as: token, body: wanted() });
    expect(made.id).toMatch(/^[\w-]{24}$/);
    // Not finished: the same answer as a link that never was.
    const never = await view(randomBytes(18).toString('base64url'), { password: PASSWORD });
    expect(never).toMatchObject({ status: 404, error: 'gone' });
    expect(await view(made.id, { password: PASSWORD })).toEqual(never);
    expect(await view('short', { password: PASSWORD })).toEqual(never);
    expect((await ask('GET', '/shares', { as: token })).shares).toEqual([]);
    expect((await ask('POST', `/shares/${made.id}/done`, { as: token })).error).toBe('not_uploaded');
    stored.set(fileOf(made), 1000);
    await ask('POST', `/shares/${made.id}/done`, { as: token });
    // Asked again because the answer got lost.
    expect((await ask('POST', `/shares/${made.id}/done`, { as: token })).url).toBe(made.url);

    const nothing = await view(made.id, {});
    expect(nothing).toMatchObject({ status: 401, error: 'wrong_password' });
    expect(JSON.stringify([nothing, await view(made.id, { password: 'something else' })])).not.toContain('snack');
    const seen = await view(made.id, { password: PASSWORD });
    expect(seen).toMatchObject({ status: 200, name: 'Order a snack', file: `down:${fileOf(made)}:60` });
    expect(await view(made.id, { pass: seen.pass })).toEqual(seen);
    clock = 12 * 60 * MINUTE + 1000;
    expect((await view(made.id, { pass: seen.pass })).error).toBe('wrong_password');
    await Promise.all(work);
    for (const as of [token, user]) {
      const { shares } = await ask('GET', '/shares', { as });
      expect(shares).toEqual([{ id: made.id, url: made.url, project: PROJECT, name: 'Order a snack', slug: 'order-a-snack', screens: 3, bytes: 1000, views: 2, createdAt: expect.stringMatching(/Z$/), updatedAt: expect.stringMatching(/Z$/) }]);
    }
  });

  it('ends every pass when the password changes', async () => {
    const { token } = await addon(), { id } = await link(token), { pass } = await view(id, { password: PASSWORD });
    expect((await ask('POST', `/shares/${id}/password`, { as: token, body: { password: 'short' } })).error).toBe('bad_request');
    expect((await ask('POST', `/shares/${id}/password`, { as: token, body: { password: 'another one' } })).ok).toBe(true);
    expect((await view(id, { pass })).error).toBe('wrong_password');
    expect((await view(id, { password: PASSWORD })).error).toBe('wrong_password');
    expect((await view(id, { password: 'another one' })).status).toBe(200);
  });

  it('caps new passwords, because each costs a slow hash', async () => {
    const { token, user, team } = await addon(), { id } = await link(token), eve = await addon('Eve'), other = await link(eve.token);
    for (let i = 0; i < 29; i++) expect(await world.db.countTry('password', team, { max: 30, minutes: 60 })).not.toBeNull();
    const change = (as: string, to = id) => ask('POST', `/shares/${to}/password`, { as, body: { password: 'another one' } });
    expect((await change(token)).ok).toBe(true);
    for (const as of [token, user]) expect(await change(as)).toMatchObject({ status: 429, error: 'too_many' });
    expect((await change(eve.token, other.id)).ok).toBe(true);
    await world.age('attempts', 61);
    expect((await change(token)).ok).toBe(true);
  });

  it('counts wrong passwords before it checks them', async () => {
    const { token } = await addon(), { id } = await link(token), { pass } = await view(id, { password: PASSWORD });
    // All at once, so that a count after the check would let them all through.
    const all = await Promise.all(Array.from({ length: 25 }, () => view(id, { password: 'x'.repeat(300) }, 'a')));
    expect(all.filter((a) => a.error === 'wrong_password')).toHaveLength(10);
    expect(all.filter((a) => a.status === 429 && a.error === 'too_many')).toHaveLength(15);
    // Also the right one, or else guessing could go on.
    expect((await view(id, { password: PASSWORD }, 'a')).error).toBe('too_many');
    // Not for others, and not for who has a pass.
    expect((await view(id, { password: PASSWORD }, 'b')).status).toBe(200);
    expect((await view(id, { pass }, 'a')).status).toBe(200);
    await world.age('attempts', 16);
    expect((await view(id, { password: PASSWORD }, 'a')).status).toBe(200);
  });

  it('holds the cap for one link when every address is made up', async () => {
    const { token } = await addon(), { id } = await link(token), other = await link(token);
    // Too long is wrong without the slow hash, and it counts.
    const long = 'x'.repeat(300), all: Say[] = [];
    for (let i = 0; i < 11; i++) all.push(...await Promise.all(Array.from({ length: 10 }, (_, n) => view(id, { password: long }, `made-up-${i}-${n}`))));
    expect(all.filter((a) => a.error === 'wrong_password')).toHaveLength(100);
    expect((await view(id, { password: PASSWORD }, 'new')).error).toBe('too_many');
    expect((await view(other.id, { password: PASSWORD }, 'new')).status).toBe(200);
  });

  it('keeps the line for the slow hash short, and does not count who had to wait', async () => {
    const { token } = await addon(), { id } = await link(token);
    // The database answers in its own order, so ask from many addresses at once.
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => view(id, { password: PASSWORD }, `p${i}`)));
    if (_name === 'memory') expect(new Set(all.map((a) => a.error ?? 'ok'))).toEqual(new Set(['ok', 'busy']));
    for (const a of all) expect([200, 503]).toContain(a.status);
    expect(await world.db.countTry(`view ${id}`, 'x', { max: 1, minutes: 60, allMax: 1, allMinutes: 60 })).not.toBeNull();
  });

  it('counts wrong passwords that go through the slow hash', async () => {
    const { token } = await addon(), { id } = await link(token), all: Say[] = [];
    for (let i = 0; i < 4; i++) all.push(...await Promise.all(Array.from({ length: 3 }, () => view(id, { password: 'wrong wrong' }))));
    expect(all.map((a) => a.error)).toEqual([...Array(9).fill('wrong_password'), ...all.slice(9).map((a) => a.error)]);
    expect(all.slice(9).map((a) => a.error).sort()).toEqual(['too_many', 'too_many', 'wrong_password']);
  });

  it('keeps links online for a year, and the files for 30 more days', async () => {
    const { token, user, team } = await addon(), { id, file } = await link(token), { pass } = await view(id, { password: PASSWORD });
    const mine = async () => (await ask('GET', '/me', { as: token })).team;
    await world.paid(team, 364);
    expect((await mine()).paid).toBe(true);
    expect((await view(id, { pass })).status).toBe(200);
    await world.paid(team, 367);
    const over = await mine();
    expect(over.paid).toBe(false);
    expect(over.until).toMatch(/Z$/);
    expect(Math.abs(Date.parse(over.until) - (Date.now() - 2 * DAY))).toBeLessThan(DAY + MINUTE);
    const never = await view('a'.repeat(24), { password: PASSWORD });
    expect(await view(id, { pass })).toEqual(never);
    expect(await view(id, { password: PASSWORD })).toEqual(never);
    expect(await ask('POST', '/shares', { as: token, body: wanted() })).toMatchObject({ status: 402, error: 'not_paid' });
    expect((await ask('POST', `/shares/${id}/update`, { as: token, body: wanted() })).error).toBe('not_paid');
    expect((await ask('GET', '/shares', { as: user })).shares).toHaveLength(1);
    // Paying again in time brings it back.
    await world.paid(team, 394); await Promise.all(work); await server.sweep();
    await world.paid(team);
    expect((await view(id, { pass })).status).toBe(200);
    await world.paid(team, 397); await Promise.all(work); await server.sweep(); await world.age('trash', 3); await server.sweep();
    expect(stored.has(file)).toBe(false);
    await world.paid(team);
    expect(await view(id, { pass })).toEqual(never);
    expect((await ask('GET', '/shares', { as: token })).shares).toEqual([]);
  });

  it('caps the projects of a team', async () => {
    const { token } = await addon(), project = (i: number) => `project-${String(i).padStart(12, '0')}`;
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push((await link(token, { project: project(i) })).id);
    // Two more at once: one place is left.
    const both = await Promise.all([10, 11].map((i) => ask('POST', '/shares', { as: token, body: wanted({ project: project(i) }) })));
    expect(both.map((b) => b.status).sort()).toEqual([200, 409]);
    expect(both.find((b) => b.status === 409)!.error).toBe('too_many_projects');
    // A project that has a link can have more.
    await link(token, { project: project(3) });
    await ask('DELETE', `/shares/${ids[0]}`, { as: token });
    await link(token, { project: project(12) });
  });

  it('never counts the right password', async () => {
    const { token } = await addon(), { id } = await link(token);
    for (let i = 0; i < 12; i++) expect((await view(id, { password: PASSWORD })).status).toBe(200);
  });

  it('needs a paid team for new copies only', async () => {
    const { token } = await addon('Ben', false);
    expect(await ask('POST', '/shares', { as: token, body: wanted() })).toMatchObject({ status: 402, error: 'not_paid' });
    expect(await ask('POST', `/shares/${'a'.repeat(24)}/update`, { as: token, body: wanted() })).toMatchObject({ status: 402, error: 'not_paid' });
    expect((await ask('GET', '/shares', { as: token })).shares).toEqual([]);
  });

  it('keeps a team away from the links of another', async () => {
    const { token } = await addon(), { id } = await link(token), eve = await addon('Eve');
    const missing = await ask('DELETE', `/shares/${'a'.repeat(24)}`, { as: eve.token });
    expect(missing).toMatchObject({ status: 404, error: 'gone' });
    for (const as of [eve.token, eve.user]) {
      expect(await ask('DELETE', `/shares/${id}`, { as })).toEqual(missing);
      expect(await ask('POST', `/shares/${id}/password`, { as, body: { password: 'mine now, thanks' } })).toEqual(missing);
      expect((await ask('GET', '/shares', { as })).shares).toEqual([]);
    }
    expect(await ask('POST', `/shares/${id}/update`, { as: eve.token, body: wanted() })).toEqual(missing);
    expect(await ask('POST', `/shares/${id}/done`, { as: eve.token })).toEqual(missing);
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
  });

  it('asks who it is for everything else', async () => {
    const { user } = await addon(), id = 'a'.repeat(24);
    for (const [method, path] of [['GET', '/me'], ['GET', '/shares'], ['POST', '/shares'], ['POST', '/signout'], ['POST', '/connect/info'], ['POST', '/connect/approve'], ['POST', `/shares/${id}/update`], ['POST', `/shares/${id}/done`], ['POST', `/shares/${id}/password`], ['DELETE', `/shares/${id}`], ['DELETE', '/shares/short']] as const) {
      for (const as of [undefined, 'nobody', `jc_${'a'.repeat(43)}`]) expect(await ask(method, path, { as }), `${method} ${path}`).toMatchObject({ status: 401, error: 'signed_out' });
    }
    // These are for the addon only.
    for (const path of ['/shares', '/signout', `/shares/${id}/update`, `/shares/${id}/done`]) expect((await ask('POST', path, { as: user, body: wanted() })).error).toBe('signed_out');
  });

  it('keeps the old copy online until the new one is done', async () => {
    const { token } = await addon(), { id, file } = await link(token);
    const first = await ask('POST', `/shares/${id}/update`, { as: token, body: { name: 'New name', screens: 4, bytes: 2000 } });
    const second = await ask('POST', `/shares/${id}/update`, { as: token, body: { name: 'Newer name', screens: 5, bytes: 3000 } });
    expect(await view(id, { password: PASSWORD })).toMatchObject({ name: 'Order a snack', file: `down:${file}:60` });
    stored.set(fileOf(first), 2000); stored.set(fileOf(second), 3000);
    await ask('POST', `/shares/${id}/done`, { as: token });
    expect(await view(id, { password: PASSWORD })).toMatchObject({ name: 'Newer name', file: `down:${fileOf(second)}:60` });
    // The old ones go a little later, and again after the upload addresses have ended.
    await Promise.all(work); await server.sweep();
    expect(stored.has(file)).toBe(true);
    await world.age('trash', 3); await server.sweep();
    expect([...stored.keys()]).toEqual([fileOf(second)]);
    stored.set(fileOf(first), 2000);
    await server.sweep();
    expect(stored.size).toBe(2);
    await world.age('trash', 180); await server.sweep();
    expect([...stored.keys()]).toEqual([fileOf(second)]);
    expect(await world.db.takeTrash(100)).toEqual([]);
  });

  it('checks the real file at done', async () => {
    const { token } = await addon(), { id } = await link(token);
    const next = await ask('POST', `/shares/${id}/update`, { as: token, body: wanted({ name: 'Bigger' }) });
    stored.set(fileOf(next), 1001);
    expect((await ask('POST', `/shares/${id}/done`, { as: token })).error).toBe('wrong_size');
    expect(await view(id, { password: PASSWORD })).toMatchObject({ status: 200, name: 'Order a snack' });
    const made = await ask('POST', '/shares', { as: token, body: wanted() });
    stored.set(fileOf(made), MAX_PACKED + 1);
    expect(await ask('POST', `/shares/${made.id}/done`, { as: token })).toMatchObject({ status: 413, error: 'too_big' });
    expect((await ask('POST', `/shares/${made.id}/done`, { as: token })).error).toBe('gone');
    expect((await view(made.id, { password: PASSWORD })).error).toBe('gone');
    await Promise.all(work); await world.age('trash', 3); await server.sweep();
    expect(stored.size).toBe(1);
  });

  it('removes a link with its file', async () => {
    const { token, user } = await addon(), { id } = await link(token), { pass } = await view(id, { password: PASSWORD });
    await Promise.all(work);
    expect((await ask('DELETE', `/shares/${id}`, { as: user })).ok).toBe(true);
    expect(stored.size).toBe(0);
    expect((await view(id, { pass })).error).toBe('gone');
    expect((await ask('DELETE', `/shares/${id}`, { as: user })).error).toBe('gone');
  });

  it('caps unfinished uploads and lets them end', async () => {
    const { token } = await addon();
    const some = (length: number) => Promise.all(Array.from({ length }, () => ask('POST', '/shares', { as: token, body: wanted() })));
    const all = [...await some(7), ...await some(6)];
    expect(all.filter((a) => a.status === 200)).toHaveLength(10);
    expect(all.filter((a) => a.error === 'too_many_uploads')).toHaveLength(3);
    await Promise.all(work); await world.age('shares', 181); await server.sweep();
    expect((await ask('POST', '/shares', { as: token, body: wanted() })).status).toBe(200);
  });

  it('caps the links of a team', async () => {
    const { token, team } = await addon();
    const user = (await world.db.ensureAccount([...users.values()].at(-1)!.id, 'Ana')).user;
    for (let i = 0; i < 100; i++) {
      const id = randomBytes(18).toString('base64url'), file = `${id}/x`;
      expect(await world.db.createShare({ id, team, user, project: PROJECT, name: 'x', slug: 'x', passwordHash: 'x', passKey: 'x', screens: 1, bytes: 1, file })).toBe('ok');
      expect(await world.db.finishUpload(id, team, file)).toBe(true);
    }
    expect(await ask('POST', '/shares', { as: token, body: wanted() })).toMatchObject({ status: 409, error: 'too_many_links' });
    expect((await ask('GET', '/shares', { as: token })).shares).toHaveLength(100);
  });

  it('refuses what makes no sense', async () => {
    const { token } = await addon(), send = async (more: Say) => (await ask('POST', '/shares', { as: token, body: wanted(more) })).error;
    for (const more of [{ name: '  ' }, { name: 5 }, { slug: '../x' }, { slug: null }, { project: 'short' }, { project: 'a/'.repeat(10) }, { project: 'a'.repeat(41) }, { project: undefined }, { password: '1234567' }, { password: 'x'.repeat(201) }, { password: 12345678 }, { screens: 0 }, { screens: 1.5 }, { bytes: '9' }, { bytes: -1 }]) expect(await send(more), JSON.stringify(more)).toBe('bad_request');
    for (const more of [{ screens: MAX_SCREENS + 1 }, { bytes: MAX_PACKED + 1 }]) expect(await send(more)).toBe('too_big');
    for (const body of ['{', '[]', '"x"', 'null']) expect((await ask('POST', '/shares', { as: token, body })).error).toBe('bad_request');
    expect(await ask('POST', '/view/' + 'a'.repeat(24), { body: { password: 'x'.repeat(9000) } })).toMatchObject({ status: 413, error: 'too_big' });
    // A body that doesn't say how long it is.
    const endless = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(4096)); } });
    const r = await server.handle(new Request('https://x.test/api/connect/poll', { method: 'POST', body: endless, duplex: 'half' } as RequestInit));
    expect(r.status).toBe(413);
    expect((await ask('POST', '/connect/poll', { body: { device: { a: 1 } } })).error).toBe('code_gone');
  });

  it('answers at both addresses, and nowhere else', async () => {
    const { token } = await addon();
    for (const prefix of ['/api', '/functions/v1/api']) expect((await ask('GET', '/me', { as: token, prefix })).status).toBe(200);
    for (const path of ['', '/', '/constructor', '/shares/x/y/z', '/view']) expect((await ask('GET', path)).error).toBe('not_found');
    expect((await ask('GET', `/view/${'a'.repeat(24)}`)).error).toBe('not_found');
    const r = await server.handle(new Request('https://x.test/api/shares/x', { method: 'OPTIONS' }));
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-methods')).toContain('DELETE');
    expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('says little when something breaks, and logs no secret', async () => {
    const { token } = await addon(), { id } = await link(token);
    await ask('POST', `/shares/${id}/update`, { as: token, body: wanted() });
    down = true;
    expect(await ask('POST', `/shares/${id}/done`, { as: token })).toMatchObject({ status: 500, error: 'server' });
    expect(log).toEqual(['POST /shares/:id/done: Error: storage is down']);
  });
});

describe.runIf(real)('the rights in the database', () => {
  const as = (role: string, text: string) => sql(`set role ${role}; ${text}`);
  it('gives nothing to people, signed in or not', async () => {
    const tables = (await sql("select string_agg(relname, ' ') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")).split(' ');
    expect(tables.sort()).toEqual(['attempts', 'connects', 'members', 'payments', 'shares', 'teams', 'tokens', 'trash']);
    expect(await sql("select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")).toBe('0');
    expect(await sql("select count(*) from pg_policies where schemaname = 'public'")).toBe('0');
    for (const role of ['anon', 'authenticated']) {
      for (const t of tables) {
        await expect(as(role, `select * from public.${t}`)).rejects.toThrow('permission denied');
        for (const right of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) expect(await sql(`select has_table_privilege('${role}', 'public.${t}', '${right}')`)).toBe('f');
      }
      expect(await sql(`select count(*) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('${role}', oid, 'execute')`)).toBe('0');
      // Also for what somebody adds later.
      expect(await sql(`begin; create table public.later (a int); create function public.later_on() returns int language sql as 'select 1'; select has_table_privilege('${role}', 'public.later', 'select') or has_function_privilege('${role}', 'public.later_on()', 'execute'); rollback`)).toBe('f');
    }
    expect(await as('service_role', "select public.open_share('x') is null")).toBe('t');
    expect(await sql("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'shares'")).toBe('f|20971520|{application/gzip}');
  });
  it('takes each order once, and adds the years up', async () => {
    await sql('truncate public.teams, public.trash cascade');
    const [a, b] = [randomUUID(), randomUUID()];
    await sql(`insert into public.teams (id, name) values ('${a}', 'a'), ('${b}', 'b')`);
    const pay = (team: string, order: string, ago: string) => as('service_role', `select public.mark_paid('${team}', '${order}', now() - interval '${ago}')`);
    const until = () => sql(`select public.paid_until(paid_at)::date - now()::date from public.teams where id = '${a}'`), days = (text: string) => sql(`select (${text})::date - now()::date`);
    expect((await Promise.all(Array.from({ length: 5 }, () => pay(a, 'one', '100 days')))).sort()).toEqual(['f', 'f', 'f', 'f', 't']);
    expect(await until()).toBe(await days("now() - interval '100 days' + interval '1 year'"));
    // The first order is told again, with another time.
    expect(await pay(a, 'one', '0 days')).toBe('f');
    expect(await until()).toBe(await days("now() - interval '100 days' + interval '1 year'"));
    await expect(pay(b, 'one', '0 days')).rejects.toThrow('another team');
    expect(await pay(randomUUID(), 'three', '0 days')).toBe('');
    // A clock that runs ahead gives no more than the others, and orders that come together all count.
    expect((await Promise.all([pay(a, 'ahead', '-50 days'), pay(a, 'two', '10 days'), pay(a, 'older', '200 days')]))).toEqual(['t', 't', 't']);
    expect(await until()).toBe(await days("now() - interval '200 days' + interval '4 years'"));
    expect((await Promise.all(['two', 'two', 'ahead'].map((o) => as('service_role', `select public.refund_order('${o}', now())`)))).sort()).toEqual(['f', 't', 't']);
    expect(await until()).toBe(await days("now() - interval '200 days' + interval '2 years'"));
    expect(await as('service_role', "select public.refund_order('nobody', now())")).toBe('');
    for (const role of ['anon', 'authenticated']) await expect(as(role, `select public.mark_paid('${a}', 'x', now())`)).rejects.toThrow('permission denied');
  });
  it('takes the team, its links and tokens along when somebody deletes their account', async () => {
    await sql('truncate public.teams, public.trash cascade');
    const user = randomUUID(), hash = 'a'.repeat(64);
    await sql(`insert into auth.users values ('${user}')`);
    const { team } = JSON.parse(await as('service_role', `select public.ensure_account('${user}', 'Ana')`));
    await sql(`update public.teams set paid_at = now(), created_at = now() - interval '2 hours'; insert into public.tokens (hash, team_id, user_id) values ('${hash}', '${team}', '${user}')`);
    expect(await as('service_role', `select public.create_share('${'a'.repeat(24)}', '${team}', '${user}', '${PROJECT}', 'x', 'x', 'x', 'x', 1, 1, 'f')`)).toBe('ok');
    await sql(`delete from auth.users where id = '${user}'`);
    expect(await as('service_role', `select public.use_token('${hash}') is null`)).toBe('t');
    await as('service_role', 'select public.clean_up()');
    expect(await sql('select (select count(*) from public.teams), (select count(*) from public.shares), (select string_agg(file, \',\') from public.trash)')).toBe('0|0|f');
  });
});

describe('its secrets', () => {
  it('has the same limits as the addon', () => {
    expect([MAX_PACKED, MAX_SCREENS, MIN_PASSWORD]).toEqual([limits.MAX_PACKED, limits.MAX_SCREENS, limits.MIN_PASSWORD]);
  });
  it('keeps a password as a salted hash', async () => {
    const a = await hashPassword('cafe\u0301 snacks'), b = await hashPassword('cafe\u0301 snacks');
    expect(a).toMatch(/^scrypt\$15\$8\$1\$[\w-]{22}\$[\w-]{43}$/);
    expect(a).not.toBe(b);
    // The same word typed on another kind of computer.
    expect(await checkPassword('caf\u00e9 snacks', a)).toBe(true);
    expect(await checkPassword('cafe snacks', a)).toBe(false);
    expect(await checkPassword('x', 'nonsense')).toBe(false);
  });
  it('makes passes that fit one link, one key and 12 hours', () => {
    const now = Date.now(), pass = makePass('a', 'key', now);
    expect(checkPass(pass, 'a', 'key', now)).toBe(true);
    expect(checkPass(pass, 'b', 'key', now)).toBe(false);
    expect(checkPass(pass, 'a', 'other', now)).toBe(false);
    expect(checkPass(pass, 'a', 'key', now + 12 * 60 * MINUTE)).toBe(false);
    expect(checkPass(`${now + 1e10}.${pass.split('.')[1]}`, 'a', 'key', now)).toBe(false);
    for (const no of [undefined, null, 5, '', '.', {}, pass + 'x']) expect(checkPass(no, 'a', 'key', now)).toBe(false);
  });
  it('cleans names', () => {
    expect(cleanName(' a\u0000\n b\ud800 ')).toBe('a b');
    expect(Array.from(cleanName('🥨'.repeat(200)))).toHaveLength(120);
  });
  it('finds the secret key', () => {
    const from = (e: Record<string, string>) => () => secretKey((n) => e[n]);
    expect(from({ SUPABASE_SECRET_KEYS: '{"default":"new"}', SUPABASE_SERVICE_ROLE_KEY: 'old' })()).toBe('new');
    expect(from({ SUPABASE_SECRET_KEYS: 'broken', SUPABASE_SERVICE_ROLE_KEY: 'old' })()).toBe('old');
    expect(from({})).toThrow('No secret key');
  });
});

describe('its place in Deno', () => {
  it('imports what only Node has as a global', () => {
    for (const file of ['index', 'server', 'billing', 'supabase']) {
      const code = readFileSync(new URL(`../supabase/functions/api/${file}.ts`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(code, file).not.toMatch(/\b(process|global|setImmediate|require|__dirname)\b/);
      if (/\bBuffer\b/.test(code)) expect(code, file).toContain("import { Buffer } from 'node:buffer'");
    }
  });
});

describe('its calls to Polar', () => {
  const keys: Record<string, string> = { POLAR_TOKEN: 'polar_oat_x', POLAR_PRODUCT: PRODUCT, POLAR_WEBHOOK_SECRET: SECRET };
  it('is closed while a key is missing', () => {
    for (const missing of Object.keys(keys)) expect(openShop((n) => (n === missing ? undefined : keys[n]))).toBeUndefined();
  });
  it('asks for one product, and passes the team along', async () => {
    const asked: [string, RequestInit][] = [];
    const reply = (status: number, body: Say) => (async (url: string, init: RequestInit) => { asked.push([url, init]); return new Response(JSON.stringify(body), { status }); }) as typeof fetch;
    expect(await openShop((n) => keys[n], reply(201, { url: 'https://buy.polar.sh/x' }))!.start('t1', `${SITE}/account`)).toBe('https://buy.polar.sh/x');
    expect(asked[0]![0]).toBe('https://api.polar.sh/v1/checkouts/');
    expect(JSON.parse(String(asked[0]![1].body))).toEqual({ products: [PRODUCT], metadata: { team: 't1' }, success_url: `${SITE}/account?paid=1`, return_url: `${SITE}/account` });
    for (const answer of [reply(422, { detail: 'secret' }), reply(201, { url: 'https://evil.example/polar.sh/' }), reply(201, {})]) await expect(openShop((n) => keys[n], answer)!.start('t1', SITE)).rejects.toThrow(/^Polar (answered 422|gave no address)/);
  });
  it('knows the signature of an older secret too', () => {
    const body = '{}', at = String(Math.floor(Date.now() / 1000)), mac = createHmac('sha256', SECRET).update(`m.${at}.${body}`).digest('base64');
    const headers = new Headers({ 'webhook-id': 'm', 'webhook-timestamp': at, 'webhook-signature': `v1,AAAA v1,${mac}` });
    expect(signedByPolar(headers, body, SECRET, Date.now())).toBe(true);
    expect(signedByPolar(headers, body, '', Date.now())).toBe(false);
  });
});

describe('its calls to Supabase', () => {
  const setUp = (answers: Response[], key = 'sb_secret_x') => {
    const sent: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
    const fake = (async (url: string, init: RequestInit) => { sent.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body && JSON.parse(String(init.body)) }); return answers.shift()!; }) as typeof fetch;
    return { sent, ...connect(`${BASE}/`, key, fake) };
  };
  it('signs addresses for one file', async () => {
    const { sent, files } = setUp([Response.json({ url: '/object/upload/sign/shares/a/b?token=t', token: 't' }), Response.json({ signedURL: '/object/sign/shares/a/b?token=t' })]);
    expect(await files.uploadUrl('a/b')).toBe(`${BASE}/storage/v1/object/upload/sign/shares/a/b?token=t`);
    expect(await files.downloadUrl('a/b', 60)).toBe(`${BASE}/storage/v1/object/sign/shares/a/b?token=t`);
    expect(sent[0]!.headers).toEqual({ apikey: 'sb_secret_x', 'Content-Type': 'application/json' });
    expect(sent[1]!.body).toEqual({ expiresIn: 60 });
  });
  it('tells a missing file from a broken storage', async () => {
    const { files } = setUp([Response.json({ size: 5 }), Response.json({ statusCode: '404' }, { status: 400 }), Response.json({}, { status: 404 }), Response.json({ message: 'secret' }, { status: 500 })]);
    expect(await files.size('a')).toBe(5);
    expect(await files.size('a')).toBeNull();
    expect(await files.size('a')).toBeNull();
    await expect(files.size('a')).rejects.toThrow(/^info answered 500$/);
  });
  it('keeps the address out of the error when Supabase cannot be reached', async () => {
    const { files, db } = connect(BASE, 'sb_secret_x', (async (url: string) => { throw new TypeError(`error sending request for url (${url})`); }) as typeof fetch);
    await expect(files.size('link/file')).rejects.toThrow(/^storage can't be reached: TypeError$/);
    await expect(db.cleanUp()).rejects.toThrow(/^rest can't be reached: TypeError$/);
  });
  it('asks the sign-in service who somebody is', async () => {
    const { sent, auth } = setUp([
      Response.json({ id: 'u', email: 'ana@example.com', user_metadata: { full_name: 'Ana' } }), Response.json({ id: 'u', email: 'ana@example.com' }), Response.json({ id: 'u', is_anonymous: true }), Response.json({}, { status: 403 }), Response.json({}, { status: 503 }),
    ], 'old.jwt.key');
    expect(await auth.user('t')).toEqual({ id: 'u', name: 'Ana' });
    expect(sent[0]!.headers).toEqual({ apikey: 'old.jwt.key', Authorization: 'Bearer t' });
    expect(await auth.user('t')).toEqual({ id: 'u', name: 'ana' });
    expect(await auth.user('t')).toBeNull();
    expect(await auth.user('t')).toBeNull();
    await expect(auth.user('t')).rejects.toThrow('auth answered 503');
  });
});
