/**
 * The real server (supabase/functions/api) on a real Postgres that runs inside Node, with files and people kept in memory.
 * Tests of the pages and of the addon use it, so that they can't drift away from what the server does.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createServer } from '../supabase/functions/api/server.ts';
import { connect } from '../supabase/functions/api/supabase.ts';

const here = fileURLToPath(new URL('../supabase/', import.meta.url));

/** An empty database with every migration in it, and a way to call it as the function does. */
export async function database() {
  const pg = new PGlite();
  await pg.exec(readFileSync(`${here}tests/stub.sql`, 'utf8'));
  for (const f of readdirSync(`${here}migrations`).sort()) await pg.exec(readFileSync(`${here}migrations/${f}`, 'utf8'));
  /** What PostgREST would do with a call, as service_role. */
  const fetcher = async (input, init) => {
    const name = new URL(input).pathname.replace('/rest/v1/rpc/', ''), args = Object.entries(JSON.parse(String(init.body)));
    const text = await pg.transaction(async (tx) => {
      await tx.exec('set local role service_role');
      const list = (v) => Array.isArray(v) && v.length > 0 && v.every((i) => typeof i === 'string');
      const values = args.map(([, v]) => (v !== null && typeof v === 'object' && !list(v) ? JSON.stringify(v) : v));
      const places = args.map(([k], i) => `${k} => $${i + 1}`).join(', ');
      return (await tx.query(`select to_json(public.${name}(${places}))::text as said`, values)).rows[0]?.said;
    });
    return new Response(!text || text === '""' ? '' : text);
  };
  const { db } = connect('https://db.test', 'sb_secret_test', fetcher);
  return {
    pg,
    sql: async (text, values) => (await pg.query(text, values)).rows,
    db: {
      ...db,
      async ensureAccount(user, name) {
        await pg.query('insert into auth.users (id) values ($1) on conflict do nothing', [user]);
        return db.ensureAccount(user, name);
      },
    },
  };
}

/**
 * `handle` takes a Request and gives a Response. `fileUrl(file, 'PUT' | 'GET')` says where the pages reach a stored file; keep what arrives in `files`, by file name.
 * `person('Ana')` gives a sign-in token, `addon(token)` connects a Storybook and gives its token, `pay(teamId, left)` gives the plan for so many days, and `subscribe(teamId)` is a subscription at Polar.
 * `shop` is for who wants to buy (see Shop in billing.ts). Without it nothing is for sale.
 */
export async function start({ site = 'https://journeycanvas.hellosaiful.com', fileUrl = (f, how) => `https://files.test/${how}/${f}`, log = () => {}, shop } = {}) {
  const base = await database(), files = new Map(), people = new Map(), work = new Set();
  const server = createServer({
    db: base.db, site, log, shop,
    later: (w) => { work.add(w); void w.finally(() => work.delete(w)); },
    auth: { user: async (t) => people.get(t) ?? null },
    files: {
      uploadUrl: async (f) => fileUrl(f, 'PUT'),
      downloadUrl: async (f) => fileUrl(f, 'GET'),
      size: async (f) => files.get(f)?.length ?? null,
      remove: async (list) => { for (const f of list) files.delete(f); },
    },
  });
  const ask = async (method, path, { as, body } = {}) => {
    const r = await server.handle(new Request(`https://x.test/api${path}`, { method, headers: as ? { Authorization: `Bearer ${as}` } : {}, body: body && JSON.stringify(body) }));
    return { status: r.status, ...(await r.json()) };
  };
  return {
    ...server, ...base, files, people, ask,
    person: (name) => { const token = `signed-in-${name}-${randomUUID()}`; people.set(token, { id: randomUUID(), name }); return token; },
    settled: () => Promise.all(work),
    async addon(user) {
      const s = await ask('POST', '/connect/start');
      await ask('POST', '/connect/approve', { as: user, body: { code: s.code } });
      return (await ask('POST', '/connect/poll', { body: { device: s.device } })).token;
    },
    pay: (team, left = 30) => base.sql('update public.teams set paid_at = now() + make_interval(days => $2) where id = $1', [team, left]),
    /** `left` days of the paid month are left. Less than 0 is a month that should have been renewed. */
    async subscribe(team, { left = 30, renews = true, late = false, id = `sub_${team}` } = {}) {
      const at = (days) => new Date(Date.now() + days * 864e5).toISOString();
      await base.sql('delete from public.subscriptions where id = $1', [id]);
      await base.db.markPaid(team, `order_${id}`, id, at(left - 30), at(left));
      await base.db.saveSubscription(team, id, { renews, late, endedAt: null, changedAt: at(0) });
    },
    /** Puts a packed bundle (a Buffer) online. Without an id it is a new link; without a password a free one. */
    async publish(addon, packed, { id, name = 'Order a snack', slug = 'order-a-snack', project = 'project-aaaaaaaaaaaa', password, screens = 3 } = {}) {
      const about = { name, screens, bytes: packed.length };
      const made = id
        ? { id, ...await ask('POST', `/shares/${id}/update`, { as: addon, body: about }) }
        : await ask('POST', '/shares', { as: addon, body: { ...about, slug, project, ...(password && { password }) } });
      if (made.status !== 200) return made;
      const [{ next_file: file }] = await base.sql('select next_file from public.shares where id = $1', [made.id]);
      files.set(file, packed);
      return ask('POST', `/shares/${made.id}/done`, { as: addon });
    },
  };
}
