/**
 * Serves site/ the way Vercel does, by the rewrites and headers in vercel.json, with a small server of its own for /s/abc123 and /connect, and the real one (tests/real.mjs) for the account.
 * The tests use it, and `node tests/pages-server.mjs` leaves it running to look at the pages by hand.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { start as startReal } from './real.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), site = join(root, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain' };

/** The few patterns that vercel.json uses: /:one, /:many* and plain groups. As on Vercel, a slash at the end only fits where the pattern has one. */
const pattern = (source) => new RegExp(`^${source.replace(/\/:(\w+)(\*)?/g, (_, name, many) => (many ? `(?:/(?<${name}>[^/]+(?:/[^/]+)*))?` : `/(?<${name}>[^/]+)`))}$`);
const file = (path) => { try { return [readFileSync(join(site, path)), path]; } catch { try { return [readFileSync(join(site, path, 'index.html')), 'index.html']; } catch { return undefined; } } };

/* ---------- Something to show ---------- */

const read = (path) => readFileSync(join(root, path)), hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 32);

/** The journey of the sample app, on simple screens. One of them is made by hand by somebody who means harm. */
const PHOTOS = Object.fromEntries(['donut', 'cupcake', 'macarons'].map((n) => [n, `example/src/photos/${n}.webp`]));
export function makeBundle(photos = PHOTOS) {
  const journey = JSON.parse(read('example/.storybook/journeys/order-a-snack.journey.json')), assets = {}, src = {};
  for (const [name, path] of Object.entries(photos)) { const data = `data:image/webp;base64,${read(path).toString('base64')}`; assets[hash(data)] = data; src[name] = `jc-asset:${hash(data)}`; }
  const page = (body, more = '') => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font:17px/1.5 system-ui,sans-serif;color:#1b1a17;background:#fff}#storybook-root{min-height:844px;display:flex;flex-direction:column;gap:18px;padding:36px 22px 26px}h1{margin:0;font-size:32px;line-height:1.1}p{margin:0;color:#5f5a52}img{display:block;width:100%;height:250px;object-fit:cover;border-radius:22px}button,a.b{display:flex;align-items:center;justify-content:space-between;min-height:56px;padding:0 20px;border:0;border-radius:16px;background:#f3f0ea;font:600 17px system-ui;color:inherit;text-decoration:none;text-align:left}.go{margin-top:auto;justify-content:center;background:#1b1a17;color:#fff}</style>${more}</head><body><div id="storybook-root">${body}</div></body></html>`;
  const [one, two = one, three = one] = Object.values(src), img = (s) => `<img src="${s}" alt="">`;
  const evil = '<script>window.top.hacked=1;document.title="hacked"</script><img src="https://evil.example/x.png" onerror="top.hacked=2" style="height:0"><iframe src="https://evil.example/"></iframe><svg onload="top.hacked=3" width="0" height="0"></svg>';
  const screens = {
    'screens-home--default': page(`<h1>Hungry?</h1>${img(one)}<button>Glazed donut</button><a class="b" href="https://evil.example/away">Search</a><button onclick="top.hacked=4">About us</button>`),
    'screens-search--default': page(`<h1>Search</h1><button>Glazed donut</button><button>Strawberry cupcake</button>${img(two)}`),
    'screens-snack--default': page(`${img(one)}<h1>Glazed donut</h1><p>Fried this morning, with a sugar glaze.</p><button class="go">Add to cart</button>`),
    'screens-cart--default': page(`<h1>Your cart</h1><button>Glazed donut <span>$3.20</span></button><button>Strawberry cupcake <span>$2.98</span></button><button class="go">Checkout</button>`),
    'screens-delivery--default': page('<h1>Where to?</h1><button>Home</button><button>Work</button><button class="go">Continue</button>'),
    'screens-payment--default': page(`<h1>Payment</h1><button>Card ending in 4242</button><button class="go">Pay now</button>${evil}`, '<meta http-equiv="refresh" content="0;url=https://evil.example/"><link rel="stylesheet" href="https://evil.example/x.css">'),
    'screens-order-placed--default': page(`${img(three)}<h1>It’s on the way</h1><p>About 20 minutes.</p>`),
    'screens-payment--declined': page('<h1>Card declined</h1><p>Try another card.</p><div id="terms" data-jc-scroll="0 40" style="height:60px;overflow:auto"><p style="height:400px">Terms</p></div><button class="go">Try again</button>'),
  };
  const NAMES = { 'screens-order-placed--default': 'Order placed' };
  const stories = Object.fromEntries(Object.keys(screens).map((id) => { const [part, name] = id.slice(8).split('--'), up = (t) => t[0].toUpperCase() + t.slice(1); return [id, { id, title: `Screens/${NAMES[id] ?? up(part)}`, name: up(name) }]; }));
  return { v: 1, slug: 'order-a-snack', journey, prints: Object.fromEntries(Object.keys(screens).map((id) => [id, `${id}-1`])), stories, screens, assets };
}

/* ---------- The server ---------- */

export function startServer(port, bundle) {
  const { rewrites, headers } = JSON.parse(read('vercel.json'));
  /** What a test can look at and change. `trouble` holds an answer for the next call to a path. */
  const world = {
    password: 'donuts for all', packed: gzipSync(JSON.stringify(bundle)), code: 'KMPT-4827', approved: false, calls: [], buy: false, trouble: {}, tries: 0,
    /** The real server of tests/real.mjs, once `world.account()` started one. It answers for the account, and for the links that are on it. */
    real: null,
  };
  /**
   * A new database with Robin in it, who signs in with the token `good`, and with a team that paid and has five links.
   * `id('Refund a ticket')` is a link's id, `team` the team's, `storybook` the token of Robin's Storybook, and `join('Mia')` puts somebody in the team.
   */
  // Polar, once `world.buy` is on. Before that nobody can buy.
  const shop = { product: 'team', secret: 'whsec_test', get only() { return world.buy ? undefined : 'nobody'; }, start: async () => 'https://polar.sh/checkout/polar_c_test', offer: () => world.offer ?? null, portal: 'https://polar.sh/hellosaiful/portal' };
  world.account = async () => {
    const real = await startReal({ site: `http://localhost:${port}`, shop }), { sql, ask } = real, robin = real.person('Robin Doe');
    real.people.set('good', real.people.get(robin));
    const { team: { id: team } } = await ask('GET', '/me', { as: 'good' }), storybook = await real.addon('good'), ids = {};
    await ask('POST', '/team/name', { as: 'good', body: { name: 'Snack Shop' } });
    await real.pay(team, 27);
    for (const [name, slug, screens, views, made, updated] of [
      ['Order a snack', 'order-a-snack', 9, 14, 20, 1], ['Sign up and choose a plan', 'sign-up', 12, 3, 30, 9], ['Book a table for a large group on a holiday', 'book-a-table', 1, 1, 60, 48],
      ['Refund a ticket', 'refund', 6, 0, 80, 70], ['Invite the team', 'invite', 4, 27, 500, 400],
    ]) {
      ids[name] = (await real.publish(storybook, world.packed, { name, slug, screens, password: 'donuts for all' })).id;
      await sql('update public.shares set views = $2, created_at = now() - make_interval(days => $3), updated_at = now() - make_interval(days => $4) where id = $1', [ids[name], views, made, updated]);
    }
    const join = async (name, token) => {
      // The token that `person` makes has the name in it, and not every name fits in a header.
      const as = token ?? `member-${real.people.size}`;
      real.people.set(as, real.people.get(real.person(name)));
      // Their own team comes first in the list. Here both can be made in the same millisecond, so it gets a day.
      await ask('GET', '/me', { as });
      await sql("update public.members set created_at = now() - interval '1 day' where user_id = $1", [real.people.get(as).id]);
      const { url } = await ask('POST', '/team/invite', { as: 'good' });
      await ask('POST', '/invite/join', { as, body: { invite: url.split('#join=')[1] } });
      return as;
    };
    /** A client who opens a link, and gives a way to call the server as them. */
    const client = async (link, name) => {
      const { pass } = await ask('POST', `/view/${link}`, { body: { password: 'donuts for all' } }), { guest } = await ask('POST', `/view/${link}/name`, { body: { pass, name } });
      return (act, body) => ask('POST', `/view/${link}/${act}`, { body: { pass, guest, ...body } });
    };
    return world.real = Object.assign(real, { team, storybook, join, client, id: (name) => ids[name] });
  };
  const api = async (method, path, body, token) => {
    const no = (status, error, message) => [status, { error, message }];
    const key = `${method} ${path}`;
    world.calls.push([key, body]);
    if (world.trouble[key]) return world.trouble[key];
    const [, what, id] = path.split('/');
    if (world.real && what !== 'connect' && id !== 'abc123') {
      const r = await world.real.handle(new Request(`https://x.test/api${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: method === 'GET' ? undefined : JSON.stringify(body) }));
      return [r.status, await r.json()];
    }
    const user = token === 'good';
    if (what === 'view') {
      if (id !== 'abc123') return no(404, 'gone', 'This link doesn’t work any more.');
      const right = body.pass ? body.pass === `pass-${world.password}` : body.password === world.password, feedback = { version: 1, updatedAt: '2027-01-01T12:00:00.000Z', comments: [], removed: [], approvals: [] };
      if (path.endsWith('/feedback')) return right ? [200, { ...feedback, me: null }] : no(401, 'wrong_password', 'The password has changed.');
      if (right) return [200, { version: 1, feedback, me: null, history: false, name: 'Order a snack', file: `https://wobuklmwuoxwewnruevo.supabase.co/storage/v1/object/sign/bundles/abc123?token=x`, pass: `pass-${world.password}` }];
      // The page first asks without a password, in case the link has none. That is not a try.
      if (!body.pass && body.password === undefined) return no(401, 'wrong_password', 'This link has a password.');
      return ++world.tries > 10 ? no(429, 'too_many', 'Too many tries.') : no(401, 'wrong_password', 'That isn’t the password.');
    }
    if (!user) return no(401, 'signed_out', 'Sign in again.');
    if (path === '/me') return [200, { user: { name: 'Robin Doe' }, team: { id: 't1', name: 'Snack Shop', role: 'owner', paid: true, until: '2027-12-30T12:00:00.000Z' } }];
    if (path === '/connect/info') return body.code === world.code ? [200, { code: world.code, startedAt: new Date(Date.now() - 70e3).toISOString() }] : no(404, 'code_gone', 'This code has run out.');
    if (path === '/connect/approve') { if (body.code !== world.code) return no(404, 'code_gone', 'This code has run out.'); world.approved = true; return [200, { ok: true }]; }
    return no(404, 'gone', 'Not here.');
  };
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    for (const h of headers) if (pattern(h.source).test(path)) for (const { key, value } of h.headers) res.setHeader(key, value);
    // As on Vercel: a file comes first, then the first rewrite that fits.
    let found = file(normalize(path));
    if (!found) for (const { source, destination } of rewrites) {
      const m = pattern(source).exec(path);
      if (!m) continue;
      if (destination.startsWith('http')) {
        const to = destination.replace(/:(\w+)\*/, (_, n) => m.groups[n] ?? '').split('/functions/v1/api')[1];
        let raw = '';
        for await (const part of req) raw += part;
        const [status, said] = await api(req.method, to, raw ? JSON.parse(raw) : {}, /^Bearer (\S+)/.exec(req.headers.authorization ?? '')?.[1]);
        return res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(said));
      }
      found = file(destination);
      break;
    }
    if (!found) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'content-type': TYPES[extname(found[1])] ?? 'application/octet-stream' }).end(found[0]);
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done({ world, close: () => server.close() })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startServer(6223, makeBundle());
  console.log('http://localhost:6223/s/abc123, but the file behind it comes from Supabase, so only tests/pages.mjs opens it.');
}
