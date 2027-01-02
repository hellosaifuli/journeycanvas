/**
 * Opens the pages for links with a password in a real browser: /s/<id>, /connect and /account.
 *
 *   npm --prefix share-src ci && npm --prefix share-src run build && node tests/pages.mjs
 *   node tests/pages.mjs --no-storybook          without the frozen copy of the sample app, which needs its Storybook on port 6222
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
const shots = arg('shots'), port = 6221, base = `http://localhost:${port}`, SUPABASE = 'https://wobuklmwuoxwewnruevo.supabase.co';
if (shots) mkdirSync(shots, { recursive: true });

let failed = 0, passed = 0;
const check = (name, ok, more = '') => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name, ok ? '' : more); };
const soon = async (test, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ } return false; };
const expect = async (name, test, ms) => check(name, await soon(test, ms));

const bundle = makeBundle(), { world, close } = await startServer(port, bundle), browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const { packed } = world;
const fresh = () => { Object.assign(world, { password: 'donuts for all', trouble: {}, tries: 0, approved: false, calls: [], paid: true, until: '2027-12-30T12:00:00.000Z', buy: false, packed: packed, code: 'KMPT-4827' }); };

/** A new tab in a new browser window. `auth` collects what it sends to Supabase, `out` whatever tried to go anywhere else. */
async function tab(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options }), page = await context.newPage();
  const seen = { auth: [], out: [], errors: [], file: 'ok', deny: false, challenge: '' };
  page.on('pageerror', (e) => seen.errors.push(e.message));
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
      return route.fulfill({ status: right ? 200 : 400, headers: cors, json: right ? { access_token: 'good', refresh_token: 'refresh', expires_in: 3600 } : { error_code: 'bad_code_verifier' } });
    }
    return route.fulfill({ status: 204, headers: cors });
  });
  return { page, context, seen };
}
const h1 = (page) => page.locator('h1').first().textContent();
const picture = (page, name) => shots && page.waitForTimeout(900).then(() => page.screenshot({ path: join(shots, `${name}.png`) }));
const type = async (page, password) => { await page.fill('#password', password); await page.keyboard.press('Enter'); };

/* ---------- The rules ---------- */
{
  console.log('Headers');
  const get = async (path) => (await fetch(base + path)).headers;
  for (const path of ['/s', '/s/', '/s/abc123', '/s/abc123/', '/s/app.js', '/connect', '/connect/', '/connect/connect.js', '/account']) {
    const h = await get(path);
    check(`${path} has the strict rules`, /default-src 'none'/.test(h.get('content-security-policy')) && !/script-src[^;]*unsafe/.test(h.get('content-security-policy')) && h.get('referrer-policy') === 'no-referrer' && /noindex/.test(h.get('x-robots-tag')) && h.get('x-content-type-options') === 'nosniff');
  }
  check('the rest of the site keeps its own', !(await get('/')).get('content-security-policy') && !(await get('/styles.css')).get('x-robots-tag'));
}

/* ---------- The shared page ---------- */
for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } })) {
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
  check('view only', await page.getByText('View only').isVisible() && !(await page.getByRole('button', { name: 'Add screens' }).count()));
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
  await page.getByRole('button', { name: 'Review', exact: true }).last().click();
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
    await type(page, 'donuts for all');
    await expect(`state: ${name}`, async () => title.test(await h1(page)));
    await picture(page, `s-${name}-${size}`);
  }
  world.trouble = {};
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect('Try again opens it', () => page.locator('.jc-canvas').isVisible());
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('about:blank'); await page.goto(`${base}/s/abc123`);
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
{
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
if (!process.argv.includes('--no-storybook')) {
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
for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } })) {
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
for (const [size, options] of Object.entries({ 1440: {}, 390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } })) {
  console.log(`The account, ${size}`);
  fresh();
  const { page, seen } = await tab(options), all = world.shares;
  await page.goto(`${base}/account`);
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await expect('lists the links', async () => (await page.locator('.row').count()) === 5);
  check('with the team and its plan', await page.getByText('Snack Shop').isVisible() && await page.getByText('Team plan until 30 Dec 2027').isVisible());
  await page.getByRole('button', { name: 'Copy link to Order a snack' }).click();
  await expect('answers a press on Copy link', async () => /Copied|Can’t copy/.test(await page.locator('.small').first().textContent()));
  check('nothing scrolls sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await picture(page, `account-${size}`);
  const more = async (name) => { await page.getByRole('button', { name: 'More for Order a snack' }).click(); await page.locator('.menu').getByRole('button', { name }).click(); }, account = async (name) => { await page.getByRole('button', { name: /^Account of/ }).click(); await page.locator('.side .menu').getByRole('button', { name }).click(); };
  await more('Change password');
  await page.getByLabel('New password').fill('cupcakes');
  await picture(page, `account-password-${size}`);
  await page.locator('dialog').getByRole('button', { name: 'Change password' }).click();
  await expect('changes a password', () => world.calls.some(([c, b]) => c === 'POST /shares/abc123/password' && b.password === 'cupcakes'));
  await expect('and closes the box', async () => !(await page.locator('dialog').count()));
  await more('Delete');
  check('asks before it deletes', !world.calls.some(([c]) => c.startsWith('DELETE')) && await page.getByText('Delete Order a snack?').isVisible());
  await picture(page, `account-delete-${size}`);
  await page.keyboard.press('Escape');
  await expect('gives the keyboard back to the button', () => page.evaluate(() => document.activeElement.getAttribute('aria-label') === 'More for Order a snack'));
  await expect('Escape keeps it', async () => !(await page.locator('dialog').count()) && (await page.locator('.row').count()) === 5);
  await more('Delete');
  world.trouble['DELETE /shares/abc123'] = [500, { error: 'down', message: 'That didn’t work. Try again.' }];
  await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect('says when deleting didn’t work', () => page.getByText('That didn’t work. Try again.').isVisible());
  world.trouble = {};
  await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect('deletes, says so, and goes back to the title', async () => (await page.locator('.row').count()) === 4 && await page.getByText('Order a snack is deleted.').isVisible() && await page.evaluate(() => document.activeElement.tagName === 'H1'));
  await account('Disconnect Storybook');
  await picture(page, `account-disconnect-${size}`);
  await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
  check('asks before it disconnects', !world.calls.some(([c]) => c === 'POST /disconnect'));
  await account('Disconnect Storybook');
  await page.locator('dialog').getByRole('button', { name: 'Disconnect' }).click();
  await expect('disconnects every Storybook, and says so', async () => world.calls.some(([c]) => c === 'POST /disconnect') && await page.getByText('Every Storybook is disconnected.').isVisible());
  check('the links stay', (await page.locator('.row').count()) === 4);
  await picture(page, `account-disconnected-${size}`);
  // An hour later the sign-in has run out, and a new one is asked for quietly.
  await page.evaluate(() => { const k = 'journey-canvas/session', s = JSON.parse(sessionStorage.getItem(k)); sessionStorage.setItem(k, JSON.stringify({ ...s, access: 'old', until: 0 })); });
  Object.assign(world, { paid: false, until: '2026-12-01T12:00:00.000Z' });
  await page.reload();
  await expect('renews the sign-in, and says when the year is over', () => Promise.all([page.getByText('Team plan ended 1 Dec 2026').isVisible(), page.getByText('Your links are offline.').isVisible()]).then((all) => all.every(Boolean)));
  await picture(page, `account-ended-${size}`);
  world.until = null; world.shares = [];
  await page.reload();
  await expect('shows an account without links', () => page.getByRole('heading', { name: 'Make your first journey' }).isVisible());
  check('with three steps to start', (await page.locator('.start li').count()) === 3 && await page.locator('.start').getByText('coming soon').isVisible());
  check('that doesn’t scroll sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('.cmd').click();
  await expect('copies the command, or selects it', async () => /Copied|Selected/.test(await page.locator('.cmd span').textContent()));
  check('that never paid', await page.getByText('Free plan').isVisible());
  check('and can’t buy yet', !(await page.getByRole('button', { name: /\$9\.99/ }).count()));

  // Buying. Polar itself is played by an empty page.
  await page.route('https://polar.sh/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Polar</title>' }));
  world.buy = true;
  await page.reload();
  const buy = page.getByRole('button', { name: 'Get Team, $9.99' });
  await expect('offers the Team plan once it is for sale', () => buy.isVisible());
  check('with the button as wide as it needs', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await picture(page, `account-buy-${size}`);
  world.trouble['POST /checkout'] = [500, { error: 'server', message: 'Something went wrong on the server.' }];
  await buy.click();
  await expect('says when the checkout can’t start', () => page.getByText('Something went wrong on the server.').isVisible());
  delete world.trouble['POST /checkout'];
  await buy.click();
  await expect('goes to the checkout', async () => page.url() === 'https://polar.sh/checkout/polar_c_test');
  await page.goto(`${base}/account?paid=1`);
  await expect('checks the payment', () => page.getByText('Checking your payment.').isVisible());
  Object.assign(world, { paid: true, until: '2028-01-02T12:00:00.000Z' });
  await expect('thanks when the payment is in', () => page.getByText('Thank you. Your Team plan runs until 2 Jan 2028.').isVisible());
  check('with a clean address, and no button', page.url() === `${base}/account` && !(await page.getByRole('button', { name: /\$9\.99/ }).count()));
  world.until = new Date(Date.now() + 30 * 864e5).toISOString();
  await page.reload();
  await expect('offers another year near the end', () => page.getByRole('button', { name: 'Add a year, $9.99' }).isVisible());
  await picture(page, `account-renew-${size}`);
  Object.assign(world, { buy: false, paid: false, until: null });
  await page.reload();
  await page.getByText('Free plan').waitFor();
  await picture(page, `account-empty-${size}`);
  await page.getByRole('link', { name: 'Links' }).click();
  await expect('says there are no links', () => page.getByRole('heading', { name: 'No links yet' }).isVisible());
  await picture(page, `account-none-${size}`);
  await page.getByRole('link', { name: 'See how to start' }).click();
  await expect('and leads back to the steps', async () => (await page.locator('.start li').count()) === 3);
  await account('Sign out');
  await expect('signs out', async () => await page.getByRole('button', { name: 'Sign in with GitHub' }).isVisible() && seen.auth.some(([, p]) => p === '/auth/v1/logout?scope=local'));
  check('nothing stays behind in the browser', await page.evaluate(() => !localStorage.length && !sessionStorage.getItem('journey-canvas/session')));
  await picture(page, `account-signed-out-${size}`);
  check('no errors in the page', !seen.errors.length, seen.errors.join('\n'));
  world.shares = all;
  await page.context().close();
}

await browser.close();
close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
