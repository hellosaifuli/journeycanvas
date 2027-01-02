/**
 * Serves site/ the way Vercel does, by the rewrites and headers in vercel.json, with a server that follows docs/hosted-links.md but keeps everything in memory.
 * The tests use it, and `node tests/pages-server.mjs` leaves it running to look at the pages by hand.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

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
  const now = Date.now(), at = (days) => new Date(now - days * 864e5).toISOString();
  /** What a test can look at and change. `trouble` holds an answer for the next call to a path. */
  const world = {
    password: 'donuts for all', packed: gzipSync(JSON.stringify(bundle)), code: 'KMPT-4827', approved: false, calls: [], paid: true, until: '2027-12-30T12:00:00.000Z', buy: false, trouble: {}, tries: 0,
    shares: [
      { id: 'abc123', name: 'Order a snack', slug: 'order-a-snack', screens: 9, bytes: 812345, views: 14, createdAt: at(20), updatedAt: at(1) },
      { id: 'def456', name: 'Sign up and choose a plan', slug: 'sign-up', screens: 12, bytes: 912345, views: 3, createdAt: at(30), updatedAt: at(9) },
      { id: 'ghi789', name: 'Book a table for a large group on a holiday', slug: 'book-a-table', screens: 1, bytes: 112345, views: 1, createdAt: at(60), updatedAt: at(48) },
      { id: 'jkl012', name: 'Refund a ticket', slug: 'refund', screens: 6, bytes: 312345, views: 0, createdAt: at(80), updatedAt: at(70) },
      { id: 'mno345', name: 'Invite the team', slug: 'invite', screens: 4, bytes: 212345, views: 27, createdAt: at(500), updatedAt: at(400) },
    ],
  };
  const api = (method, path, body, user) => {
    const no = (status, error, message) => [status, { error, message }];
    const key = `${method} ${path}`;
    world.calls.push([key, body]);
    if (world.trouble[key]) return world.trouble[key];
    const [, what, id, act] = path.split('/');
    if (what === 'view') {
      if (id !== 'abc123') return no(404, 'gone', 'This link doesn’t work any more.');
      if (body.pass ? body.pass === `pass-${world.password}` : body.password === world.password) return [200, { name: 'Order a snack', file: `https://wobuklmwuoxwewnruevo.supabase.co/storage/v1/object/sign/bundles/abc123?token=x`, pass: `pass-${world.password}` }];
      return ++world.tries > 10 ? no(429, 'too_many', 'Too many tries.') : no(401, 'wrong_password', 'That isn’t the password.');
    }
    if (!user) return no(401, 'signed_out', 'Sign in again.');
    if (path === '/me') return [200, { user: { name: 'Robin Doe' }, team: { id: 't1', name: 'Snack Shop', paid: world.paid, until: world.until, buy: world.buy } }];
    if (path === '/checkout') return [200, { url: 'https://polar.sh/checkout/polar_c_test' }];
    if (path === '/connect/info') return body.code === world.code ? [200, { code: world.code, startedAt: new Date(Date.now() - 70e3).toISOString() }] : no(404, 'code_gone', 'This code has run out.');
    if (path === '/connect/approve') { if (body.code !== world.code) return no(404, 'code_gone', 'This code has run out.'); world.approved = true; return [200, { ok: true }]; }
    if (path === '/disconnect') return [200, { ok: true }];
    if (path === '/shares' && method === 'GET') return [200, { shares: world.shares.map((s) => ({ ...s, url: `https://journeycanvas.hellosaiful.com/s/${s.id}` })) }];
    if (what === 'shares' && act === 'password') return body.password?.length >= 8 ? [200, { ok: true }] : no(400, 'bad_password', 'Use at least 8 characters.');
    if (what === 'shares' && method === 'DELETE') { world.shares = world.shares.filter((s) => s.id !== id); return [200, { ok: true }]; }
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
        const [status, said] = api(req.method, to, raw ? JSON.parse(raw) : {}, /^Bearer good/.test(req.headers.authorization ?? ''));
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
