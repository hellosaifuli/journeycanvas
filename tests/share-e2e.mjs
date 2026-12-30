/**
 * Makes, changes and removes a link with a password in a real browser, against a stand-in for the server that follows docs/hosted-links.md.
 *
 *   npm run build && node tests/share-e2e.mjs [--app /path/to/copy] [--shots /path]
 *
 * Needs Playwright's Chromium: npx playwright install chromium
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const app = resolve(arg('app') ?? fileURLToPath(new URL('../example', import.meta.url))), shots = arg('shots');
const port = Number(arg('port') ?? 6318), base = `http://localhost:${port}`, api = `http://localhost:${port + 1}`;
const journeyFile = join(app, '.storybook/journeys/order-a-snack.journey.json'), settings = join(app, '.storybook/journeys/settings.json'), had = existsSync(settings) && readFileSync(settings, 'utf8');
const kept = readFileSync(journeyFile, 'utf8');

let failed = 0, passed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name); };
const soon = async (test, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ }
  return false;
};
const expect = async (name, test, ms) => check(name, await soon(test, ms));

/* ---------- The stand-in for the server ---------- */

const TOKEN = 'jc_test-token-one', DEVICE = 'test-device';
const fake = { calls: [], approved: false, paid: true, until: null, full: false, down: false, gone: false, slow: 0, shares: new Map(), files: new Map(), n: 0 };
const count = (at) => fake.calls.filter((c) => c.at === at).length, last = (at) => fake.calls.findLast((c) => c.at === at);
const account = () => ({ user: { name: 'Sam' }, team: { id: 't1', name: 'Snack team', paid: fake.paid, until: fake.until } });
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks), path = new URL(req.url, api).pathname, at = `${req.method} ${path}`;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE' };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  if (!path.startsWith('/api/') && req.method === 'GET') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<title>Page</title><script>document.title = String(!!window.opener)</script>${path}`);
  const answer = (json, status = 200) => res.writeHead(status, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(json));
  const no = (status, error, message) => answer({ error, message }, status);
  const isFile = path.startsWith('/files/'), body = !isFile && raw.length ? JSON.parse(raw) : undefined;
  fake.calls.push({ at, body, auth: req.headers.authorization, cookie: req.headers.cookie, referer: req.headers.referer, type: req.headers['content-type'] });
  if (fake.down) return no(500, 'down', 'The server is having a rest. Try again soon.');
  if (isFile) { await new Promise((r) => setTimeout(r, fake.slow)); fake.files.set(path, raw); return answer({ ok: true }); }
  const call = path.slice(4);
  if (at === 'POST /api/connect/start') { fake.approved = false; return answer({ device: DEVICE, code: 'KMPT-WXYZ', url: `${api}/connect?code=KMPT-WXYZ`, expiresIn: 600, every: 0.2 }); }
  if (at === 'POST /api/connect/poll') return fake.approved && body.device === DEVICE ? answer({ status: 'done', token: TOKEN, ...account() }) : answer({ status: 'waiting' });
  if (req.headers.authorization !== `Bearer ${TOKEN}` || fake.gone) return no(401, 'signed_out', 'Sign in again.');
  if (call === '/me') return answer(account());
  if (call === '/signout') return answer({ ok: true });
  if (at === 'GET /api/shares') return answer({ shares: [...fake.shares.values()].filter((s) => s.ready).map(({ ready, password, ...s }) => s) });
  const upload = (id) => ({ upload: { url: `${api}/files/${id}?sign=${++fake.n}` } }), now = new Date().toISOString();
  if (at === 'POST /api/shares') {
    if (!fake.paid) return no(402, 'not_paid', 'This is part of the Team plan.');
    if (!/^[\w-]{16,40}$/.test(body.project)) return no(400, 'bad_request', 'That isn’t a project id.');
    if (fake.full) return no(409, 'too_many_projects', 'Your team has links from 10 projects, which is the most.');
    const id = `link${++fake.n}`, { password, ...rest } = body;
    fake.shares.set(id, { id, url: `${api}/s/${id}`, ...rest, password, views: 0, createdAt: now, updatedAt: now });
    return answer({ id, url: `${api}/s/${id}`, ...upload(id) });
  }
  const [, , id, act] = call.split('/'), share = fake.shares.get(id);
  if (!share) return no(404, 'gone', 'This link isn’t there any more.');
  if (req.method === 'DELETE') { fake.shares.delete(id); return answer({ ok: true }); }
  if (act === 'update') { if (!fake.paid) return no(402, 'not_paid', 'This is part of the Team plan.'); Object.assign(share, body); return answer(upload(id)); }
  if (act === 'done') { Object.assign(share, { ready: true, updatedAt: now }); return answer({ id, url: share.url }); }
  if (act === 'password') { share.password = body.password; return answer({ ok: true }); }
  no(404, 'gone', 'Nothing here.');
}).listen(port + 1);

/* ---------- Storybook and the browser ---------- */

// First, so that a missing browser leaves no Storybook running.
const browser = await chromium.launch();
const sb = spawn('npx', ['storybook', 'dev', '-p', String(port), '--ci', '--no-open', '--exact-port'], { cwd: app, detached: true, stdio: 'ignore' });
const stop = () => { server.close(); server.closeAllConnections(); try { process.kill(-sb.pid); } catch { /* already gone */ } };
if (!await soon(async () => (await fetch(`${base}/index.json`)).ok, 60_000)) { stop(); await browser.close(); throw new Error('Storybook did not start.'); }

const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const errors = [], out = new Set(), own = new Set(), said = [], frames = [];
await context.addInitScript((at) => { globalThis.JOURNEY_CANVAS_SERVICE = at; }, api);
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { said.push(m.text()); if (m.type() === 'error' && !/favicon|404|401|402|409|500/.test(m.text())) errors.push(m.text()); });
// What a story loads by itself, such as its fonts, is the project's own business.
page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) (r.frame() === page.mainFrame() ? out : own).add(r.url()); });
page.on('websocket', (w) => w.on('framesent', (f) => frames.push(String(f.payload))));

const panel = page.locator('.jc-share'), hosted = page.locator('.jc-hosted').first();
const button = (name) => panel.getByRole('button', { name, exact: true }), press = (name) => button(name).click();
const field = () => panel.getByRole('textbox', { name: 'Password' }), clip = () => page.evaluate(() => navigator.clipboard.readText());
const focused = () => page.evaluate(() => { const e = document.activeElement; return e.getAttribute('aria-label') || e.textContent || e.tagName; });
const status = (text) => soon(() => hosted.getByRole('status').filter({ hasText: text }).count());
const share = async () => { if (!await panel.count()) await page.getByRole('button', { name: 'Share', exact: true }).click(); };
const shot = async (name, p = page) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  const b = await p.locator('.jc-share').boundingBox();
  await p.screenshot({ path: join(resolve(shots), `${name}.png`), clip: { x: b.x - 24, y: b.y - 60, width: b.width + 32, height: b.height + 84 } });
};
/** How much the words stand out from what is behind them, for the one that stands out least. */
const contrast = (p) => p.locator('.jc-share').evaluate((box) => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (colors) => { ctx.clearRect(0, 0, 1, 1); for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  return Math.min(...[...box.querySelectorAll('*')].filter((e) => !e.closest('.jc-sr') && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => {
    const behind = [];
    for (let at = e; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
    const [a, b] = [light(paint(behind)), light(paint([...behind, getComputedStyle(e).color]))].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  }));
});

const flow = async () => {
  console.log('Without an account');
  await page.goto(`${base}/?path=/journeys/order-a-snack`);
  await expect('the journey shows', () => page.locator('[data-screen]').count().then((n) => n === 9), 30_000);
  await share();
  await page.waitForTimeout(800);
  check('the panel offers to sign in', await button('Sign in').count());
  await panel.getByRole('textbox', { name: 'Where your Storybook is online' }).fill('ui.example.com');
  await press('Copy link');
  await expect('the free link still copies', async () => await clip() === 'https://ui.example.com/?path=/journeys/order-a-snack');
  check('nothing was sent to the server', !fake.calls.length && !out.size);
  await shot('1-signed-out');

  console.log('Signing in');
  let popup = page.waitForEvent('popup');
  await press('Sign in');
  let tab = await popup;
  await tab.waitForURL(`${api}/connect?code=KMPT-WXYZ`);
  check('a tab opens that can’t reach back', await tab.title() === 'false');
  await expect('the code shows', () => panel.getByText('KMPT-WXYZ').count());
  check('and is read out', await status('KMPT-WXYZ'));
  await page.bringToFront();
  await expect('the keyboard is on Cancel', async () => await focused() === 'Cancel');
  await page.locator('.jc-canvas').click({ position: { x: 300, y: 760 } });
  check('a press beside the box keeps it open', await panel.count());
  await shot('2-waiting');
  await button('Cancel').focus();
  await page.keyboard.press('Escape');
  await expect('Escape stops the sign-in only', async () => await button('Sign in').count() && await panel.count());
  const polls = count('POST /api/connect/poll');
  await page.waitForTimeout(700);
  check('and stops asking', count('POST /api/connect/poll') <= polls + 1);
  await tab.close();

  fake.paid = false;
  popup = page.waitForEvent('popup');
  await expect('the keyboard is back on Sign in', async () => await focused() === 'Sign in');
  await page.keyboard.press('Enter');
  tab = await popup;
  fake.approved = true;
  await expect('a team that hasn’t paid sees the plan', () => panel.getByText('In the Team plan').count());
  check('with no way to make a link and no price', !await field().count() && !/[$€£]|buy|upgrade/i.test(await panel.innerText()));
  await tab.close();
  await shot('3-not-paid');
  fake.paid = true;

  console.log('Making a link');
  // Another project of the same team has a journey with the same slug.
  fake.shares.set('theirs', { id: 'theirs', url: `${api}/s/theirs`, project: 'another-project-1', name: 'Order a snack', slug: 'order-a-snack', ready: true, views: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
  fake.until = '2099-01-01T00:00:00Z';
  await page.keyboard.press('Escape');
  await expect('Escape closes the box', async () => !await panel.count());
  await share();
  await expect('a paid team gets the form, not the link of another project', async () => await field().count() && !await panel.getByText('/s/theirs').count());
  check('and hears nothing about the plan', !/plan|2099/i.test(await panel.innerText()));
  check('the project has no id yet', !JSON.parse(readFileSync(settings, 'utf8')).project);
  check('comments are left out unless asked', !await panel.getByRole('checkbox', { name: 'Include comments' }).isChecked());
  await shot('4-form');
  await field().fill('short');
  await press('Create link');
  await expect('a short password says so', () => panel.getByRole('alert').filter({ hasText: '8 characters' }).count());
  await shot('5-too-short');
  await press('Suggest a password');
  const password = await field().inputValue();
  check('suggest gives a strong, readable one', /^([a-z]{3,8}-){4}\d\d$/.test(password));
  check('and takes the message away', !await panel.getByRole('alert').count());
  await shot('6-filled');
  const steps = new Set();
  await page.exposeFunction('sawStep', (t) => steps.add(t));
  await page.evaluate(() => { new MutationObserver(() => { const t = document.querySelector('.jc-share')?.innerText.match(/\d+ of \d+/)?.[0]; if (t) window.sawStep(t); }).observe(document.querySelector('.jc-share'), { subtree: true, childList: true, characterData: true }); });
  fake.slow = 1500;
  await field().press('Enter');
  await expect('it counts the screens', () => panel.getByText(/^\d+ of \d+$/).count(), 20_000);
  await shot('7-copying');
  await expect('then uploads', () => panel.getByText('Uploading').count(), 60_000);
  await expect('the keyboard is on Cancel', async () => await focused() === 'Cancel');
  await expect('the link is ready', () => button('Copy link and password').count(), 20_000);
  fake.slow = 0;
  check('every screen was counted', steps.size > 2 && [...steps].some((s) => { const [a, b] = s.split(' of '); return a === b; }));
  check('and it says so', await status('The link is ready'));
  check('the keyboard is on Copy', await focused() === 'Copy the link with a password');
  await shot('8-made');
  const id = [...fake.shares.keys()].find((k) => k !== 'theirs'), url = `${api}/s/${id}`;
  await press('Copy the link with a password');
  await expect('copy the link', async () => await clip() === url);
  check('and hear that', await status('Copied'));
  await press('Copy link and password');
  await expect('copy both together', async () => await clip() === `${url}\nPassword: ${password}`);
  const made = last('POST /api/shares'), file = () => JSON.parse(gunzipSync(fake.files.get(`/files/${id}`)));
  check('the server got what it needs', made.body.name === JSON.parse(kept).name && made.body.slug === 'order-a-snack' && made.body.password === password && made.body.screens > 0 && made.body.bytes === fake.files.get(`/files/${id}`).length);
  check('the file goes up as gzip, without the token', last(`PUT /files/${id}`).type === 'application/gzip' && !last(`PUT /files/${id}`).auth);
  const project = JSON.parse(readFileSync(settings, 'utf8'));
  check('the project got its id, beside the address', /^[\w-]{16,40}$/.test(project.project) && project.online === 'https://ui.example.com/' && Object.keys(project).length === 2);
  check('and the server got the same one', made.body.project === project.project);
  check('no comments in it', !file().journey.comments.length);
  check('every screen in it', Object.keys(file().screens).length === made.body.screens);

  console.log('Later');
  await page.keyboard.press('Escape');
  fake.shares.get(id).name = 'An older name';
  await share();
  await expect('the same link shows again, also when the journey had another name', () => panel.getByText(url.replace('http://', '')).count());
  check('without the password', !await panel.getByText(password).count() && !await button('Copy link and password').count());
  await shot('9-shared');
  await press('Update');
  await expect('the keyboard is on Update link', async () => await focused() === 'Update link');
  await panel.getByRole('checkbox', { name: 'Include comments' }).check();
  await shot('10-update');
  await press('Update link');
  await expect('the same link gets new copies', () => count(`POST /api/shares/${id}/done`) === 2, 60_000);
  await expect('and it says so', () => status('The link is up to date'));
  check('and stays the link of this journey', await button('New password').count());
  check('now with comments', file().journey.comments.length === JSON.parse(kept).comments.length);
  await press('New password');
  await expect('the keyboard is in the field', async () => await focused() === 'Password');
  await field().fill('another-password');
  await shot('11-new-password');
  await field().press('Enter');
  await expect('a new password is set and shown once', () => panel.getByText('another-password').count());
  check('on the server too', fake.shares.get(id).password === 'another-password');
  await press('Remove');
  await expect('removing asks first', () => panel.getByText('Remove this link?').count());
  check('and removed nothing yet', fake.shares.has(id));
  await shot('12-remove');
  await press('Cancel');
  await press('Remove');
  await press('Remove');
  await expect('then it’s gone', async () => !fake.shares.has(id) && await field().count());
  check('and comments are off again', !await panel.getByRole('checkbox', { name: 'Include comments' }).isChecked());
  await expect('the keyboard is in the field again', async () => await focused() === 'Password');

  console.log('When things go wrong');
  await field().fill('long-enough-1');
  await press('Create link');
  await panel.getByText(/of|Copying/).first().waitFor();
  await press('Cancel');
  await expect('cancel goes back, with the password still there', async () => await field().inputValue() === 'long-enough-1');
  await page.waitForTimeout(500);
  check('and nothing was made', fake.shares.size === 1);
  fake.slow = 60_000;
  await press('Create link');
  await expect('uploading', () => panel.getByText('Uploading').count(), 60_000);
  await press('Cancel');
  await expect('a cancelled upload leaves no half link', () => fake.shares.size === 1);
  fake.slow = 0;
  fake.down = true;
  await press('Create link');
  await expect('the server’s own words show', () => panel.getByRole('alert').filter({ hasText: 'having a rest' }).count(), 60_000);
  await shot('13-server-down');
  fake.down = false;
  fake.full = true;
  await press('Create link');
  await expect('too many projects says so', () => panel.getByRole('alert').filter({ hasText: '10 projects' }).count(), 60_000);
  fake.full = false;
  await press('Create link');
  await expect('the next try works', () => button('Copy link and password').count(), 60_000);
  fake.paid = false;
  fake.until = '2026-01-01T00:00:00Z';
  await page.keyboard.press('Escape');
  await share();
  await expect('a link made before stays in reach when the plan ends', async () => await button('New password').count() && await button('Remove').count() && !await button('Update').count() && await panel.getByText('Team plan ended').count());
  await shot('14-plan-ended');
  fake.paid = true;
  fake.until = '2099-01-01T00:00:00Z';
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 420 });
  await share();
  await button('Sign out').scrollIntoViewIfNeeded();
  await expect('it all fits in a low window', async () => { const b = await panel.boundingBox(); return b.y + b.height <= 420; });
  await page.setViewportSize({ width: 1440, height: 900 });

  const day = await contrast(page);
  check(`in the light it is easy to read (${day.toFixed(1)})`, day >= 4.5);
  console.log('In the dark');
  const night = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  await night.addInitScript((at) => { globalThis.JOURNEY_CANVAS_SERVICE = at; }, api);
  const dark = await night.newPage(), box = dark.locator('.jc-share'), hit = (name) => box.getByRole('button', { name, exact: true }).click();
  dark.on('pageerror', (e) => errors.push(e.message));
  const clear = async (name) => { const c = await contrast(dark); check(`${name} is easy to read (${c.toFixed(1)})`, c >= 4.5); await shot(`dark-${name}`, dark); };
  await dark.goto(`${base}/?path=/journeys/order-a-snack`);
  await dark.locator('.jc[data-dark]').waitFor({ timeout: 30_000 });
  await dark.getByRole('button', { name: 'Share', exact: true }).click();
  await clear('1-signed-out');
  fake.slow = 0;
  await hit('Sign in');
  await box.locator('.jc-connect', { hasText: 'KMPT-WXYZ' }).waitFor();
  await clear('2-waiting');
  const old = [...fake.shares]; fake.shares.clear();
  fake.approved = true;
  await box.getByRole('textbox', { name: 'Password' }).waitFor();
  await hit('Create link');
  await clear('4-form');
  await hit('Suggest a password');
  await hit('Create link');
  await box.getByText(/^[1-9]\d* of \d+$/).waitFor();
  await clear('7-copying');
  await box.getByRole('button', { name: 'Copy link and password' }).waitFor({ timeout: 60_000 });
  await clear('8-made');
  await hit('Remove');
  await clear('12-remove');
  await night.close();
  for (const [k, v] of old) fake.shares.set(k, v);
  await page.bringToFront();

  console.log('Signing out');
  const everywhere = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  check('the token is in the browser’s storage, and no password is', everywhere.includes(TOKEN) && !everywhere.includes('long-enough-1') && !everywhere.includes(password));
  await press('Sign out');
  await expect('sign out', async () => await button('Sign in').count() && count('POST /api/signout') === 1);
  check('the token is gone', !(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes(TOKEN));
  await page.evaluate((t) => localStorage.setItem('journey-canvas/token', t), TOKEN);
  fake.gone = true;
  await page.reload();
  await expect('the journey shows', () => page.locator('[data-screen]').count().then((n) => n === 9), 30_000);
  const before = fake.calls.length;
  await page.waitForTimeout(800);
  check('signed in, but nothing is sent before the panel opens', fake.calls.length === before);
  await share();
  await expect('a token that stopped working asks to sign in again', async () => await button('Sign in').count() && await panel.getByRole('alert').count());
  await shot('15-sign-in-again');

  console.log('Kept private');
  const secrets = [TOKEN, DEVICE, password, 'another-password', 'long-enough-1'], clean = (list) => !list.some((t) => secrets.some((s) => t.includes(s)));
  check('no password or token on Storybook’s channel', frames.length > 0 && clean(frames));
  check('in the console', clean(said));
  check('in an address', clean([page.url(), ...out]));
  check('or in the project', clean([readFileSync(journeyFile, 'utf8'), readFileSync(settings, 'utf8')]) && readFileSync(journeyFile, 'utf8') === kept);
  check('the other project’s link was never touched', fake.shares.has('theirs') && !fake.calls.some((c) => c.at.includes('theirs')));
  check('no cookies are sent', fake.calls.every((c) => !c.cookie));
// The copies hold the fonts that the stories use, so those are fetched from the same places once more.
  const homes = new Set([...own].map((u) => new URL(u).host));
  const strange = [...out].filter((u) => !u.startsWith(api) && !homes.has(new URL(u).host));
  check(`nothing goes anywhere else ${strange.join(' ')}`, !strange.length);
};

try { await flow(); } catch (e) {
  failed++;
  console.log('  STOPPED', e.message.split('\n').slice(0, 6).join('\n  '));
  await page.screenshot({ path: join(resolve(shots ?? '/tmp'), 'stopped.png') });
} finally {
  if (had) writeFileSync(settings, had); else rmSync(settings, { force: true });
  await browser.close();
  stop();
}
const seen = [...new Set(errors)];
check(`no errors in the page${seen.length ? `:\n       ${seen.slice(0, 5).map((e) => e.slice(0, 300)).join('\n       ')}` : ''}`, !seen.length);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
