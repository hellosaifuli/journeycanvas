/**
 * Opens the pages for links with a password in a real browser: /s/<id>, /connect and /account.
 *
 *   npm --prefix share-src ci && npm --prefix share-src run build && node tests/pages.mjs
 *   node tests/pages.mjs --no-storybook          without the frozen copy of the sample app, which needs its Storybook on port 6222
 *   node tests/pages.mjs --only account          one part: headers, link, file, copy, connect or account
 *   node tests/pages.mjs --shots /some/folder      also takes pictures, 1440 and 390 wide
 *
 * CHROMIUM=/path/to/chrome uses that browser instead of Playwright's own.
 * The server here is tests/pages-server.mjs. Whatever goes to Supabase is answered by this file.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { BAD_ASSETS, attacks } from './freeze-pages.mjs';
import { makeBundle, startServer } from './pages-server.mjs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const only = arg('only'), want = (part) => !only || only === part;
const shots = arg('shots'), port = 6221, base = `http://localhost:${port}`, SUPABASE = 'https://wobuklmwuoxwewnruevo.supabase.co';
if (shots) mkdirSync(shots, { recursive: true });

let failed = 0, passed = 0;
const check = (name, ok, more = '') => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name, ok ? '' : more); };
const soon = async (test, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ } return false; };
const expect = async (name, test, ms) => check(name, await soon(test, ms));

const bundle = makeBundle(), { world, close } = await startServer(port, bundle), browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const { packed } = world;
const fresh = () => { Object.assign(world, { password: 'donuts for all', trouble: {}, tries: 0, approved: false, calls: [], buy: false, offer: null, packed: packed, code: 'KMPT-4827', real: null }); };

/** A new tab in a new browser window, for who has the token `as`. `auth` collects what it sends to Supabase, `out` whatever tried to go anywhere else, and `asked` every address. */
async function tab({ as = 'good', ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...(shots && { deviceScaleFactor: 2 }), ...options }), page = await context.newPage();
  const seen = { auth: [], out: [], errors: [], file: 'ok', deny: false, challenge: '', asked: [], said: [] };
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('request', (r) => seen.asked.push(r.url()));
  page.on('console', (m) => seen.said.push(m.text()));
  await context.route((url) => url.origin !== base && !/^(blob|data):/.test(url.href), async (route) => {
    const r = route.request(), url = new URL(r.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (url.origin !== SUPABASE) { seen.out.push(r.url()); return route.abort(); }
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.startsWith('/storage/')) {
      if (seen.file === 'late') { seen.file = 'ok'; return route.fulfill({ status: 400, headers: cors, body: '{}' }); }
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/gzip' }, body: seen.file === 'damaged' ? Buffer.from('not a file') : world.packed });
    }
    seen.auth.push([r.method(), url.pathname + url.search, r.postDataJSON?.() ?? null, r.headers()]);
    if (url.pathname === '/auth/v1/authorize') {
      seen.challenge = url.searchParams.get('code_challenge');
      return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get('redirect_to')}?${seen.deny ? 'error=access_denied&error_description=No' : 'code=5d0e3b1c-8a51-4c9c-9b0c-2f6b1f7f1a11'}` } });
    }
    if (url.pathname === '/auth/v1/token') {
      const b = r.postDataJSON(), right = b.refresh_token ? b.refresh_token === 'refresh' : createHash('sha256').update(b.code_verifier).digest('base64url') === seen.challenge;
      return route.fulfill({ status: right ? 200 : 400, headers: cors, json: right ? { access_token: as, refresh_token: 'refresh', expires_in: 3600 } : { error_code: 'bad_code_verifier' } });
    }
    return route.fulfill({ status: 204, headers: cors });
  });
  return { page, context, seen };
}
const h1 = (page) => page.locator('h1').first().textContent();
const picture = (page, name) => shots && page.waitForTimeout(900).then(() => page.screenshot({ path: join(shots, `${name}.png`) }));
const type = async (page, password) => { await page.fill('#password', password); await page.keyboard.press('Enter'); };

/* ---------- The rules ---------- */
if (want('headers')) {
  console.log('Headers');
  const get = async (path) => (await fetch(base + path)).headers;
  for (const path of ['/s', '/s/', '/s/abc123', '/s/abc123/', '/s/app.js', '/connect', '/connect/', '/connect/connect.js', '/account', '/account/team.js', '/account/account.css']) {
    const h = await get(path);
    check(`${path} has the strict rules`, /default-src 'none'/.test(h.get('content-security-policy')) && !/script-src[^;]*unsafe/.test(h.get('content-security-policy')) && h.get('referrer-policy') === 'no-referrer' && /noindex/.test(h.get('x-robots-tag')) && h.get('x-content-type-options') === 'nosniff');
  }
  check('the rest of the site keeps its own', !(await get('/')).get('content-security-policy') && !(await get('/styles.css')).get('x-robots-tag'));
}

/* ---------- The shared page ---------- */
if (want('link')) for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } })) {
  console.log(`A link with a password, ${size}`);
  fresh();
  const { page, seen } = await tab(options);
  await page.goto(`${base}/s/abc123`);
  await expect('asks for the password', async () => /Type the password/.test(await h1(page)));
  check('no name before the password is right', !/snack/i.test(await page.content()) && !/snack/i.test(await page.title()));
  check('the keyboard is in the box', await page.evaluate(() => document.activeElement.id === 'password'));
  check('nothing scrolls sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await picture(page, `s-password-${size}`);
  await type(page, 'nope nope');
  await expect('says that a password is wrong', async () => /isn’t the password/.test(await page.textContent('#note')));
  check('and goes on in the box', await page.evaluate(() => document.activeElement.id === 'password'));
  await picture(page, `s-wrong-${size}`);
  world.trouble['POST /view/abc123'] = [429, { error: 'too_many', message: '' }];
  await type(page, 'nope nope');
  await expect('says when there were too many tries', async () => /Too many tries/.test(await page.textContent('#note')));
  await picture(page, `s-too-many-${size}`);
  world.trouble = {};
  await type(page, 'donuts for all');
  await expect('opens the journey', () => page.locator('.jc-canvas').isVisible());
  await expect('the title has its name', async () => (await page.title()) === 'Order a snack, Journey Canvas');
  await expect('the screens show', async () => (await page.locator('.jc-live[data-state=shown]').count()) >= (size === '1440' ? 6 : 1));
  check('nothing to change the journey with', !(await page.getByRole('button', { name: 'Add screens' }).count()));
  check('no way back to stories, no Share', !(await page.getByRole('button', { name: /Back to your stories|Share/ }).count()));
  await picture(page, `s-canvas-${size}`);

  // The frames: same address, so the page can read them, but nothing in them runs.
  check('the frames are locked', await page.evaluate(() => [...document.querySelectorAll('.jc-live iframe')].every((f) => f.src.startsWith('blob:') && f.getAttribute('sandbox') === 'allow-same-origin' && f.contentDocument?.getElementById('storybook-root'))));
  check('pictures in the screens load', await page.evaluate(() => [...document.querySelectorAll('.jc-live iframe')].flatMap((f) => [...f.contentDocument.querySelectorAll('#storybook-root > img:first-child')]).some((i) => i.naturalWidth > 0)));

  if (size === '1440') await expect('a part that was scrolled is scrolled again', () => page.evaluate(() => [...document.querySelectorAll('.jc-live iframe')].some((f) => f.contentDocument.getElementById('terms')?.scrollTop === 40)));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frame = page.frameLocator('.jc-device iframe');
  await expect('plays the first screen', () => frame.getByRole('heading', { name: 'Hungry?' }).isVisible());
  await picture(page, `s-play-${size}`);
  await frame.getByRole('button', { name: 'Glazed donut' }).click();
  await expect('pressing a button in a screen goes on', () => frame.getByRole('button', { name: 'Add to cart' }).isVisible());
  check('the address follows', /#\/play\/snack$/.test(page.url()));
  await page.reload();
  await expect('a reload doesn’t ask again and stays on the screen', () => frame.getByRole('button', { name: 'Add to cart' }).isVisible());
  await page.goBack();
  await expect('Back in the browser goes back a screen', () => frame.getByRole('heading', { name: 'Hungry?' }).isVisible());
  await page.goto(`${base}/s/abc123#/play/payment`);
  await expect('the screen made by hand opens', () => frame.getByRole('button', { name: 'Pay now' }).isVisible());
  await page.waitForTimeout(400);
  check('and could do nothing', await page.evaluate(() => window.hacked === undefined && document.title === 'Order a snack, Journey Canvas') && !seen.out.length, seen.out.join(' '));
  await page.goto(`${base}/s/abc123#/play/placed`);
  await page.getByRole('button', { name: 'Review and approve' }).last().click();
  await expect('the end of a path opens the review', () => page.getByText('Not approved yet.').isVisible());
  await picture(page, `s-review-${size}`);

  world.password = 'a new one';
  await page.reload();
  await expect('asks again when the password has changed', async () => /once more/.test(await page.textContent('#note')));
  await page.goto(`${base}/s/abc123/`);
  await expect('a slash at the end is fine', () => page.locator('#password').isVisible());
  world.password = 'donuts for all';
  await type(page, 'donuts for all');
  await expect('and opens too', () => page.locator('.jc-canvas').isVisible());
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));

  for (const [name, set, title] of [
    ['gone', () => { world.trouble['POST /view/abc123'] = [404, { error: 'gone', message: '' }]; }, /link doesn’t work/],
    ['damaged', () => { seen.file = 'damaged'; }, /can’t be opened/],
    ['down', () => { world.trouble['POST /view/abc123'] = [500, {}]; }, /isn’t working right now/],
  ]) {
    fresh(); seen.file = 'ok'; set();
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('about:blank'); await page.goto(`${base}/s/abc123`);
    if (name === 'damaged') await type(page, 'donuts for all');
    await expect(`state: ${name}`, async () => title.test(await h1(page)));
    await picture(page, `s-${name}-${size}`);
  }
  world.trouble = {};
  await page.getByRole('button', { name: 'Try again' }).click();
  await type(page, 'donuts for all');
  await expect('Try again goes on, and the password opens it', () => page.locator('.jc-canvas').isVisible());
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('about:blank'); await page.goto(`${base}/s/abc123`);
  await page.locator('#password').waitFor();
  await page.context().setOffline(true);
  await type(page, 'donuts for all');
  await expect('state: offline', async () => /offline/.test(await h1(page)));
  await picture(page, `s-offline-${size}`);
  await page.context().setOffline(false);
  seen.file = 'late';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect('asks once more when the address of the file ran out', () => page.locator('.jc-canvas').isVisible());
  await page.context().close();
}

/* ---------- A file made by hand ---------- */
if (want('file')) {
  console.log('A file made by hand');
  const open = async (change, options) => {
    fresh();
    const b = structuredClone(bundle), t = await tab(options);
    change(b);
    world.packed = gzipSync(JSON.stringify(b));
    return t;
  };
  const HOME = 'screens-home--default', body = (html) => `<body><div id="storybook-root"><h1>Hungry?</h1>${html}</div></body>`;
  for (const [name, change, shows] of [
    ['fields named like functions', (b) => { b.screens[HOME] = body('<form><input name="attributes"><input name="childNodes"></form>'); }, true],
    ['styles that go too deep', (b) => { b.screens[HOME] = body(`<style>${'url("" '.repeat(200_000)}</style>`); }, true],
    ['a story with the name of a function', (b) => { b.journey.screens[0].story = 'constructor'; }, false],
    ['a picture that is not one', (b) => { b.assets['a'.repeat(32)] = 'data:image/png;base64,AAAAA'; }, false],
    ['100000 cards', (b) => { b.journey.screens = Array.from({ length: 100_000 }, (_, i) => ({ id: `s${i}`, x: i, y: 0, missing: 'x' })); }, false],
  ]) {
    const { page, context, seen } = await open(change);
    await page.goto(`${base}/s/abc123`);
    await type(page, 'donuts for all');
    if (shows) await expect(`${name}: the journey still shows`, async () => (await page.locator('.jc-live[data-state=shown]').count()) >= 6);
    else await expect(`${name}: says that the file is damaged`, async () => /can’t be opened/.test(await h1(page)));
    check(`${name}: no errors in the page`, !seen.errors.length, seen.errors.join(' '));
    await context.close();
  }

  // Every attack on the page itself, under its real rules. Once as in Safari, where the frames have no sandbox.
  const list = attacks('https://evil.example/x'), good = Object.fromEntries(Object.entries(BAD_ASSETS).filter(([, v]) => /^data:image/.test(v)));
  for (const locked of [true, false]) for (let from = 0; from < list.length; from += 80) {
    const part = list.slice(from, from + 80), ids = part.map((_, i) => `bad-${i}--x`);
    const { page, context, seen } = await open((b) => {
      Object.assign(b.assets, good);
      b.screens = Object.fromEntries(part.map(([, html], i) => [ids[i], html]));
      b.stories = Object.fromEntries(ids.map((id) => [id, { id, title: `Bad/${id}`, name: 'X' }]));
      b.journey = { ...b.journey, comments: [], approvals: [], links: [], screens: ids.map((story, i) => ({ id: `s${i}`, story, x: (i % 16) * 240, y: Math.floor(i / 16) * 480 })) };
    });
    if (!locked) await page.addInitScript(() => { const send = EventTarget.prototype.dispatchEvent; EventTarget.prototype.dispatchEvent = function (e) { return this.nodeType === 9 && e.type === 'click' ? true : send.call(this, e); }; });
    const went = [];
    context.on('page', () => went.push('a new window'));
    page.on('dialog', (d) => { went.push('a dialog'); void d.dismiss(); });
    page.on('framenavigated', (f) => { if (f !== page.mainFrame() && !/^(about|blob):/.test(f.url())) went.push(f.url()); });
    await page.goto(`${base}/s/abc123`);
    await type(page, 'donuts for all');
    const what = `attacks ${from + 1} to ${from + part.length}, ${locked ? 'with' : 'without'} the sandbox`;
    await expect(`${what}: all are on the canvas`, async () => (await page.locator('.jc-live[data-state=shown]').count()) === part.length, 20_000);
    const says = await page.evaluate(async () => {
      const before = [location.href, sessionStorage.length, localStorage.length].join(), frames = [...document.querySelectorAll('.jc-live iframe')];
      const all = (r) => [...r.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? all(e.shadowRoot) : [])]);
      for (const f of frames) for (const e of all(f.contentDocument)) try { e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); e.focus?.(); e.click?.(); } catch { /* a field with the name of a function */ }
      await new Promise((r) => setTimeout(r, 500));
      return { hit: window.hit ?? 0, inside: frames.filter((f) => f.contentWindow.hit).length, locks: new Set(frames.map((f) => f.getAttribute('sandbox'))).size, lock: frames[0].getAttribute('sandbox'), same: before === [location.href, sessionStorage.length, localStorage.length].join() };
    });
    check(`${what}: nothing ran, nothing moved`, !says.hit && !says.inside && says.same && says.locks === 1 && says.lock === (locked ? 'allow-same-origin' : null) && !went.length, JSON.stringify([says, went]));
    check(`${what}: nothing was asked for`, !seen.out.length, seen.out.join(' '));
    await context.close();
  }
  fresh();
}

/* ---------- A real copy ---------- */
if (want('copy') && !process.argv.includes('--no-storybook')) {
  console.log('The sample app, frozen from its Storybook');
  fresh();
  const root = fileURLToPath(new URL('..', import.meta.url)), storybook = 'http://localhost:6222';
  const code = (await build({ stdin: { contents: "export { makeBundle } from './src/share/freeze';", resolveDir: root, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'JC', write: false, target: 'es2022' })).outputFiles[0].text;
  const sb = spawn('npx', ['storybook', 'dev', '-p', '6222', '--ci', '--no-open', '--exact-port'], { cwd: join(root, 'example'), detached: true, stdio: 'ignore' });
  let real;
  try {
    if (!await soon(async () => (await fetch(`${storybook}/index.json`)).ok, 90_000)) throw new Error('Storybook did not start.');
    const stories = (await (await fetch(`${storybook}/index.json`)).json()).entries, maker = await browser.newPage();
    await maker.goto(`${storybook}/iframe.html?id=screens-home--default&viewMode=story`);
    await maker.addScriptTag({ content: code });
    real = await maker.evaluate((wish) => JC.makeBundle(wish), { slug: 'order-a-snack', journey: bundle.journey, prints: {}, stories, comments: false, base: `${storybook}/` });
    await maker.close();
  } catch (e) { check('makes a copy', false, e.message); } finally { try { process.kill(-sb.pid); } catch { /* already gone */ } }
  // Storybook is off from here on, so whatever shows comes out of the file.
  if (real) for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } })) {
    world.packed = gzipSync(JSON.stringify(real));
    const { page, seen } = await tab(options), journey = bundle.journey, /* A person can only press a screen that shows. */ press = (label) => page.frameLocator('.jc-device iframe[data-shown]').locator('#storybook-root').getByRole('button', { name: label, exact: true }).or(page.frameLocator('.jc-device iframe[data-shown]').locator('#storybook-root').getByRole('link', { name: label, exact: true })).first();
    await page.goto(`${base}/s/abc123`);
    await type(page, 'donuts for all');
    const cards = journey.screens.filter((s) => s.story).length;
    if (size === '1440') await expect('every screen is on the canvas', async () => (await page.locator('.jc-live[data-state=shown]').count()) === cards);
    else await expect('the canvas shows', () => page.locator('.jc-live[data-state=shown]').first().isVisible());
    check('with its text and its pictures', await page.evaluate(async () => { const docs = [...document.querySelectorAll('.jc-live iframe')].map((f) => f.contentDocument); await Promise.all(docs.flatMap((d) => [...d.images]).map((i) => i.decode().catch(() => {}))); const all = docs.flatMap((d) => [...d.images]); return docs.every((d) => d.getElementById('storybook-root')?.innerText.trim()) && all.length > 0 && all.every((i) => i.naturalWidth > 1); }));
    await picture(page, `real-canvas-${size}`);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    const path = ['home'];
    for (const [to, label] of [['snack', 'Glazed donut'], ['cart', 'Add to cart'], ['delivery', 'Checkout'], ['payment', 'Continue'], ['placed', 'Pay now']]) {
      if (path.length === 1) await picture(page, `real-play-${size}`);
      try { await press(label).click({ timeout: 6000 }); } catch (e) { check(`${path.at(-1)} has a button “${label}”`, false, e.message.split('\n')[0]); break; }
      if (!await soon(() => page.url().endsWith(`#/play/${to}`))) { check(`“${label}” leads to ${to}`, false, page.url()); break; }
      path.push(to);
    }
    check('its own buttons lead from the first screen to the last', path.at(-1) === 'placed', path.join(' > '));
    await expect('where the path ends', () => page.getByText('This path ends here.').first().isVisible());
    await picture(page, `real-end-${size}`);
    check('nothing asked for from outside, and no errors', !seen.out.length && !seen.errors.length, [...seen.out, ...seen.errors].join(' '));
    await page.context().close();
  }
  fresh();
}

/* ---------- Connecting ---------- */
if (want('connect')) for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } })) {
  console.log(`Connecting, ${size}`);
  fresh();
  const { page, seen } = await tab(options);
  await page.goto(`${base}/connect`);
  await expect('without a code it says where to start', async () => /Start in your Storybook/.test(await h1(page)));
  await page.goto(`${base}/connect?code=KMPT-4827`);
  await expect('asks to sign in', () => page.getByRole('heading', { name: 'Connect your Storybook' }).isVisible());
  await picture(page, `connect-sign-in-${size}`);
  seen.deny = true;
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await expect('says when signing in didn’t work', () => page.getByText('Signing in didn’t work').isVisible());
  seen.deny = false;
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await expect('comes back with the code to compare', async () => (await page.textContent('.code')) === 'KMPT-4827');
  const [, address] = seen.auth.filter(([, p]) => p.startsWith('/auth/v1/authorize')).at(-1), q = new URL(SUPABASE + address).searchParams;
  check('the sign-in address is right', q.get('provider') === 'github' && q.get('redirect_to') === `${base}/connect` && q.get('code_challenge_method') === 's256' && q.get('code_challenge').length === 43);
  const [, , , sent] = seen.auth.find(([, p]) => p.startsWith('/auth/v1/token'));
  check('the token call carries the public key', sent.apikey?.startsWith('sb_publishable_'));
  check('the sign-in code is out of the address', page.url() === `${base}/connect?code=KMPT-4827`);
  check('warns about a link from somebody else', await page.getByText('Did somebody send you this link? Close this tab.').isVisible());
  await page.waitForTimeout(300);
  check('never connects by itself', !world.approved && !world.calls.some(([c]) => /approve/.test(c)));
  await picture(page, `connect-confirm-${size}`);
  await page.getByRole('button', { name: 'Yes, connect' }).click();
  await expect('connects', () => page.getByText('You can close this tab.').isVisible());
  check('on the server too', world.approved);
  await picture(page, `connect-done-${size}`);
  world.code = 'XXXX-XXXX';
  await page.goto(`${base}/connect?code=KMPT-4827`);
  await expect('says when a code has run out', async () => /run out/.test(await h1(page)));
  await picture(page, `connect-gone-${size}`);
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  await page.context().close();
}

/* ---------- The account ---------- */
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const date = (days, year) => { const d = new Date(Date.now() + days * 864e5), t = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); return year ? t : t.replace(` ${new Date().getFullYear()}`, ''); };
const narrow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const focus = (page) => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);
const signIn = async (page, path = '/account') => { await page.goto(base + path); await page.getByRole('button', { name: 'Sign in with GitHub' }).click(); };
const inMenu = async (page, button, name) => { await page.getByRole('button', { name: button }).click(); await page.locator('.menu:visible').getByRole('button', { name, exact: true }).click(); };
const inBox = (page, name) => page.locator('dialog').getByRole('button', { name, exact: true }).click();
const row = (page, name) => page.locator('.strand').filter({ hasText: name });
const called = (call, test = () => true) => world.calls.some(([c, b]) => c === call && test(b));

if (want('account')) for (const [size, options] of Object.entries({ 1440: {}, 390: PHONE })) {
  console.log(`The account, ${size}`);
  fresh();
  const real = await world.account(), snack = real.id('Order a snack'), { page, context, seen } = await tab(options);
  await signIn(page);
  await expect('lists the links', async () => (await page.locator('.strand').count()) === 5);
  check('with the team and its plan', await page.getByText('Snack Shop').isVisible() && /Team plan until \d+ \w+ \d{4}/.test(await page.textContent('.plan .has')));
  await page.getByRole('button', { name: 'Copy link to Order a snack' }).click();
  await expect('answers a press on Copy link', async () => /Copied|Can’t copy/.test(await page.locator('.small').first().textContent()));
  check('nothing scrolls sideways', await narrow(page));
  await picture(page, `account-${size}`);
  const more = (name) => inMenu(page, 'More for Order a snack', name), account = (name) => inMenu(page, /^Account of/, name);
  await more('Change password');
  await page.getByLabel('New password').fill('cupcakes');
  await picture(page, `account-password-${size}`);
  await inBox(page, 'Change password');
  await expect('changes a password', () => called(`POST /shares/${snack}/password`, (b) => b.password === 'cupcakes'));
  await expect('and closes the box', async () => !(await page.locator('dialog').count()));
  await more('Delete');
  check('asks before it deletes', !world.calls.some(([c]) => c.startsWith('DELETE')) && await page.getByText('Delete Order a snack?').isVisible());
  await picture(page, `account-delete-${size}`);
  await page.keyboard.press('Escape');
  await expect('gives the keyboard back to the button', async () => (await focus(page)) === 'More for Order a snack');
  await expect('Escape keeps it', async () => !(await page.locator('dialog').count()) && (await page.locator('.strand').count()) === 5);
  await more('Delete');
  world.trouble[`DELETE /shares/${snack}`] = [500, { error: 'down', message: 'That didn’t work. Try again.' }];
  await inBox(page, 'Delete');
  await expect('says when deleting didn’t work', () => page.getByText('That didn’t work. Try again.').isVisible());
  world.trouble = {};
  await inBox(page, 'Delete');
  await expect('deletes, says so, and goes back to the title', async () => (await page.locator('.strand').count()) === 4 && await page.getByText('Order a snack is deleted.').isVisible() && await page.evaluate(() => document.activeElement.tagName === 'H1'));
  await account('Disconnect Storybook');
  await picture(page, `account-disconnect-${size}`);
  await inBox(page, 'Cancel');
  check('asks before it disconnects', !called('POST /disconnect'));
  await account('Disconnect Storybook');
  await inBox(page, 'Disconnect');
  await expect('disconnects every Storybook, and says so', async () => called('POST /disconnect') && await page.getByText('Every Storybook is disconnected.').isVisible());
  check('the links stay', (await page.locator('.strand').count()) === 4);
  // An hour later the sign-in has run out, and a new one is asked for quietly.
  await page.evaluate(() => { const k = 'journey-canvas/session', s = JSON.parse(sessionStorage.getItem(k)); sessionStorage.setItem(k, JSON.stringify({ ...s, access: 'old', until: 0 })); });
  seen.auth.length = 0;
  await real.pay(real.team, -5);
  await page.reload();
  await expect('renews the sign-in, and says when the plan is over', async () => /Team plan ended \d/.test(await page.textContent('.plan .has')) && await page.getByText('Your links are offline.').isVisible());
  check('with one new sign-in for all calls', seen.auth.filter(([, p]) => p.includes('refresh_token')).length === 1);
  check('each link says that it’s offline, and has nothing to open or copy', (await page.locator('.meta').getByText('Offline').count()) === 4 && !(await page.getByRole('button', { name: /^Copy link/ }).count()) && !(await page.locator('a.name').count()));
  await page.getByRole('button', { name: 'More for Refund a ticket' }).click();
  check('only Delete is left in the menu', (await page.locator('.menu:visible button').allTextContents()).join() === 'Delete');
  await page.keyboard.press('Escape');
  await picture(page, `account-ended-${size}`);
  await real.sql('update public.teams set paid_at = null'); await real.sql('delete from public.shares');
  await page.reload();
  await expect('shows an account without links', () => page.getByRole('heading', { name: 'Make your first journey' }).isVisible());
  check('with three steps to start', (await page.locator('.start li').count()) === 3 && !/soon/i.test(await page.textContent('.start')));
  check('that doesn’t scroll sideways', await narrow(page));
  await page.locator('.cmd').click();
  await expect('copies the command, or selects it', async () => /Copied|Selected/.test(await page.locator('.cmd span').textContent()));
  check('that never paid', await page.getByText('Free plan').isVisible());
  check('and can’t buy yet', !(await page.getByRole('button', { name: 'Get Team' }).count()));

  // Buying. Polar itself is played by an empty page.
  await page.route('https://polar.sh/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Polar</title>' }));
  world.buy = true;
  await page.reload();
  const buy = page.getByRole('button', { name: 'Get Team' }), plan = () => page.textContent('.plan');
  await expect('offers the Team plan once it is for sale', async () => (await buy.isVisible()) && /\$15 a month\. Cancel any time\. Money back for 14 days\./.test(await plan()));
  check('without an offer there is one price', !(await plan()).includes('$12'));
  world.offer = new Date(Date.now() + 80 * 864e5).toISOString();
  await page.reload();
  await expect('says what the launch price becomes, and when', async () => (await buy.isVisible()) && (await plan()).includes(`$12 a month until ${date(80, true)}, then $15.`));
  check('with the button inside its box', await buy.evaluate((b) => b.getBoundingClientRect().right <= b.closest('.plan').getBoundingClientRect().right - 8 && document.documentElement.scrollWidth <= innerWidth));
  await picture(page, `account-buy-${size}`);
  world.trouble['POST /checkout'] = [500, { error: 'server', message: 'Something went wrong on the server.' }];
  await buy.click();
  await expect('says when the checkout can’t start', () => page.getByText('Something went wrong on the server.').isVisible());
  delete world.trouble['POST /checkout'];
  await buy.click();
  await expect('goes to the checkout', async () => page.url() === 'https://polar.sh/checkout/polar_c_test');
  await page.goto(`${base}/account?paid=1`);
  await expect('checks the payment', () => page.getByText('Checking your payment.').isVisible());
  check('a slow payment changes nothing yet', await page.getByText('Free plan').isVisible());
  await real.subscribe(real.team);
  await expect('thanks when the payment is in', () => page.getByText('Thank you. Your team has the Team plan now.').isVisible());
  check('with a clean address, and no button to buy', page.url() === `${base}/account` && !(await buy.count()));
  check('and says when it renews', (await page.textContent('.plan .has')) === `Team plan, renews ${date(30, true)}`);
  const manage = page.locator('.plan a');
  check('with the way to cancel', (await manage.textContent()) === 'Manage plan' && (await manage.getAttribute('href')) === 'https://polar.sh/hellosaiful/portal');
  check('on as little room', await narrow(page));
  await picture(page, `account-plan-${size}`);
  await real.subscribe(real.team, { left: 12, renews: false });
  await page.reload();
  await expect('a cancelled plan says when it ends', async () => (await page.textContent('.plan .has')) === `Team plan until ${date(12, true)}`);
  await real.subscribe(real.team, { left: -2, late: true });
  await page.reload();
  await expect('a failed payment says what to do, and by when', async () => (await plan()).includes(`Your last payment failed`) && (await plan()).includes(`Change your card by ${date(5, true)} to keep your links online.`) && (await manage.textContent()) === 'Change card');
  await picture(page, `account-late-${size}`);
  await real.subscribe(real.team, { left: -9, late: true });
  await page.reload();
  await expect('and after that, how to bring the links back', async () => (await plan()).includes('Change your card to bring your links back.') && !(await buy.count()));
  await real.sql('delete from public.subscriptions');
  delete world.offer;
  world.buy = false;
  await real.sql('update public.teams set paid_at = null');
  await page.reload();
  await page.getByText('Free plan').waitFor();
  await picture(page, `account-empty-${size}`);
  await page.getByRole('link', { name: 'Links' }).click();
  await expect('says there are no links, and what the free plan has', async () => await page.getByRole('heading', { name: 'No links yet' }).isVisible() && /one link at a time, for 30 days, without a password/.test(await page.textContent('.none')));
  await picture(page, `account-none-${size}`);
  await page.getByRole('link', { name: 'See how to start' }).click();
  await expect('and leads back to the steps', async () => (await page.locator('.start li').count()) === 3);
  await page.getByRole('link', { name: 'Team', exact: true }).click();
  await expect('alone in a team without the plan: a friendly page', async () => await page.getByRole('heading', { name: 'It’s just you here' }).isVisible() && /coming soon/i.test(await page.textContent('.none')));
  check('with nothing to press that doesn’t work', !(await page.getByRole('button', { name: 'Invite' }).count()) && !(await page.locator('main :disabled').count()));
  await picture(page, `team-alone-${size}`);
  await account('Sign out');
  await expect('signs out', async () => await page.getByRole('button', { name: 'Sign in with GitHub' }).isVisible() && seen.auth.some(([, p]) => p === '/auth/v1/logout?scope=local'));
  check('nothing stays behind in the browser', await page.evaluate(() => !localStorage.length && !sessionStorage.getItem('journey-canvas/session')));
  await picture(page, `account-signed-out-${size}`);
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  await context.close();
}

/* ---------- What a link says, and going in ---------- */
if (want('account')) for (const [size, options] of Object.entries({ 1440: {}, 390: PHONE })) {
  console.log(`The links of a team, ${size}`);
  fresh();
  const real = await world.account(), snack = real.id('Order a snack'), sign = real.id('Sign up and choose a plan'), table = real.id('Book a table for a large group on a holiday'), refund = real.id('Refund a ticket');
  const spot = { version: 1, screen: 'home', x: .5, y: .5, text: 'Bigger?' }, meta = async (name) => (await row(page, name).locator('.meta > *').allTextContents()).join(' | ');
  for (const name of ['Alex', 'Mia', 'Robin']) { const c = await real.client(snack, name); await c('approve', { version: 1 }); if (name !== 'Robin') await c('comment', spot); if (name === 'Mia') await c('comment', spot); }
  await (await real.client(sign, 'Robin'))('approve', { version: 1 });
  await real.publish(real.storybook, world.packed, { id: sign, name: 'Sign up and choose a plan' });
  const c = await real.client(table, '<img src=x onerror=hacked=1>');
  await c('approve', { version: 1 });
  const { comment } = await c('comment', spot), { guest } = await real.ask('POST', `/shares/${table}/enter`, { as: 'good' });
  await real.ask('POST', `/view/${table}/turn`, { body: { guest, comment, done: true } });
  await real.sql('update public.shares set password_hash = null where id = $1', [refund]);
  const { page, context, seen } = await tab(options);
  await signIn(page);
  await expect('counts the open comments, and says who approved', async () => /3 comments \| Approved by Robin and 2 more \| 9 screens/.test(await meta('Order a snack')));
  check('an approval of an older version is told apart', /^Changed since Robin approved/.test(await meta('Sign up')), await meta('Sign up'));
  check('a resolved comment doesn’t count, and a name is only text', /^Approved by <img src=x onerror=hacked=1>/.test(await meta('Book a table')) && await page.evaluate(() => window.hacked === undefined && !document.querySelector('.strand img')));
  check('a link with nothing says nothing, and a paid one not how long', !/comment|pprove|Online|Offline/.test(await meta('Refund')));
  check('nothing scrolls sideways', await narrow(page));
  await picture(page, `links-${size}`);
  await inMenu(page, 'More for Refund a ticket', 'Add a password');
  await page.locator('dialog input').fill('cupcakes');
  await inBox(page, 'Add password');
  await expect('a link without a password gets one', async () => await page.getByText('Refund a ticket has a password now.').isVisible() && (await focus(page)) === 'More for Refund a ticket');
  await page.getByRole('button', { name: 'More for Refund a ticket' }).click();
  check('and can change it then', await page.locator('.menu:visible').getByRole('button', { name: 'Change password' }).isVisible());
  await picture(page, `links-menu-${size}`);
  await page.keyboard.press('Escape');
  world.trouble[`POST /shares/${snack}/enter`] = [429, { error: 'too_many', message: 'You opened a lot of links.' }];
  await inMenu(page, 'More for Order a snack', 'Open');
  await expect('says when somebody opened too many', async () => await page.getByText('You opened a lot of links.').isVisible() && page.url() === `${base}/account`);
  world.trouble = {};
  // With the keyboard alone: Tab goes through the menu, Enter opens.
  await page.getByRole('button', { name: 'More for Order a snack' }).focus();
  await page.keyboard.press('Enter');
  check('the menu takes the keyboard', (await focus(page)) === 'Open');
  await page.keyboard.press('Tab');
  check('and Tab goes on in it', (await focus(page)) === 'Versions');
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter');
  const key = () => page.evaluate((id) => sessionStorage.getItem(`journey-canvas/guest/${id}`), snack);
  await expect('Open goes to the link in this tab', () => page.url() === `${base}/s/${snack}`);
  const first = await key();
  check('with a key that opens it', !!first && (await real.ask('POST', `/view/${snack}`, { body: { guest: first } })).me?.team === true);
  await page.goBack();
  await expect('Back leads to the links', async () => (await page.locator('.strand').count()) === 5);
  await inMenu(page, 'More for Order a snack', 'Versions');
  await expect('Versions goes there with its own address, and a new key', async () => page.url() === `${base}/s/${snack}#versions` && !!(await key()) && (await key()) !== first);
  check('the key is in no address', !seen.asked.some((u) => u.includes(first)));
  // Without the plan
  await real.sql('update public.teams set paid_at = null'); await real.sql('delete from public.shares');
  await real.publish(real.storybook, world.packed, { name: 'Order a snack' });
  await page.goto(`${base}/account`);
  await expect('a free link says how long it’s online', async () => new RegExp(`Online until (${date(30)}|${date(29)})$`).test(await meta('Order a snack')));
  await page.getByRole('button', { name: 'More for Order a snack' }).click();
  check('it has no password and no versions', (await page.locator('.menu:visible button').allTextContents()).join() === 'Open,Delete');
  await page.keyboard.press('Escape');
  await picture(page, `links-free-${size}`);
  await real.sql("update public.shares set free_until = now() - interval '1 day'");
  await page.reload();
  await expect('and after that, that it’s offline', async () => /^Offline/.test(await meta('Order a snack')));
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  await context.close();
}

/* ---------- The team ---------- */
if (want('account')) for (const [size, options] of Object.entries({ 1440: { permissions: ['clipboard-read', 'clipboard-write'] }, 390: PHONE })) {
  console.log(`The team, ${size}`);
  fresh();
  const real = await world.account(), evil = '<b onclick=x>Eve</b>', { page, context, seen } = await tab(options), names = async () => (await page.locator('.strand .name').allTextContents()).join();
  await signIn(page);
  await page.getByRole('link', { name: 'Team', exact: true }).click();
  await expect('alone with the plan: invites from there', () => page.locator('.none').getByRole('button', { name: 'Invite' }).isVisible());
  await picture(page, `team-first-${size}`);
  await page.getByRole('button', { name: 'Invite' }).click();
  const code = page.locator('dialog code');
  await expect('makes a link for one person', async () => /\/account#join=[\w-]{43}$/.test(await code.textContent()) && /one person.*7 days/.test(await page.textContent('dialog')));
  const link = await code.textContent(), secret = link.split('#join=')[1];
  check('the keyboard is on the link', (await focus(page)) === 'Copy the invitation link');
  await page.keyboard.press('Enter');
  await expect('copies it, or selects it', async () => /Copied|Selected/.test(await page.textContent('dialog .cmd span')));
  if (size === '1440') check('it is on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === link);
  await picture(page, `team-invite-${size}`);
  await inBox(page, 'Done');
  await expect('the invitation is in the list, and the keyboard back on Invite', async () => await page.getByRole('heading', { name: 'Waiting to join' }).isVisible() && /Works until/.test(await row(page, 'Invitation from').textContent()) && (await focus(page)) === 'Invite');
  check('the link shows only once', !(await page.content()).includes(secret));
  await page.getByRole('button', { name: /^Cancel the invitation/ }).click();
  await expect('cancels it', async () => await page.getByText('The invitation is cancelled.').isVisible() && await page.getByRole('heading', { name: 'It’s just you here' }).isVisible());
  check('on the server too', (await real.ask('POST', '/invite/info', { as: 'good', body: { invite: secret } })).error === 'invite_gone');

  const mia = await real.join('Mia', 'good-mia'); await real.join(evil); await real.ask('POST', '/team/invite', { as: 'good' });
  await page.reload();
  await expect('lists who is in it', async () => (await names()).startsWith(`Robin Doe,Mia,${evil},Invitation from`));
  check('says who owns it and who you are', /Owner, You/.test(await row(page, 'Robin Doe').textContent()) && !(await row(page, 'Robin Doe').getByRole('button').count()));
  check('a name with HTML in it is only text', !(await page.locator('.strand b b').count()));
  check('nothing scrolls sideways', await narrow(page));
  await picture(page, `team-${size}`);
  await page.getByRole('button', { name: 'Rename' }).click();
  check('renaming starts with the name it has', (await page.locator('dialog input').inputValue()) === 'Snack Shop');
  await page.locator('dialog input').fill('<i>Snack</i> Bar');
  await page.keyboard.press('Enter');
  await expect('renames the team everywhere', async () => (await page.textContent('h1')) === '<i>Snack</i> Bar' && (await page.textContent('.plan b')) === '<i>Snack</i> Bar' && (await focus(page)) === 'Rename');
  await inMenu(page, 'More for Mia', 'Remove');
  check('asks before it removes, and says what happens', /Storybooks are signed out/.test(await page.textContent('dialog')) && !called('POST /team/remove') && (await focus(page)) === 'Cancel');
  await picture(page, `team-remove-${size}`);
  await inBox(page, 'Remove');
  await expect('removes somebody', async () => !/Mia/.test(await names()) && await page.getByText('Mia is removed.').isVisible());
  check('on the server too', (await real.ask('GET', '/teams', { as: mia })).teams.length === 1);
  world.trouble['POST /team/invite'] = [409, { error: 'too_many_people', message: 'A team can have 50 people, invitations included.' }];
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect('says why there is no invitation', async () => await page.getByText('A team can have 50 people').isVisible() && !(await page.locator('dialog').count()));
  world.trouble = {};
  await real.sql('update public.teams set paid_at = null');
  await page.reload();
  await expect('without the plan: inviting is coming soon, and the people stay', async () => /will add teammates.*Coming soon/.test(await page.textContent('.hint')) && (await names()).startsWith('Robin Doe,'));
  check('no Invite button then', !(await page.getByRole('button', { name: 'Invite', exact: true }).count()));
  await picture(page, `team-unpaid-${size}`);
  await real.pay(real.team, -5);
  await page.reload();
  await expect('after the plan nothing is coming, it is part of the plan', async () => /is part of the Team plan/.test(await page.textContent('.hint')) && !/soon/i.test(await page.textContent('main')));
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  await context.close();
}

/* ---------- A member, and several teams ---------- */
if (want('account')) for (const [size, options] of Object.entries({ 1440: {}, 390: PHONE })) {
  console.log(`Somebody in two teams, ${size}`);
  fresh();
  const real = await world.account(), mia = await real.join('Mia', 'good-mia'), storybook = await real.addon(mia), { page, context, seen } = await tab({ ...options, as: 'good-mia' });
  await real.join('Ana');
  await signIn(page);
  await expect('sees the team’s links', async () => (await page.locator('.strand').count()) === 5);
  check('and its plan, with nothing to buy', /Team plan until/.test(await page.textContent('.plan .has')) && !(await page.locator('.plan').getByRole('button', { name: /buy|upgrade|pay/i }).count()));
  await page.getByRole('link', { name: 'Team', exact: true }).click();
  await expect('sees who is in the team', async () => (await page.locator('.strand').count()) === 3);
  check('but can’t change it', !(await page.getByRole('button', { name: /^(Invite|Rename|More for)/ }).count()));
  await picture(page, `member-${size}`);
  world.buy = true;
  await real.sql('update public.teams set paid_at = null where id = $1', [real.team]);
  await page.reload();
  await expect('for sale, a member still sees only the plan', async () => (await page.textContent('.plan .has')) === 'Free plan' && !(await page.getByRole('button', { name: 'Get Team' }).count()));
  check('though the team could be bought, by its owner', (await real.ask('GET', '/me', { as: 'good-mia' })).team.buy === true && (await real.ask('POST', '/checkout', { as: 'good-mia' })).error === 'not_owner');
  world.buy = false;
  await real.pay(real.team, 27);
  await page.reload();
  await expect('and the plan is back', async () => /Team plan until/.test(await page.textContent('.plan .has')));
  const pick = page.locator('.pick');
  await pick.focus(); await page.keyboard.press('Enter');
  check('the team’s name opens the others', (await page.locator('.menu:visible button').allTextContents()).join() === 'Mia,Snack Shop' && await page.locator('.menu [aria-current=true]').textContent() === 'Snack Shop');
  check('the menu is on the screen', await page.locator('.menu:visible').evaluate((m) => { const b = m.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0; }));
  await picture(page, `teams-${size}`);
  await page.keyboard.press('Enter');
  await expect('choosing one goes there, and says so', async () => (await pick.textContent()) === 'Mia' && await page.getByText('Your Storybooks now work in Mia too.').isVisible());
  check('the keyboard stays on it', (await focus(page)) === 'Mia, switch team');
  check('the Storybook went along', (await real.ask('GET', '/me', { as: storybook })).team.name === 'Mia');
  check('no plan to wait for in somebody’s own team', await page.getByRole('heading', { name: 'It’s just you here' }).isVisible());
  await inMenu(page, 'Mia, switch team', 'Snack Shop');
  await expect('and back', async () => (await pick.textContent()) === 'Snack Shop');
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect('asks before leaving', async () => /Leave Snack Shop\?/.test(await page.textContent('dialog')) && !called('POST /team/remove'));
  await picture(page, `member-leave-${size}`);
  await inBox(page, 'Leave');
  await expect('leaves, and is back in the own team', async () => await page.getByText('You left Snack Shop.').isVisible() && (await page.textContent('.plan b')) === 'Mia' && !(await pick.count()));
  check('its Storybook is signed out', (await real.ask('GET', '/me', { as: storybook })).status === 401);
  // Taken out of a team while the page was open
  const { url } = await real.ask('POST', '/team/invite', { as: 'good' });
  await real.ask('POST', '/invite/join', { as: mia, body: { invite: url.split('#join=')[1] } });
  await page.reload();
  await expect('is in again', () => pick.isVisible());
  await inMenu(page, 'Snack Shop, switch team', 'Mia');
  await expect('goes to the own team', async () => (await pick.textContent()) === 'Mia');
  await real.sql("delete from public.members where name = 'Mia' and role = 'member'");
  await inMenu(page, 'Mia, switch team', 'Snack Shop');
  await expect('a team that somebody was taken out of is gone from the list', async () => /aren.t in that team/.test(await page.textContent('.toast')) && !(await pick.count()));
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  await context.close();
}

/* ---------- An invitation ---------- */
if (want('account')) for (const [size, options] of Object.entries({ 1440: {}, 390: PHONE })) {
  console.log(`An invitation, ${size}`);
  fresh();
  const real = await world.account(), invite = async () => (await real.ask('POST', '/team/invite', { as: 'good' })).url.split('#join=')[1], secret = await invite();
  real.people.set('good-mia', real.people.get(real.person('Mia')));
  await real.ask('POST', '/team/name', { as: 'good', body: { name: 'Snack <s>Shop</s>' } });
  const { page, context, seen } = await tab({ ...options, as: 'good-mia' });
  await page.goto(`${base}/account#join=${secret}`);
  await expect('signed out: says that there is an invitation', async () => /invited to a team/.test(await h1(page)));
  check('without the name of the team', !/Snack/.test(await page.textContent('#root')));
  check('the secret is out of the address at once', page.url() === `${base}/account`);
  await picture(page, `join-signed-out-${size}`);
  seen.deny = true;
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await expect('still knows it when signing in didn’t work', async () => await page.getByText('Signing in didn’t work').isVisible() && /invited to a team/.test(await h1(page)));
  seen.deny = false;
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await expect('signed in: who invites, and to what', async () => (await h1(page)) === 'Robin Doe invites you to Snack <s>Shop</s>');
  check('never joins by itself', !called('POST /invite/join'));
  check('says that Storybooks go along', /your Storybooks work in that team/.test(await page.textContent('.gate')));
  check('nothing scrolls sideways', await narrow(page));
  await picture(page, `join-${size}`);
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect('Not now goes to the own account', async () => (await page.textContent('.plan b')) === 'Mia' && !called('POST /invite/join'));
  await page.reload();
  await expect('and doesn’t ask again', () => page.locator('.app').isVisible());

  // In a tab where the account is open already, only what comes after the # changes.
  await page.goto(`${base}/account#join=${secret}`);
  await expect('opens in a tab that is there', async () => /invites you/.test(await h1(page)));
  world.trouble['POST /invite/join'] = [500, { error: 'down', message: 'Something went wrong.' }];
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect('says when joining didn’t work', () => page.getByText('Something went wrong.').isVisible());
  world.trouble = {};
  await page.getByRole('button', { name: 'Join', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect('joins', async () => (await page.textContent('.pick')) === 'Snack <s>Shop</s>' && await page.getByText('now.').isVisible() && (await page.locator('.strand').count()) === 5);
  check('nothing of it stays', await page.evaluate(() => sessionStorage.getItem('journey-canvas/join') === null));
  const second = await invite();
  await inMenu(page, /switch team/, 'Mia');
  await expect('goes to another team', async () => (await page.textContent('.pick')) === 'Mia');
  await page.goto(`${base}/account#join=${second}`);
  await expect('somebody who is in it already only goes there', async () => (await page.textContent('.pick')) === 'Snack <s>Shop</s>' && await page.getByText('already.').isVisible());
  check('and leaves the invitation for somebody else', (await real.ask('POST', '/invite/info', { as: 'good-mia', body: { invite: second } })).member === true);
  for (const [what, old] of [['a used', secret], ['a broken', 'nonsense%']]) {
    await page.goto(`${base}/account#join=${old}`);
    await expect(`${what} one says so`, async () => /doesn’t work any more/.test(await h1(page)) && await page.getByText('Ask for a new one.').isVisible());
    if (old === secret) await picture(page, `join-gone-${size}`);
    await page.getByRole('button', { name: 'Go to your account' }).click();
    await expect('and leads to the account', () => page.locator('.app').isVisible());
  }
  await real.sql("update public.invites set created_at = now() - interval '8 days'");
  await page.goto(`${base}/account#join=${second}`);
  await expect('one from last week too', async () => /doesn’t work any more/.test(await h1(page)));
  // The first one is what the browser itself was told to open. It never goes over the network, because it comes after the #.
  const asked = seen.asked.map((u) => u.split('#')[0]).concat(seen.auth.map(([, p]) => p));
  check('the secret is in no address and not in the console', ![secret, second].some((s) => asked.concat(seen.said).some((t) => t.includes(s)) || page.url().includes(s)));
  check('and not in the history of the tab', !(await page.evaluate(() => location.href + document.referrer)).includes(second));
  check('no errors in the page', !seen.errors.length && !seen.said.some((t) => /Content Security/.test(t)), [...seen.errors, ...seen.said].join('\n'));
  await context.close();
}

await browser.close();
close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
