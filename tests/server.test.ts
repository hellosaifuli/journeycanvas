/** The server for client links, on a real Postgres that runs inside Node (see real.mjs) with the migrations in it. */
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as limits from '../src/share/bundle';
import { MAX_PACKED, MAX_SCREENS, MIN_PASSWORD, checkPass, checkPassword, cleanName, createServer, hashPassword, makePass } from '../supabase/functions/api/server';
import { openShop, signedByPolar } from '../supabase/functions/api/billing';
import type { Shop } from '../supabase/functions/api/billing';
import { connect, secretKey } from '../supabase/functions/api/supabase';
import { database } from './real.mjs';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, PROJECT = 'project-aaaaaaaaaaaa', SITE = 'https://links.test', BASE = 'https://db.test', PASSWORD = 'snacks for all';
type Say = Record<string, any>;
const PRODUCT = randomUUID(), SECRET = `whsec_${randomBytes(24).toString('base64')}`;
// Passwords are slow to check on purpose.
vi.setConfig({ testTimeout: 60_000 });

// One real Postgres for the whole file. The tests don't share anything in it, because its tables are emptied before each.
let base: Awaited<ReturnType<typeof database>>;
const TABLES = ['approvals', 'attempts', 'comments', 'connects', 'guests', 'invites', 'members', 'payments', 'replies', 'shares', 'subscriptions', 'teams', 'tokens', 'trash', 'versions'];
beforeAll(async () => { base = await database(); });
afterAll(async () => { await base.pg.close(); });
const empty = () => base.pg.exec(`truncate auth.users, ${TABLES.map((t) => `public.${t}`).join(', ')} cascade`);
/** The first value of the first row. */
const value = async (text: string, values?: unknown[]) => Object.values((await base.sql(text, values))[0] ?? {})[0] as any;
const world = {
  get db() { return base.db; },
  /** Has the plan for so many days more. Less than 0 is over. */
  paid: (team: string, left = 30) => base.sql('update public.teams set paid_at = now() + make_interval(days => $2) where id = $1', [team, left]),
  /** What a refund leaves. */
  unpaid: (team: string) => base.sql('update public.teams set paid_at = null where id = $1', [team]),
  /** As if everything in a table happened so many minutes earlier. */
  async age(table: string, minutes: number) {
    const column: Say = { connects: 'created_at', attempts: 'at', tokens: 'last_used_at', trash: 'added_at', shares: 'next_at', free: 'free_until', guests: 'created_at', invites: 'created_at', teams: 'created_at' };
    await base.sql(`update public.${table === 'free' ? 'shares' : table} set ${column[table]} = ${column[table]} - make_interval(mins => $1)`, [minutes]);
  },
};

describe('the server', () => {
  let server: ReturnType<typeof createServer>, stored: Map<string, number>, log: string[], work: Promise<unknown>[], clock: number, users: Map<string, { id: string; name: string }>, down: boolean, shop: Shop;
  beforeEach(async () => {
    await empty();
    stored = new Map(); log = []; work = []; clock = 0; users = new Map(); down = false;
    shop = { product: PRODUCT, secret: SECRET, start: async (team, back) => `https://polar.sh/checkout/${team}?back=${back}`, offer: () => null, portal: 'https://polar.sh/x/portal' };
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
  /** A payment for the 30 days that start then. Without another `subscription_id` it belongs to the same subscription. */
  const order = (type: string, team: string | undefined, id: string, days = 0, more: Say = {}) => ({
    type, timestamp: ago(days), data: { id, paid: true, status: type === 'order.refunded' ? 'refunded' : 'paid', product_id: PRODUCT, created_at: ago(days), metadata: team ? { team } : {}, customer: { email: 'ana@example.com' },
      subscription_id: `sub-${team}`, subscription: { current_period_end: ago(days - 30) }, ...more },
  });
  const subscription = (team: string | undefined, status = 'active', more: Say = {}) => ({
    type: 'subscription.updated', timestamp: ago(0), data: { id: `sub-${team}`, status, product_id: PRODUCT, cancel_at_period_end: false, ended_at: null, modified_at: ago(0), metadata: { team }, ...more },
  });
  /** Days left, rounded. 0 when it is over, null for a team that never paid. */
  const left = async (as: string) => { const { team } = await ask('GET', '/me', { as }); return team.until === null ? null : team.paid ? Math.round((Date.parse(team.until) - Date.now()) / DAY) : 0; };
  /** What somebody has who paid so many days ago: the rest of the month, and a week for the next payment. */
  const month = (from = 0) => 37 - from;
  const planOf = async (as: string) => (await ask('GET', '/me', { as })).team.plan;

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
  it('gives a month when Polar says an order is paid, once', async () => {
    const me = await addon('Ana', false), event = order('order.paid', me.team, 'o1');
    for (let i = 0; i < 3; i++) expect(await polar(event)).toEqual({ status: 200, ok: true });
    expect(await left(me.user)).toBe(month());
    expect(await planOf(me.user)).toEqual({ next: expect.stringMatching(/Z$/), renews: true, late: false, manage: 'https://polar.sh/x/portal' });
    expect(JSON.stringify(log)).not.toContain('ana@');
  });
  it('believes only Polar', async () => {
    const me = await addon('Ana', false), event = order('order.paid', me.team, 'o1'), body = JSON.stringify(event);
    const bad: Record<string, string>[] = [{}, signed(body, { secret: `whsec_${randomBytes(24).toString('base64')}` }), signed(body, { at: Date.now() - 6 * MINUTE }), signed(body, { at: Date.now() + 6 * MINUTE }), signed(`${body} `), { ...signed(body), 'webhook-id': 'msg_2' }, { ...signed(body), 'webhook-signature': 'v1,' }];
    for (const headers of bad) expect((await polar(event, headers)).status).toBe(403);
    expect(await left(me.user)).toBeNull();
  });
  it('goes on with each renewal, also when that one doesn’t name the team', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 31));
    const { id } = await link(me.token);
    // Polar takes the next payment a little after the month.
    expect(await left(me.user)).toBe(6);
    await polar(order('order.paid', undefined, 'o2', 1, { subscription_id: `sub-${me.team}` }));
    expect(await left(me.user)).toBe(month(1));
    // The first one is told again, late.
    await polar(order('order.paid', me.team, 'o1', 31));
    expect(await left(me.user)).toBe(month(1));
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
  });
  it('counts a month that is paid late as that month', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 33, { subscription: { current_period_end: ago(-27) } }));
    expect(await left(me.user)).toBe(31 - 33 + 7);
  });
  it('keeps a cancelled plan until its month ends, and then lets the team buy again', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 10));
    await polar(subscription(me.team, 'active', { cancel_at_period_end: true }));
    expect(await left(me.user)).toBe(20);
    expect(await planOf(me.user)).toMatchObject({ renews: false });
    expect((await ask('POST', '/checkout', { as: me.user })).error).toBe('has_plan');
    // They change their mind, and change it back.
    await polar(subscription(me.team));
    expect(await left(me.user)).toBe(month(10));
    // An older message that comes late changes nothing.
    await polar(subscription(me.team, 'canceled', { modified_at: ago(1), ended_at: ago(1) }));
    expect(await left(me.user)).toBe(month(10));
    await polar(subscription(me.team, 'canceled', { ended_at: ago(0) }));
    expect(await left(me.user)).toBe(0);
    expect(await planOf(me.user)).toBeNull();
    expect((await ask('POST', '/checkout', { as: me.user })).status).toBe(200);
    await polar(order('order.paid', me.team, 'n1', 0, { subscription_id: 'sub-new' }));
    expect(await left(me.user)).toBe(month());
  });
  it('gives a failed payment a week, and brings the links back when the card works', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 35));
    const { id } = await link(me.token);
    await polar(subscription(me.team, 'past_due'));
    expect(await left(me.user)).toBe(2);
    expect(await planOf(me.user)).toMatchObject({ late: true, renews: true });
    await base.sql("update public.payments set until = until - interval '5 days'"); await base.sql('select public.count_time($1)', [me.team]);
    expect((await view(id, { password: PASSWORD })).error).toBe('gone');
    // Still theirs to repair, not to buy a second time.
    expect((await ask('POST', '/checkout', { as: me.user })).error).toBe('has_plan');
    await polar(order('order.paid', me.team, 'o2', 10));
    await polar(subscription(me.team));
    expect(await left(me.user)).toBe(month(10));
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
  });
  it('lets a team buy again when Polar never said that the old plan is over', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 59));
    expect((await ask('POST', '/checkout', { as: me.user })).error).toBe('has_plan');
    await base.sql("update public.payments set until = until - interval '2 days'");
    expect((await ask('POST', '/checkout', { as: me.user })).status).toBe(200);
  });
  it('shows the way to Polar only to the owner', async () => {
    const ana = await addon('Ana', false), bo = await addon('Bo', false);
    await polar(order('order.paid', ana.team, 'o1'));
    await ask('POST', '/invite/join', { as: bo.user, body: { invite: (await ask('POST', '/team/invite', { as: ana.user })).url.split('#join=')[1] } });
    expect((await ask('GET', '/me', { as: bo.user })).team).toMatchObject({ id: ana.team, paid: true, role: 'member' });
    expect(await planOf(bo.user)).not.toHaveProperty('manage');
  });
  it('takes the links offline after a refund, and brings them back for who pays again', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 3));
    const { id, file } = await link(me.token);
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
    expect((await polar(order('order.refunded', me.team, 'o1', 0, { status: 'partially_refunded' }))).status).toBe(200);
    expect(await left(me.user)).toBe(month(3));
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
    await world.paid(me.team);
    const { id } = await link(me.token);
    await polar(order('order.paid', me.team, 'o1', 50));
    await polar(order('order.refunded', me.team, 'o1', 31));
    await server.sweep();
    await polar(order('order.paid', me.team, 'o2'));
    expect((await view(id, { password: PASSWORD })).error).toBe('gone');
  });
  it('ends the plan when the last month is paid back, and not for an older one', async () => {
    const me = await addon('Ana', false);
    await polar(order('order.paid', me.team, 'o1', 32));
    await polar(order('order.paid', me.team, 'o2', 2));
    await polar(order('order.refunded', me.team, 'o1', 0, { created_at: ago(32) }));
    expect(await left(me.user)).toBe(month(2));
    await polar(order('order.refunded', me.team, 'o2', 0, { created_at: ago(2) }));
    expect(await left(me.user)).toBe(0);
    // The plan runs on at Polar until somebody cancels it there. Then the next payment counts.
    await polar(order('order.paid', me.team, 'o3'));
    expect(await left(me.user)).toBe(month());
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
    expect(await left(me.user)).toBe(month(3));
    await dispute('lost');
    expect(await left(me.user)).toBe(0);
  });
  it('says ok to what it has no use for, so that Polar does not switch it off', async () => {
    const me = await addon('Ana', false);
    for (const event of [
      { type: 'customer.created', data: {} }, { type: 'order.paid' }, order('order.paid', me.team, 'x1', 0, { product_id: randomUUID() }), order('order.paid', me.team, 'x2', 0, { paid: false }),
      order('order.paid', undefined, 'x3'), order('order.paid', me.team, 'x6', 0, { subscription_id: null, subscription: null }), subscription(randomUUID()), subscription(undefined, 'active', { product_id: randomUUID() }), subscription(me.team, 'incomplete'), order('order.paid', 'nonsense', 'x4'), order('order.paid', randomUUID(), 'x5'), { type: 'dispute.updated', data: { status: 'lost', order_id: 'nobody' } },
    ]) expect(await polar(event)).toEqual({ status: 200, ok: true });
    expect(await left(me.user)).toBeNull();
    expect(log).toEqual(['polar: the team of order x3 is gone', 'polar: order x6 has no subscription', expect.stringMatching(/^polar: the team of subscription sub-.* is gone$/), 'polar: the team of order x4 is gone', 'polar: the team of order x5 is gone', "polar: lost a dispute about order nobody, which isn't here"]);
  });
  it('reads events that are too big for other calls, up to a limit', async () => {
    const me = await addon('Ana', false);
    expect((await polar(order('order.paid', me.team, 'o1', 0, { notes: 'x'.repeat(100_000) }))).status).toBe(200);
    expect(await left(me.user)).toBe(month());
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
    expect(all[0]).toMatchObject({ status: 200, user: { name: 'Ana' }, team: { name: 'Ana', role: 'owner', paid: false, until: null } });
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
      expect(shares).toEqual([{ id: made.id, url: made.url, project: PROJECT, name: 'Order a snack', slug: 'order-a-snack', screens: 3, bytes: 1000, views: 2, createdAt: expect.stringMatching(/Z$/), updatedAt: expect.stringMatching(/Z$/), password: true, online: true, until: expect.stringMatching(/Z$/), version: 1, comments: 0, approvals: [] }]);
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
    expect(new Set(all.map((a) => a.error ?? 'ok'))).toEqual(new Set(['ok', 'busy']));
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
    await world.paid(team, 1);
    expect((await mine()).paid).toBe(true);
    expect((await view(id, { pass })).status).toBe(200);
    await world.paid(team, -2);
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
    await world.paid(team, -29); await Promise.all(work); await server.sweep();
    await world.paid(team);
    expect((await view(id, { pass })).status).toBe(200);
    await world.paid(team, -32); await Promise.all(work); await server.sweep(); await world.age('trash', 3); await server.sweep();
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

  it('needs a paid team for a password', async () => {
    const { token, user, team } = await addon('Ben', false);
    expect(await ask('POST', '/shares', { as: token, body: wanted() })).toMatchObject({ status: 402, error: 'not_paid' });
    expect((await ask('POST', `/shares/${'a'.repeat(24)}/update`, { as: token, body: wanted() })).error).toBe('gone');
    expect((await ask('GET', '/shares', { as: token })).shares).toEqual([]);
    const { id } = await link(token, { password: undefined });
    for (const as of [token, user]) expect(await ask('POST', `/shares/${id}/password`, { as, body: { password: PASSWORD } })).toMatchObject({ status: 402, error: 'not_paid' });
    for (const path of ['sync', 'turn']) expect(await ask('POST', `/shares/${id}/${path}`, { as: token, body: { comments: [] } })).toMatchObject({ status: 402, error: 'not_paid' });
    // With the plan it needs one.
    await world.paid(team);
    expect((await ask('POST', '/shares', { as: token, body: wanted({ password: undefined }) })).error).toBe('bad_request');
    expect((await ask('POST', `/shares/${id}/password`, { as: token, body: { password: PASSWORD } })).ok).toBe(true);
    expect((await view(id, {})).error).toBe('wrong_password');
    expect((await view(id, { password: PASSWORD })).status).toBe(200);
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
    const { user, token } = await addon(), id = 'a'.repeat(24);
    for (const [method, path] of [['GET', '/me'], ['GET', '/shares'], ['POST', '/shares'], ['POST', '/signout'], ['POST', '/connect/info'], ['POST', '/connect/approve'], ['POST', `/shares/${id}/update`], ['POST', `/shares/${id}/done`], ['POST', `/shares/${id}/password`], ['DELETE', `/shares/${id}`], ['DELETE', '/shares/short'], ['POST', `/shares/${id}/enter`], ['POST', `/shares/${id}/sync`], ['POST', `/shares/${id}/turn`], ['GET', '/teams'], ['POST', '/teams/pick'], ['GET', '/team'], ['POST', '/team/name'], ['POST', '/team/invite'], ['POST', '/team/uninvite'], ['POST', '/team/remove'], ['POST', '/invite/info'], ['POST', '/invite/join']] as const) {
      for (const as of [undefined, 'nobody', `jc_${'a'.repeat(43)}`]) expect(await ask(method, path, { as }), `${method} ${path}`).toMatchObject({ status: 401, error: 'signed_out' });
    }
    // These are for the addon only.
    for (const path of ['/shares', '/signout', `/shares/${id}/update`, `/shares/${id}/done`, `/shares/${id}/sync`, `/shares/${id}/turn`]) expect((await ask('POST', path, { as: user, body: wanted() })).error).toBe('signed_out');
    // And these for a person only, so a token that leaks can't bring somebody in.
    for (const path of ['/teams/pick', '/team/name', '/team/invite', '/team/uninvite', '/team/remove', '/invite/info', '/invite/join', `/shares/${id}/enter`]) expect((await ask('POST', path, { as: token, body: {} })).error, path).toBe('signed_out');
    for (const path of ['/teams', '/team']) expect((await ask('GET', path, { as: token })).error).toBe('signed_out');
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
    // The one that was online is a version now, and stays.
    expect([...stored.keys()]).toEqual([file, fileOf(second)]);
    stored.set(fileOf(first), 2000);
    await server.sweep();
    expect(stored.size).toBe(3);
    await world.age('trash', 180); await server.sweep();
    expect([...stored.keys()]).toEqual([file, fileOf(second)]);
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
      expect(await world.db.finishUpload(id, team, file, 'Ana')).toBe(1);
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

  /* ---------- One free link ---------- */

  const free = (more: Say = {}) => wanted({ password: undefined, ...more });
  const removeLink = (as: string, id: string) => ask('DELETE', `/shares/${id}`, { as });
  /** Uploads a copy of a link that is there, and gives its file. */
  async function update(token: string, id: string, bytes = 1000) {
    const next = await ask('POST', `/shares/${id}/update`, { as: token, body: { name: 'Order a snack', screens: 3, bytes } });
    expect(next.status).toBe(200);
    stored.set(fileOf(next), bytes);
    expect((await ask('POST', `/shares/${id}/done`, { as: token })).status).toBe(200);
    return fileOf(next);
  }
  /** What the sweep does over the hours after. */
  async function sweepAll() { await Promise.all(work); await server.sweep(); await world.age('trash', 200); await server.sweep(); }

  it('gives a free team one link, open and for 30 days', async () => {
    const { token } = await addon('Ben', false), { id } = await link(token, { password: undefined });
    expect(await view(id, {})).toMatchObject({ status: 200, me: null, history: false, version: 1, feedback: { comments: [], approvals: [], removed: [] } });
    const [row] = (await ask('GET', '/shares', { as: token })).shares;
    expect(row).toMatchObject({ password: false, online: true });
    expect(Math.abs(Date.parse(row.until) - Date.now() - 30 * DAY)).toBeLessThan(MINUTE);
    expect(await ask('POST', '/shares', { as: token, body: free() })).toMatchObject({ status: 409, error: 'one_free' });
    // New copies don't make it longer, and the copies before are not kept.
    await world.age('free', 20 * 24 * 60);
    await update(token, id);
    expect(Math.abs(Date.parse((await ask('GET', '/shares', { as: token })).shares[0].until) - Date.now() - 10 * DAY)).toBeLessThan(MINUTE);
    await sweepAll();
    expect(stored.size).toBe(1);
    await world.age('free', 10 * 24 * 60 + 1);
    expect(await view(id, {})).toEqual(await view('a'.repeat(24), {}));
    expect(await ask('POST', `/shares/${id}/update`, { as: token, body: free() })).toMatchObject({ status: 402, error: 'not_paid', message: expect.stringContaining('30 days') });
    expect((await ask('GET', '/shares', { as: token })).shares[0]).toMatchObject({ id, online: false });
    // The next one may go up, and only the old one ends after 30 more days.
    const { id: next } = await link(token, { password: undefined });
    await base.sql("update public.shares set free_until = now() - interval '29 days' where id = $1", [id]); await sweepAll();
    expect(stored.size).toBe(2);
    await base.sql("update public.shares set free_until = now() - interval '31 days' where id = $1", [id]); await sweepAll();
    expect((await ask('GET', '/shares', { as: token })).shares.map((s: Say) => s.id)).toEqual([next]);
    expect(stored.size).toBe(1);
  });

  it('keeps it at one when two free uploads race', async () => {
    const { token } = await addon('Ben', false);
    const made = await Promise.all([1, 2, 3].map(() => ask('POST', '/shares', { as: token, body: free() })));
    for (const m of made) { expect(m.status).toBe(200); stored.set(fileOf(m), 1000); }
    const done = await Promise.all(made.map((m) => ask('POST', `/shares/${m.id}/done`, { as: token })));
    expect(done.map((d) => d.error ?? 'ok').sort()).toEqual(['ok', 'one_free', 'one_free']);
    expect((await ask('GET', '/shares', { as: token })).shares).toHaveLength(1);
    // Once the other one is gone, an upload that waited can still end.
    const won = made[done.findIndex((d) => d.status === 200)]!, lost = made[done.findIndex((d) => d.status !== 200)]!;
    await removeLink(token, won.id);
    expect((await ask('POST', `/shares/${lost.id}/done`, { as: token })).status).toBe(200);
  });

  it('follows what the team pays', async () => {
    const { token, team } = await addon('Ben', false), { id } = await link(token, { password: undefined });
    await world.age('free', 31 * 24 * 60);
    expect((await view(id, {})).error).toBe('gone');
    await world.paid(team);
    expect((await view(id, {})).status).toBe(200);
    const { id: second, file } = await link(token), newer = await update(token, second);
    // A refund takes them all offline, and then one free link is possible again.
    await world.unpaid(team);
    for (const body of [{}, { password: PASSWORD }]) for (const one of [id, second]) expect((await view(one, body)).error).toBe('gone');
    expect((await ask('GET', '/shares', { as: token })).shares.map((s: Say) => s.online)).toEqual([false, false]);
    const { id: third } = await link(token, { password: undefined });
    expect((await view(third, {})).status).toBe(200);
    // That leaves the copies of the others alone, because paying brings them back.
    await base.sql("delete from public.shares where id = $1", [id]); await sweepAll();
    expect([file, newer].map((f) => stored.has(f))).toEqual([true, true]);
    await world.paid(team);
    expect((await view(second, { password: PASSWORD })).status).toBe(200);
  });

  /* ---------- Clients ---------- */

  const on = (id: string, what: string, body: Say, from?: string) => ask('POST', `/view/${id}/${what}`, { body, from });
  /** Somebody who opened the link and said a name: what goes along with everything they send. */
  async function client(id: string, name = 'Cleo', password: string | undefined = PASSWORD) {
    const from = encodeURIComponent(cleanName(name)), { pass } = await view(id, { password }, from), { guest } = await on(id, 'name', { pass, name }, from);
    expect(guest).toMatch(/^[\w-]{43}$/);
    return { pass, guest } as { pass: string; guest: string };
  }
  const mate = async (user: string, id: string) => ({ guest: (await ask('POST', `/shares/${id}/enter`, { as: user })).guest as string });
  const spot = (more: Say = {}) => ({ version: 1, screen: 'menu', x: 0.5, y: 0.25, text: 'Bigger, please', ...more });
  const say = async (id: string, who: Say, more: Say = {}) => { const r = await on(id, 'comment', { ...who, ...spot(more) }); expect(r.status).toBe(200); return r.comment as string; };

  it('takes comments and answers from a client and the team', async () => {
    const { token, user } = await addon(), { id } = await link(token), cleo = await client(id), dan = await client(id, 'Dan'), ana = await mate(user, id);
    const made = await on(id, 'comment', { ...cleo, ...spot({ scroll: 300 }) });
    expect(made.comments).toEqual([{ id: made.comment, version: 1, screen: 'menu', x: 0.5, y: 0.25, scroll: 300, text: 'Bigger, please', by: 'Cleo', team: false, mine: true, at: expect.stringMatching(/Z$/), replies: [] }]);
    const comment = made.comment as string;
    expect((await on(id, 'feedback', dan)).comments[0].mine).toBe(false);
    expect((await on(id, 'reply', { ...ana, comment, text: 'Done' })).comments[0].replies).toEqual([{ text: 'Done', by: 'Ana', team: true, agent: false, mine: true, at: expect.stringMatching(/Z$/) }]);
    await Promise.all(['a', 'b', 'c'].map((text) => on(id, 'reply', { ...cleo, comment, text })));
    const { replies } = (await on(id, 'feedback', cleo)).comments[0];
    expect(replies.map((r: Say) => [r.by, r.mine])).toEqual([['Ana', false], ['Cleo', true], ['Cleo', true], ['Cleo', true]]);
    // No two are the same to a Storybook, which tells them apart by the time.
    expect(new Set(replies.map((r: Say) => r.at)).size).toBe(4);

    const turn = (who: Say, done: boolean) => on(id, 'turn', { ...who, comment, done });
    expect(await turn(dan, true)).toMatchObject({ status: 403, error: 'not_yours' });
    expect((await turn(ana, true)).comments[0].done).toEqual({ by: 'Ana', at: expect.stringMatching(/Z$/), agent: false });
    expect((await ask('GET', '/shares', { as: token })).shares[0].comments).toBe(0);
    expect((await turn(cleo, false)).comments[0].done).toBeUndefined();
    expect((await turn(cleo, true)).comments[0].done.by).toBe('Cleo');
    expect((await turn(ana, false)).status).toBe(200);
    expect((await ask('GET', '/shares', { as: token })).shares[0].comments).toBe(1);

    for (const who of [dan, ana]) expect((await on(id, 'remove', { ...who, comment })).error).toBe('not_found');
    expect(await on(id, 'remove', { ...cleo, comment })).toMatchObject({ comments: [], removed: [comment] });
    for (const what of ['remove', 'turn', 'reply']) expect((await on(id, what, { ...ana, comment, text: 'x', done: true })).error).toBe('not_found');
    // Nothing of it stays behind.
    expect((await base.sql('select text, by_name, done_by, (select count(*)::int from public.replies) as replies from public.comments'))[0]).toEqual({ text: '', by_name: '', done_by: null, replies: 0 });
  });

  it('knows a teammate again who comes back with a new key', async () => {
    const { token, user } = await addon(), { id } = await link(token), before = await mate(user, id), comment = await say(id, before);
    await on(id, 'approve', { ...before, version: 1 });
    const after = await mate(user, id), seen = await on(id, 'approve', { ...after, version: 1 });
    expect(seen.comments[0].mine).toBe(true);
    expect(seen.approvals).toEqual([{ name: 'Ana', team: true, version: 1, at: expect.stringMatching(/Z$/), mine: true }]);
    expect((await on(id, 'unapprove', after)).approvals).toEqual([]);
    expect((await on(id, 'remove', { ...after, comment })).removed).toEqual([comment]);
    // The key needs no password, doesn't count as a visit, and brings no pass that lives longer.
    const visit = await view(id, after);
    expect(visit).toMatchObject({ status: 200, me: { name: 'Ana', team: true }, history: true });
    expect(visit.pass).toBeUndefined();
    await Promise.all(work);
    expect((await ask('GET', '/shares', { as: token })).shares[0].views).toBe(0);
    await world.age('guests', 12 * 60 + 1);
    expect((await view(id, after)).error).toBe('wrong_password');
    expect((await on(id, 'feedback', after)).error).toBe('wrong_password');
    // Who wrote something is remembered, a key that was only used to look goes.
    await mate(user, id); await world.age('guests', 12 * 60 + 1); await Promise.all(work); await server.sweep();
    expect(await value('select count(*)::int from public.guests')).toBe(1);
  });

  it('opens nothing with a key that is not for it', async () => {
    const ana = await addon(), one = await link(ana.token), two = await link(ana.token), cleo = await client(one.id), comment = await say(one.id, cleo);
    const mine = await client(two.id, 'Cleo'), team = await mate(ana.user, one.id), eve = await addon('Eve'), hers = await link(eve.token), evil = await mate(eve.user, hers.id);
    const calls: [string, Say][] = [['feedback', {}], ['comment', spot()], ['reply', { comment, text: 'x' }], ['turn', { comment, done: true }], ['remove', { comment }], ['approve', { version: 1 }], ['unapprove', {}], ['versions', {}], ['version', { n: 1 }], ['name', { name: 'Eve' }]];
    // A client's name by itself, a pass or a key of another link, and no key at all.
    for (const who of [{ guest: cleo.guest }, { ...mine }, { ...evil }, { pass: mine.pass, guest: cleo.guest }, {}, { pass: 5, guest: { a: 1 } }]) {
      for (const [what, body] of calls) expect(await on(one.id, what, { ...who, ...body }), what).toMatchObject({ status: 401, error: 'wrong_password' });
      expect((await view(one.id, who)).status).toBe(401);
    }
    // A good pass, and the name from another link: nobody here.
    for (const [what, body] of calls.slice(1, 7)) expect((await on(one.id, what, { pass: cleo.pass, guest: mine.guest, ...body })).error, what).toBe('no_name');
    for (const [what, body] of calls.slice(7, 9)) for (const who of [cleo, { pass: cleo.pass }]) expect((await on(one.id, what, { ...who, ...body })).error, what).toBe('team_only');
    // A comment of another link, also by the team itself.
    const there = await mate(ana.user, two.id);
    for (const what of ['reply', 'turn', 'remove']) for (const who of [mine, there]) expect((await on(two.id, what, { ...who, comment, text: 'x', done: true })).status, what).toBeGreaterThanOrEqual(403);
    for (const path of ['turn', 'sync']) {
      const body = { comment, done: true, comments: [{ id: comment, replies: [], done: { by: 'Eve', at: new Date().toISOString() } }] };
      expect((await ask('POST', `/shares/${one.id}/${path}`, { as: eve.token, body })).error).toBe('gone');
      await ask('POST', `/shares/${hers.id}/${path}`, { as: eve.token, body });
    }
    expect((await ask('POST', `/shares/${one.id}/enter`, { as: eve.user })).error).toBe('gone');
    expect((await on(one.id, 'feedback', team)).comments).toEqual([expect.objectContaining({ id: comment, text: 'Bigger, please', replies: [] })]);
    expect((await on(one.id, 'feedback', team)).comments[0].done).toBeUndefined();
    // Once the link is gone it answers like one that never was.
    await removeLink(ana.token, one.id);
    for (const [what, body] of calls) expect((await on(one.id, what, { ...cleo, ...body })).error).toBe('gone');
  });

  it('says gone when a link is removed in the middle of a call', async () => {
    const { token } = await addon(), { id } = await link(token), cleo = await client(id), real = world.db.findGuest;
    world.db.findGuest = async (...a) => { const g = await real(...a); await removeLink(token, id); return g; };
    try { expect((await on(id, 'feedback', cleo)).error).toBe('gone'); } finally { world.db.findGuest = real; }
  });

  it('takes odd input as text or refuses it, and never breaks', async () => {
    const { token, user } = await addon(), { id } = await link(token), cleo = await client(id, 'A<b>\u0000\ud800x</b>\u2028'), ana = await mate(user, id);
    const nasty = `<img src=x onerror=alert(1)>\n'"; drop table public.comments; -- \${x} \\u0000 javascript:`;
    const comment = await say(id, cleo, { text: `\u0000${nasty}\ud800` });
    const [seen] = (await on(id, 'feedback', ana)).comments;
    expect(seen).toMatchObject({ text: nasty, by: 'A<b> x</b>' });
    const r = await server.handle(new Request(`https://x.test/api/view/${id}/feedback`, { method: 'POST', body: JSON.stringify(ana) }));
    expect([r.headers.get('content-type'), r.headers.get('x-content-type-options')]).toEqual(['application/json; charset=utf-8', 'nosniff']);
    for (const more of [{ text: '' }, { text: ' \u0000 ' }, { text: 5 }, { text: ['x'] }, { screen: '../x' }, { screen: 'a'.repeat(81) }, { screen: 'a\u0000' }, { screen: null }, { x: -0.1 }, { x: 1.1 }, { y: '0.5' }, { y: null }, { version: 0 }, { version: 1.5 }, { version: 1e300 }, { version: '1' }]) {
      expect((await on(id, 'comment', { ...cleo, ...spot(more) })).error, JSON.stringify(more)).toBe('bad_request');
    }
    for (const more of [{ scroll: 1e300 }, { scroll: -5 }, { scroll: 'x' }, { scroll: 2 ** 31 }, { x: 5e-324, y: 0 }, { x: 1, y: 1 }]) expect((await on(id, 'comment', { ...ana, ...spot(more) })).status, JSON.stringify(more)).toBe(200);
    // A version that isn't there yet is the newest one.
    expect((await on(id, 'comment', { ...ana, ...spot({ version: 1e6 }) })).comments.at(-1).version).toBe(1);
    expect((await on(id, 'comment', { ...cleo, ...spot({ text: '🥨'.repeat(5000) }) })).comments.at(-1).text).toBe('🥨'.repeat(4000));
    expect((await on(id, 'comment', { ...cleo, ...spot({ text: 'x'.repeat(40_000) }) })).error).toBe('too_big');
    for (const bad of [undefined, 5, '', "' or 1=1", comment.toUpperCase(), 'a'.repeat(16), `${comment}\n`]) for (const what of ['reply', 'remove']) expect((await on(id, what, { ...ana, comment: bad, text: 'x' })).error).toBe('not_found');
    for (const name of [undefined, '', ' \u0000\n', 5, {}]) expect((await on(id, 'name', { pass: cleo.pass, name })).error).toBe('bad_request');
    for (const version of [undefined, 0, -1, 1e20, '1']) expect((await on(id, 'approve', { ...cleo, version })).error).toBe('bad_request');
    for (const n of [undefined, 0, 2, 1e20, '1']) expect((await on(id, 'version', { ...ana, n })).error).toBe('not_found');
    expect(log).toEqual([]);
  });

  it('caps how much can be written', async () => {
    const { token, user } = await addon(), { id } = await link(token), cleo = await client(id), dan = await client(id, 'Dan'), ana = await mate(user, id), comment = await say(id, cleo);
    const all = await Promise.all(Array.from({ length: 65 }, () => on(id, 'reply', { ...cleo, comment, text: 'again' })));
    expect(all.filter((a) => a.error === 'too_many')).toHaveLength(6);
    expect((await on(id, 'reply', { ...dan, comment, text: 'me too' })).status).toBe(200);
    // A flood from many names stops the clients, and not the team.
    await base.sql("insert into public.attempts (what, who) select $1, i::text from generate_series(1, 600) i", [`write ${id}`]);
    expect((await on(id, 'reply', { ...dan, comment, text: 'x' })).error).toBe('too_many');
    expect((await on(id, 'turn', { ...ana, comment, done: true })).status).toBe(200);
    await base.sql('truncate public.attempts');
    // 100 answers, 1000 comments, 2000 answers on all of them.
    const add = (n: number, to: string) => base.sql("insert into public.replies (comment_id, by_name, team, text, created_at) select $1, 'n' || i, true, 'x', now() from generate_series(1, $2::int) i", [to, n]);
    await add(39, comment);
    const last = await Promise.all([1, 2, 3].map(() => on(id, 'reply', { ...dan, comment, text: 'last' })));
    expect(last.map((l) => l.error ?? 'ok').sort()).toEqual(['full', 'full', 'ok']);
    await base.sql("insert into public.comments (id, share_id, version, by_name, team, screen, x, y, text) select 'c' || lpad(i::text, 15, '0'), $1, 1, 'x', false, 's', 0, 0, 'x' from generate_series(1, 998) i", [id]);
    const comments = await Promise.all([1, 2].map(() => on(id, 'comment', { ...dan, ...spot() })));
    expect(comments.map((c) => c.error ?? 'ok').sort()).toEqual(['full', 'ok']);
    for (let i = 1; i <= 19; i++) await add(100, `c${String(i).padStart(15, '0')}`);
    const other = `c${'20'.padStart(15, '0')}`;
    expect((await on(id, 'reply', { ...ana, comment: other, text: 'x' })).error).toBe('full');
    const at = new Date().toISOString();
    const synced = await ask('POST', `/shares/${id}/sync`, { as: token, body: { comments: [{ id: other, replies: [{ text: 'x', by: 'Ana', at }] }] } });
    expect(synced.comments.find((c: Say) => c.id === other).replies).toEqual([]);
  });

  it('caps the names of a link, and the keys of a teammate', async () => {
    const { token, user } = await addon(), { id } = await link(token), { pass } = await view(id, { password: PASSWORD });
    const named = (from: string) => on(id, 'name', { pass, name: 'Cleo' }, from);
    for (let i = 0; i < 20; i++) expect((await named('a')).status).toBe(200);
    expect((await named('a')).error).toBe('too_many');
    await base.sql("insert into public.guests (hash, share_id, name) select lpad(i::text, 64, '0'), $1, 'x' from generate_series(1, 479) i", [id]);
    const last = await Promise.all(['b', 'c', 'd'].map(named));
    expect(last.map((l) => l.error ?? 'ok').sort()).toEqual(['full', 'full', 'ok']);
    for (let i = 0; i < 120; i++) await world.db.countTry('enter', (await world.db.ensureAccount(users.get(user)!.id, 'Ana')).user, { max: 120, minutes: 60 });
    expect((await ask('POST', `/shares/${id}/enter`, { as: user })).error).toBe('too_many');
  });

  /* ---------- Approval and versions ---------- */

  it('takes an approval for the version that was on screen', async () => {
    const { token, user } = await addon(), { id } = await link(token), cleo = await client(id), approve = (who: Say, version: number) => on(id, 'approve', { ...who, version });
    const twice = await Promise.all([approve(cleo, 1), approve(cleo, 1)]);
    for (const t of twice) expect(t.approvals).toHaveLength(1);
    expect((await ask('GET', '/shares', { as: token })).shares[0].approvals).toEqual([{ name: 'Cleo', team: false, version: 1, at: expect.stringMatching(/Z$/) }]);
    await update(token, id);
    expect(await approve(cleo, 1)).toMatchObject({ status: 409, error: 'changed' });
    expect((await approve(cleo, 3)).error).toBe('changed');
    expect((await approve(cleo, 2)).approvals.map((a: Say) => [a.version, a.mine])).toEqual([[1, true], [2, true]]);
    expect((await on(id, 'unapprove', cleo)).approvals.map((a: Say) => a.version)).toEqual([1]);
    expect((await on(id, 'unapprove', cleo)).status).toBe(200);
    // Changing one's mind again and again leaves one line for each version, not a list without an end.
    for (let i = 0; i < 3; i++) { await approve(cleo, 2); await on(id, 'unapprove', cleo); }
    const { versions } = await on(id, 'versions', await mate(user, id));
    expect(versions).toEqual([
      { n: 2, name: 'Order a snack', screens: 3, by: 'Ana', at: expect.stringMatching(/Z$/), kept: true, approvals: [{ name: 'Cleo', team: false, at: expect.stringMatching(/Z$/), takenBackAt: expect.stringMatching(/Z$/) }] },
      { n: 1, name: 'Order a snack', screens: 3, by: 'Ana', at: expect.stringMatching(/Z$/), kept: true, approvals: [{ name: 'Cleo', team: false, at: expect.stringMatching(/Z$/) }] },
    ]);
  });

  it('keeps the newest 20 versions of a link, and removes the files of the others', async () => {
    const { token, user, team } = await addon(), { id, file } = await link(token), files = [file];
    for (let i = 0; i < 21; i++) files.push(await update(token, id));
    await sweepAll();
    expect([...stored.keys()]).toEqual(files.slice(2));
    const ana = await mate(user, id), { versions } = await on(id, 'versions', ana);
    expect(versions.map((v: Say) => v.n)).toEqual(Array.from({ length: 22 }, (_, i) => 22 - i));
    expect(versions.filter((v: Say) => !v.kept).map((v: Say) => v.n)).toEqual([2, 1]);
    expect((await on(id, 'version', { ...ana, n: 3 })).file).toBe(`down:${files[2]}:60`);
    expect((await on(id, 'version', { ...ana, n: 2 })).error).toBe('not_found');
    // Part of the plan. A free link that is still up shows none.
    await world.unpaid(team); await base.sql("update public.shares set free_until = now() + interval '1 day'");
    for (const what of ['versions', 'version']) expect(await on(id, what, { ...ana, n: 3 })).toMatchObject({ status: 402, error: 'not_paid' });
    expect((await view(id, ana)).history).toBe(false);
    await world.paid(team);
    await removeLink(token, id);
    expect(stored.size).toBe(0);
  });

  it('keeps 500 MB of a team, and always what is online', async () => {
    const { token, user } = await addon(), one = await link(token), two = await link(token, { slug: 'other' }), big = MAX_PACKED, eve = await addon('Eve'), hers = await link(eve.token), old = hers.file;
    await update(eve.token, hers.id);
    const files: string[] = [];
    for (let i = 0; i < 14; i++) for (const s of [one, two]) files.push(await update(token, s.id, big));
    await sweepAll();
    // 25 of 20 MB fit. The two that are online come first, then the newest.
    expect(files.map((f) => stored.has(f))).toEqual([false, false, false, ...Array(25).fill(true)]);
    expect([one.file, two.file, old].map((f) => stored.has(f))).toEqual([false, false, true]);
    expect((await on(two.id, 'versions', await mate(user, two.id))).versions.filter((v: Say) => v.kept)).toHaveLength(13);
  });

  /* ---------- Back into Storybook ---------- */

  it('lays what a Storybook knows over what is here', async () => {
    const { token } = await addon(), { id } = await link(token), cleo = await client(id), a = await say(id, cleo), b = await say(id, cleo), c = await say(id, cleo);
    await on(id, 'remove', { ...cleo, comment: c }); await on(id, 'reply', { ...cleo, comment: a, text: 'Hello?' });
    const sync = (comments: unknown) => ask('POST', `/shares/${id}/sync`, { as: token, body: { comments } });
    const at = (ms: number) => new Date(Date.now() + ms).toISOString(), known = { id: a, done: { by: 'Claude', at: at(1000), agent: true }, replies: [{ text: 'On it', by: 'Claude', at: at(0), agent: true }, { text: 'On it', by: 'Ana', at: at(5) }] };
    const first = await sync([known, known, { id: c, replies: known.replies, done: known.done }, { id: 'z'.repeat(16), replies: known.replies }]);
    expect(first.comments.map((x: Say) => x.id)).toEqual([a, b]);
    expect(first.removed).toEqual([c]);
    expect(first.comments[0]).toMatchObject({ team: false, mine: false, done: { ...known.done }, replies: [{ text: 'Hello?', by: 'Cleo', team: false }, { by: 'Claude', team: true, agent: true }, { by: 'Ana', team: true, agent: false }] });
    // What came back goes in again, as a Storybook does each time.
    expect(await sync(first.comments)).toEqual(first);
    expect(await sync([known])).toEqual(first);
    // The client opens it again. The same "done" from an old branch is old news, also from a clock that runs ahead.
    expect((await on(id, 'turn', { ...cleo, comment: a, done: false })).comments[0].done).toBeUndefined();
    for (const old of [known, { ...known, done: { by: 'Ana', at: at(-60_000) } }]) expect((await sync([old])).comments[0].done).toBeUndefined();
    expect((await sync([{ ...known, done: { by: 'Ana', at: at(2000) } }])).comments[0].done).toMatchObject({ by: 'Ana', agent: false });
    // The team opens it from Storybook.
    const turn = (body: Say) => ask('POST', `/shares/${id}/turn`, { as: token, body });
    expect((await turn({ comment: a, done: false })).comments[0].done).toBeUndefined();
    expect((await turn({ comment: a, done: true })).comments[0].done).toMatchObject({ by: 'Ana', agent: false });
    for (const comment of [c, 'z'.repeat(16), 5]) expect((await turn({ comment, done: true })).error).toBe('not_found');
  });

  it('leaves out what makes no sense in a journey file', async () => {
    const { token } = await addon(), { id } = await link(token), comment = await say(id, await client(id)), at = new Date().toISOString();
    const sync = (comments: unknown) => ask('POST', `/shares/${id}/sync`, { as: token, body: { comments } });
    for (const no of [undefined, null, 'x', {}, 5]) expect((await sync(no)).error).toBe('bad_request');
    const dates = ['', 'yesterday', 5, null, '99999-01-01', '+275760-09-13T00:00:00Z', '-000001-01-01T00:00:00Z', '0001-01-01', 'infinity', '2026-02-31T25:00:00Z', new Date(Date.now() + 3 * DAY).toISOString()];
    const before = await sync([]);
    expect(await sync([null, 5, 'x', [], {}, { id: 5 }, { id: "x' or 1=1" }, { id: comment }, { id: comment, replies: 'x', done: 'x' }, { id: comment, replies: [null, 5, [], {}, { text: 'x', by: 'x' }, { text: '\u0000', by: 'x', at }, { text: 'x', by: '\ud800', at }] },
      ...dates.map((d) => ({ id: comment, done: { by: 'x', at: d }, replies: [{ text: 'x', by: 'x', at: d }] }))])).toEqual(before);
    // What can be read is, in any time zone and without what the database can't keep.
    const odd = await sync([{ id: comment, replies: [{ text: 'a\u0000b\ud800', by: 'x\u0000y', at: '2026-12-31T23:59:59.123456+14:00', agent: 'yes' }, { text: 'z', by: 'x', at: '1970-01-02' }] }]);
    expect(odd.comments[0].replies).toEqual([{ text: 'z', by: 'x', team: true, agent: false, mine: false, at: '1970-01-02T00:00:00.000Z' }, { text: 'a b', by: 'x y', team: true, agent: false, mine: false, at: '2026-12-31T09:59:59.123Z' }]);
    // 100 answers at most, however many come.
    const many = Array.from({ length: 300 }, (_, i) => ({ text: 'x', by: `n${i}`, at }));
    expect((await sync([{ id: comment, replies: many }, { id: comment, replies: many.slice(100) }])).comments[0].replies).toHaveLength(100);
    expect((await sync('x'.repeat(1024 * 1024))).error).toBe('too_big');
    expect(log).toEqual([]);
  });

  /* ---------- Teams ---------- */

  const secretOf = (url: string) => { expect(url).toMatch(new RegExp(`^${SITE}/account#join=[\\w-]{43}$`)); return url.split('=')[1]!; };
  const invite = async (as: string) => secretOf((await ask('POST', '/team/invite', { as })).url);
  const join = (as: string, secret: unknown) => ask('POST', '/invite/join', { as, body: { invite: secret } });
  const members = async (as: string) => (await ask('GET', '/team', { as })).members as Say[];

  it('brings one person into a team with an invitation', async () => {
    const ana = await addon('Ana'), bo = await addon('Bo', false), secret = await invite(ana.user), info = (as: string) => ask('POST', '/invite/info', { as, body: { invite: secret } });
    expect(await info(bo.user)).toEqual({ status: 200, team: 'Ana', by: 'Ana', member: false });
    // Ana has it already, and doesn't use it up.
    expect((await info(ana.user)).member).toBe(true);
    expect((await join(ana.user, secret)).team).toMatchObject({ id: ana.team, role: 'owner' });
    const eve = person('Eve'), both = await Promise.all([join(bo.user, secret), join(eve, secret)]);
    expect(both.map((b) => b.error ?? 'ok').sort()).toEqual(['invite_gone', 'ok']);
    expect(both.find((b) => b.status === 200)!.team).toEqual({ id: ana.team, name: 'Ana', role: 'member' });
    expect(both[0]!.status).toBe(200);
    for (const as of [bo.user, eve]) expect((await info(as)).error).toBe('invite_gone');
    for (const no of [undefined, 5, '', 'x'.repeat(43), `${secret}x`]) expect((await join(eve, no)).error).toBe('invite_gone');
    // Bo's Storybook works there now, and both see the same links.
    expect((await ask('GET', '/me', { as: bo.token })).team).toMatchObject({ id: ana.team, role: 'member', paid: true });
    const { id } = await link(bo.token);
    expect((await ask('GET', '/shares', { as: ana.token })).shares[0].id).toBe(id);
    expect((await ask('GET', '/teams', { as: bo.user })).teams).toEqual([{ id: bo.team, name: 'Bo', role: 'owner', paid: false, here: false }, { id: ana.team, name: 'Ana', role: 'member', paid: true, here: true }]);
    expect((await members(bo.user)).map((m) => [m.name, m.role, m.you])).toEqual([['Ana', 'owner', false], ['Bo', 'member', true]]);
    // Back to the own team, with the Storybook.
    expect((await ask('POST', '/teams/pick', { as: bo.user, body: { team: bo.team } })).ok).toBe(true);
    for (const as of [bo.user, bo.token]) expect((await ask('GET', '/me', { as })).team.id).toBe(bo.team);
    expect((await ask('GET', '/shares', { as: bo.token })).shares).toEqual([]);
    for (const team of [ana.team, 'x', null, randomUUID(), `${ana.team}'`]) expect((await ask('POST', '/teams/pick', { as: eve, body: { team } })).error).toBe('not_found');
  });

  it('lets only the owner of a paid team invite, for 7 days and up to 50 people', async () => {
    const ana = await addon('Ana'), bo = await addon('Bo', false);
    expect(await ask('POST', '/team/invite', { as: bo.user })).toMatchObject({ status: 402, error: 'not_paid' });
    const secret = await invite(ana.user);
    await join(bo.user, secret);
    expect(await ask('POST', '/team/invite', { as: bo.user })).toMatchObject({ status: 403, error: 'not_owner' });
    expect((await ask('POST', '/team/name', { as: bo.user, body: { name: 'Mine' } })).error).toBe('not_owner');
    const late = await invite(ana.user);
    expect((await ask('GET', '/team', { as: bo.user })).invites).toEqual([]);
    const [pending] = (await ask('GET', '/team', { as: ana.user })).invites;
    expect(Date.parse(pending.until) - Date.parse(pending.createdAt)).toBe(7 * DAY);
    expect(JSON.stringify(pending)).not.toContain(late);
    expect(await value('select count(*)::int from public.invites where hash = $1', [late])).toBe(0);
    expect((await ask('POST', '/team/uninvite', { as: bo.user, body: { id: pending.id } })).error).toBe('not_found');
    const eve = await addon('Eve');
    expect((await ask('POST', '/team/uninvite', { as: eve.user, body: { id: pending.id } })).error).toBe('not_found');
    await world.age('invites', 7 * 24 * 60 + 1);
    expect((await ask('GET', '/team', { as: ana.user })).invites).toEqual([]);
    expect((await join(eve.user, late)).error).toBe('invite_gone');
    // Two people are in it, so 48 places.
    await base.sql("insert into public.invites (hash, team_id, created_by) select lpad(i::text, 64, '0'), m.team_id, m.user_id from public.members m, generate_series(1, 47) i where m.team_id = $1 and m.role = 'owner'", [ana.team]);
    const two = await Promise.all([1, 2].map(() => ask('POST', '/team/invite', { as: ana.user })));
    expect(two.map((t) => t.error ?? 'ok').sort()).toEqual(['ok', 'too_many_people']);
    const { invites } = await ask('GET', '/team', { as: ana.user });
    expect(await ask('POST', '/team/uninvite', { as: ana.user, body: { id: invites[0].id } })).toEqual({ status: 200, ok: true });
    const fresh = await invite(ana.user);
    // Bo asking again and again doesn't take the owner's turn away.
    for (let i = 0; i < 61; i++) await ask('POST', '/team/invite', { as: bo.user });
    expect((await ask('POST', '/team/invite', { as: bo.user })).error).toBe('too_many');
    expect((await ask('POST', '/team/invite', { as: ana.user })).error).toBe('too_many_people');
    await ask('POST', '/team/uninvite', { as: ana.user, body: { id: invites[1].id } });
    expect((await join(eve.user, fresh)).team.id).toBe(ana.team);
    expect((await ask('POST', '/team/name', { as: ana.user, body: { name: ' Snack\u0000 shop ' } })).ok).toBe(true);
    expect((await ask('POST', '/team/name', { as: ana.user, body: { name: '\u0000' } })).error).toBe('bad_request');
    expect((await ask('GET', '/me', { as: bo.token })).team.name).toBe('Snack shop');
  });

  it('shuts somebody out who is removed', async () => {
    const ana = await addon('Ana'), bo = await addon('Bo', false), cy = await addon('Cy', false), { id } = await link(ana.token);
    for (const p of [bo, cy]) await join(p.user, await invite(ana.user));
    const key = await mate(bo.user, id), comment = await say(id, key), started = await ask('POST', '/connect/start');
    await on(id, 'approve', { ...key, version: 1 });
    await ask('POST', '/connect/approve', { as: bo.user, body: { code: started.code } });
    const idOf = async (name: string) => (await members(ana.user)).find((m) => m.name === name)!.id as string, [anaId, boId, cyId] = [await idOf('Ana'), await idOf('Bo'), await idOf('Cy')];
    const remove = (as: string, who: unknown) => ask('POST', '/team/remove', { as, body: { id: who } });
    // Members can't remove each other, strangers nobody, and the owner can't go.
    for (const [as, who] of [[cy.user, boId], [bo.user, anaId], [ana.user, anaId], [(await addon('Eve')).user, boId], [ana.user, randomUUID()]] as const) expect(await remove(as, who)).toMatchObject({ status: 403, error: 'not_owner' });
    expect((await remove(ana.user, 'x')).error).toBe('not_found');
    expect((await remove(ana.user, boId)).ok).toBe(true);
    expect((await ask('GET', '/me', { as: bo.token })).error).toBe('signed_out');
    expect((await ask('POST', '/connect/poll', { body: { device: started.device } })).error).toBe('code_gone');
    expect((await on(id, 'feedback', key)).error).toBe('wrong_password');
    expect((await view(id, key)).error).toBe('wrong_password');
    expect((await ask('POST', `/shares/${id}/enter`, { as: bo.user })).error).toBe('gone');
    expect((await ask('GET', '/me', { as: bo.user })).team.id).toBe(bo.team);
    // What was said stays said.
    const { comments, approvals } = await on(id, 'feedback', await mate(ana.user, id));
    expect(comments).toMatchObject([{ id: comment, by: 'Bo', team: true, mine: false }]);
    expect(approvals).toMatchObject([{ name: 'Bo', team: true, mine: false }]);
    // Somebody may leave by themselves.
    expect((await remove(cy.user, cyId)).ok).toBe(true);
    expect((await members(ana.user)).map((m) => m.name)).toEqual(['Ana']);
  });

  it('hands a team over when its owner deletes their account', async () => {
    const ana = await addon('Ana'), bo = await addon('Bo', false), cy = await addon('Cy', false), { id } = await link(ana.token), key = await mate(ana.user, id);
    await say(id, key); await on(id, 'approve', { ...key, version: 1 });
    for (const p of [bo, cy]) await join(p.user, await invite(ana.user));
    const waiting = await invite(ana.user);
    await base.sql('delete from auth.users where id = $1', [users.get(ana.user)!.id]); users.delete(ana.user);
    await world.age('teams', 120); await Promise.all(work); await server.sweep();
    expect((await members(bo.user)).map((m) => [m.name, m.role])).toEqual([['Bo', 'owner'], ['Cy', 'member']]);
    expect((await ask('GET', '/me', { as: bo.token })).team).toMatchObject({ id: ana.team, role: 'owner', paid: true });
    expect((await ask('GET', '/me', { as: ana.token })).error).toBe('signed_out');
    expect((await join(person('Eve'), waiting)).error).toBe('invite_gone');
    expect((await join(person('Eve'), await invite(bo.user))).status).toBe(200);
    const seen = await view(id, { password: PASSWORD });
    expect(seen.feedback).toMatchObject({ comments: [{ by: 'Ana', team: true }], approvals: [{ name: 'Ana', team: true }] });
  });

  /* ---------- Paying, together with links, versions and teams ---------- */

  it('lets only the owner buy', async () => {
    const ana = await addon('Ana'), bo = await addon('Bo', false);
    await join(bo.user, await invite(ana.user));
    expect(await ask('POST', '/checkout', { as: bo.user })).toMatchObject({ status: 403, error: 'not_owner' });
    // In the own team Bo is the owner.
    await ask('POST', '/teams/pick', { as: bo.user, body: { team: bo.team } });
    expect((await ask('POST', '/checkout', { as: bo.user })).url).toContain(bo.team);
  });

  it('takes links and their history offline with a refund, and leaves room for a free link', async () => {
    const ana = await addon('Ana', false), bo = await addon('Bo', false);
    await polar(order('order.paid', ana.team, 'o1', 3));
    await join(bo.user, await invite(ana.user));
    const { id } = await link(ana.token), key = await mate(bo.user, id), cleo = await client(id), comment = await say(id, cleo);
    await update(ana.token, id);
    expect((await on(id, 'versions', key)).versions).toHaveLength(2);
    await polar(order('order.refunded', ana.team, 'o1'));
    expect((await view(id, key)).error).toBe('gone');
    for (const [what, more] of [['versions', {}], ['version', { n: 1 }], ['feedback', {}], ['turn', { comment, done: true }]] as const) for (const who of [key, cleo]) expect((await on(id, what, { ...who, ...more })).error, what).toBe('gone');
    expect((await ask('POST', `/shares/${id}/sync`, { as: bo.token, body: { comments: [] } })).error).toBe('not_paid');
    expect((await ask('POST', `/shares/${id}/update`, { as: ana.token, body: wanted() })).error).toBe('not_paid');
    expect((await ask('POST', '/team/invite', { as: ana.user })).error).toBe('not_paid');
    expect((await ask('GET', '/shares', { as: ana.token })).shares).toMatchObject([{ id, online: false }]);
    const open = await link(ana.token, { password: undefined });
    expect(await view(open.id, await mate(bo.user, open.id))).toMatchObject({ status: 200, history: false });
    await sweepAll();
    // Everything is there again for who pays again.
    await polar(order('order.paid', ana.team, 'o2'));
    const again = await on(id, 'versions', key);
    expect(again.versions.map((v: Say) => v.kept)).toEqual([true, true]);
    expect((await on(id, 'feedback', cleo)).comments[0].id).toBe(comment);
    for (const v of [1, 2]) expect(stored.has((await on(id, 'version', { ...key, n: v })).file.split(':')[1])).toBe(true);
  });

  it('takes a payment while a free link is on its way', async () => {
    const ana = await addon('Ana', false), made = await Promise.all([1, 2].map(() => ask('POST', '/shares', { as: ana.token, body: free() })));
    for (const m of made) stored.set(fileOf(m), 1000);
    const done = (m: Say) => ask('POST', `/shares/${m.id}/done`, { as: ana.token });
    const [first, paid, second] = await Promise.all([done(made[0]!), polar(order('order.paid', ana.team, 'o1')), done(made[1]!)]);
    expect([first.status, paid.status]).toEqual([200, 200]);
    // Before the payment there was one place, after it there is room.
    if (second.status !== 200) { expect(second.error).toBe('one_free'); expect((await done(made[1]!)).status).toBe(200); }
    for (const m of made) expect((await view(m.id, {})).status).toBe(200);
    // They end with the plan now, and get older copies and a password like the others.
    for (const s of (await ask('GET', '/shares', { as: ana.token })).shares) expect(Math.round((Date.parse(s.until) - Date.now()) / DAY)).toBe(month());
    await world.age('free', 40 * 24 * 60);
    const { id } = made[0]!;
    await update(ana.token, id); await sweepAll();
    expect(stored.size).toBe(3);
    expect((await ask('POST', `/shares/${id}/password`, { as: ana.token, body: { password: PASSWORD } })).ok).toBe(true);
    expect((await view(id, {})).error).toBe('wrong_password');
  });

  it('leaves no second free link when uploads from before a payment end after it, and it is refunded', async () => {
    const ana = await addon('Ana', false), made = await Promise.all([1, 2].map(() => ask('POST', '/shares', { as: ana.token, body: free() })));
    await polar(order('order.paid', ana.team, 'o1'));
    for (const m of made) { stored.set(fileOf(m), 1000); expect((await ask('POST', `/shares/${m.id}/done`, { as: ana.token })).status).toBe(200); }
    for (const m of made) expect((await view(m.id, {})).status).toBe(200);
    await polar(order('order.refunded', ana.team, 'o1'));
    for (const m of made) expect((await view(m.id, {})).error).toBe('gone');
    await link(ana.token, { password: undefined });
  });

  it('clears up 30 days after a refund, and not before', async () => {
    const soon = await addon('Ana', false), late = await addon('Ben', false);
    for (const [who, days] of [[soon, 29], [late, 31]] as const) {
      await world.paid(who.team);
      const { id } = await link(who.token); await update(who.token, id);
      await polar(order('order.paid', who.team, `o-${days}`, 50));
      await polar(order('order.refunded', who.team, `o-${days}`, days));
      // A free link made since then is not part of it.
      await link(who.token, { password: undefined });
    }
    expect(stored.size).toBe(6);
    await sweepAll();
    expect((await ask('GET', '/shares', { as: soon.token })).shares.map((s: Say) => s.online).sort()).toEqual([false, true]);
    expect((await ask('GET', '/shares', { as: late.token })).shares.map((s: Say) => s.online)).toEqual([true]);
    expect(stored.size).toBe(4);
  });
});

describe('the database itself', () => {
  beforeEach(empty);
  /** One value, asked for with the rights of a role. */
  const as = (role: string, text: string) => base.pg.transaction(async (tx: any) => {
    await tx.exec(`set local role ${role}`);
    return Object.values((await tx.query(text)).rows[0] ?? {})[0] as any;
  });
  it('gives nothing to people, signed in or not', async () => {
    const tables = (await base.sql("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")).map((r: any) => r.relname as string);
    expect(tables.sort()).toEqual(TABLES);
    expect(await value("select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")).toBe(0);
    expect(await value("select count(*) from pg_policies where schemaname = 'public'")).toBe(0);
    for (const role of ['anon', 'authenticated']) {
      for (const t of tables) {
        await expect(as(role, `select * from public.${t}`)).rejects.toThrow('permission denied');
        for (const right of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) expect(await value('select has_table_privilege($1, $2, $3)', [role, `public.${t}`, right])).toBe(false);
      }
      expect(await value("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege($1, oid, 'execute')", [role])).toBe(0);
      expect(await value("select count(*) from pg_class where relnamespace = 'public'::regnamespace and case when relkind = 'S' then has_sequence_privilege($1, oid, 'usage, select, update') else false end", [role])).toBe(0);
      // Also for what somebody adds later.
      await base.pg.transaction(async (tx: any) => {
        await tx.exec("create table public.later (a int); create function public.later_on() returns int language sql as 'select 1'");
        const { rows } = await tx.query("select has_table_privilege($1, 'public.later', 'select') or has_function_privilege($1, 'public.later_on()', 'execute') as open", [role]);
        expect(rows[0].open).toBe(false);
        await tx.rollback();
      });
    }
    // Every function says where it looks, so nobody can put another table in its way.
    expect(await value("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and not coalesce(proconfig::text like '%search_path%', false)")).toBe(0);
    expect(await value("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef")).toBe(0);
    expect(await as('service_role', "select public.open_share('x') is null")).toBe(true);
    expect((await base.sql("select public, file_size_limit::int, allowed_mime_types from storage.buckets where id = 'shares'"))[0]).toEqual({ public: false, file_size_limit: 20971520, allowed_mime_types: ['application/gzip'] });
  });
  it('takes each order once, and waits its turn', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await base.sql("insert into public.teams (id, name) values ($1, 'a'), ($2, 'b')", [a, b]);
    const pay = (team: string, order: string, sub: string, until: number) => as('service_role', `select public.mark_paid('${team}', '${order}', '${sub}', now(), now() + interval '${until} days')`);
    const until = () => value('select round(extract(epoch from paid_at - now()) / 86400)::int from public.teams where id = $1', [a]);
    expect((await Promise.all(Array.from({ length: 5 }, () => pay(a, 'one', 's1', 30)))).filter(Boolean)).toHaveLength(1);
    expect(await until()).toBe(37);
    await expect(pay(b, 'one', 's1', 30)).rejects.toThrow('another team');
    await expect(pay(b, 'one', 's2', 30)).rejects.toThrow('another team');
    expect(await pay(randomUUID(), 'three', 's3', 30)).toBeNull();
    // Two subscriptions at once: the one that lasts longest counts.
    await pay(a, 'two', 's4', 60);
    expect(await until()).toBe(67);
    expect((await Promise.all(['two', 'two'].map((o) => as('service_role', `select public.refund_order('${o}', now())`)))).sort()).toEqual([false, true]);
    expect(await until()).toBe(37);
    expect(await as('service_role', "select public.refund_order('nobody', now())")).toBeNull();
    for (const role of ['anon', 'authenticated']) await expect(as(role, `select public.mark_paid('${a}', 'x', 's1', now(), now())`)).rejects.toThrow('permission denied');
  });
  it('takes the team, its links and tokens along when somebody deletes their account', async () => {
    const user = randomUUID(), hash = 'a'.repeat(64);
    const { team } = await base.db.ensureAccount(user, 'Ana');
    await base.sql("update public.teams set paid_at = now() + interval '1 day', created_at = now() - interval '2 hours'");
    await base.sql('insert into public.tokens (hash, team_id, user_id) values ($1, $2, $3)', [hash, team, user]);
    expect(await base.db.createShare({ id: 'a'.repeat(24), team, user, project: PROJECT, name: 'x', slug: 'x', passwordHash: 'x', passKey: 'x', screens: 1, bytes: 1, file: 'f' })).toBe('ok');
    await base.sql('delete from auth.users where id = $1', [user]);
    expect(await base.db.useToken(hash)).toBeNull();
    await base.db.cleanUp();
    expect((await base.sql("select (select count(*) from public.teams) as teams, (select count(*) from public.shares) as shares, (select string_agg(file, ',') from public.trash) as trash"))[0]).toEqual({ teams: 0, shares: 0, trash: 'f' });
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
    expect(openShop((n) => keys[n])!.offer()).toBeNull();
    for (const answer of [reply(422, { detail: 'secret' }), reply(201, { url: 'https://evil.example/polar.sh/' }), reply(201, {})]) await expect(openShop((n) => keys[n], answer)!.start('t1', SITE)).rejects.toThrow(/^Polar (answered 422|gave no address)/);
  });
  it('takes the launch discount that ends with the offer', async () => {
    const env: Say = { ...keys, POLAR_OFFER_UNTIL: '2027-04-10', POLAR_DISCOUNTS: 'one, two,three' };
    for (const [day, discount] of [['2027-01-10T12:00:00Z', 'three'], ['2027-01-09T00:00:00Z', 'three'], ['2027-01-31T09:00:00Z', 'three'], ['2027-02-09T23:00:00Z', 'three'], ['2027-02-10T00:00:00Z', 'two'], ['2027-04-09T23:59:00Z', 'one'], ['2027-04-10T00:00:00Z', undefined]] as const) {
      let sent: Say = {};
      const shop = openShop((n) => env[n], (async (_: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response('{"url":"https://polar.sh/x"}'); }) as typeof fetch, () => Date.parse(day))!;
      await shop.start('t1', SITE);
      expect(sent.discount_id, day).toBe(discount);
      expect(shop.offer(), day).toBe(discount ? '2027-04-10T00:00:00.000Z' : null);
    }
    for (const half of ['POLAR_OFFER_UNTIL', 'POLAR_DISCOUNTS']) expect(openShop((n) => (n === half ? undefined : env[n]), fetch, () => Date.parse('2027-01-10'))!.offer()).toBeNull();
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
  it('goes again when two calls waited for each other, and not for anything else', async () => {
    const stuck = () => Response.json({ code: '40P01', message: 'deadlock detected' }, { status: 500 }), first = setUp([stuck(), Response.json(true)]);
    expect(await first.db.pickTeam('u', 't')).toBe(true);
    expect(first.sent[1]).toEqual(first.sent[0]);
    const always = setUp([stuck(), stuck(), stuck()]);
    await expect(always.db.pickTeam('u', 't')).rejects.toThrow(/^pick_team answered 500 40P01$/);
    const other = setUp([Response.json({ code: '23505' }, { status: 409 })]);
    await expect(other.db.pickTeam('u', 't')).rejects.toThrow(/^pick_team answered 409 23505$/);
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
