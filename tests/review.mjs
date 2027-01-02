/**
 * A client and a teammate on a link, in a real browser with the real server behind it: comments, approval, versions.
 *
 *   npm --prefix share-src ci && npm --prefix share-src run build && node tests/review.mjs
 *   node tests/review.mjs --shots /some/folder      also takes pictures, 1440 and 390 wide
 *
 * CHROMIUM=/path/to/chrome uses that browser instead of Playwright's own.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { FILES, PASSWORD, startReview } from './review-server.mjs';

const at = process.argv.indexOf('--shots'), shots = at < 0 ? undefined : process.argv[at + 1], port = 6224, base = `http://localhost:${port}`;
if (shots) mkdirSync(shots, { recursive: true });
let failed = 0, passed = 0;
const check = (name, ok, more = '') => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name, ok ? '' : more); };
const soon = async (test, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ } return false; };
const expect = async (name, test, ms) => check(name, await soon(test, ms));

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM }), all = [];
let s;

/** Somebody with a browser of their own. `calls` are what their page asked the server. */
async function person(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1, ...options }), page = await context.newPage(), seen = { errors: [], out: [], calls: [] };
  all.push(seen);
  const watch = (p) => {
    p.on('pageerror', (e) => seen.errors.push(e.message));
    // The browser itself writes down every answer that isn't 200, and some of those are meant.
    p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) seen.errors.push(m.text()); });
    p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) seen.calls.push(u.pathname.split('/').slice(4).join('/')); });
  };
  watch(page);
  await context.route((url) => url.origin !== base && !/^(blob|data):/.test(url.href), (route) => {
    const url = route.request().url(), file = url.startsWith(FILES) && s.real.files.get(url.slice(FILES.length));
    if (!url.startsWith(FILES)) { seen.out.push(url); return route.abort(); }
    return route.fulfill({ status: file ? 200 : 404, headers: { 'access-control-allow-origin': '*' }, body: file || '' });
  });
  return { context, page, seen };
}
const open = async (page, password = PASSWORD, path = '') => { await page.goto(`${base}/s/${s.id}${path}`); if (password) { await page.fill('#password', password); await page.keyboard.press('Enter'); } await page.waitForSelector('.jc-canvas, .jc-play'); };
const picture = (page, name) => shots && page.waitForTimeout(800).then(() => page.screenshot({ path: join(shots, `${name}.png`) }));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const tabTo = async (page, name) => { if (!await page.locator('.jc-tabs').count()) await page.locator('.jc-review').click(); await page.getByRole('tab', { name }).click(); };
const thread = (page, text) => page.locator('.jc-thread', { hasText: text });
/** As if they came back to the tab. The page only asks again after 3 seconds. */
const back = async (page) => { await page.waitForTimeout(3100); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); };
const pinOnHome = async (page, phone) => { await page.locator('.jc-card[data-screen=home] .jc-live[data-state=shown]').waitFor(); await button(page, 'Comment').first().click(); const b = await page.locator('.jc-card[data-screen=home] .jc-face').boundingBox(); await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * (phone ? 0.3 : 0.25)); };
const feedback = async () => (await (await s.client('Looker'))('feedback'));

for (const [size, options] of Object.entries({ 1440: {}, 390: PHONE })) {
  const phone = size === '390';
  s = await startReview(port);
  await s.next();
  const kim = await s.client('Kim');
  await kim('comment', { version: 2, screen: 'coupon', x: 0.5, y: 0.5, text: 'Do we need coupons?' });
  await kim('comment', { version: 2, screen: 'cart', x: 0.5, y: 0.5, text: 'Can the total be bigger?' });
  await kim('approve', { version: 2 });
  await s.next();

  console.log(`A client, ${size}`);
  const ana = await person(options), { page } = ana;
  await page.goto(`${base}/s/${s.id}`);
  await expect('asks for the password', () => page.locator('#password').isVisible());
  await open(page);
  check('nothing says view only, and nothing can be changed', !(await page.getByText('View only').count()) && !(await page.getByRole('button', { name: /Add screens|Connect|Stories|Share/ }).count()));
  check('no versions for a client', !(await page.locator('.jc-versions').count()));
  await picture(page, `canvas-${size}`);

  // With the keyboard: C, then the spot.
  await pinOnHome(page, phone);
  const box = page.getByPlaceholder('What should change here?');
  await expect('a pin opens the box to write in', () => box.isVisible());
  check('with the keyboard in it', await soon(() => box.evaluate((e) => document.activeElement === e)));
  const evil = '<img src=x onerror="window.hacked=1"><b>Smaller photo</b>';
  await box.fill(evil);
  await picture(page, `write-${size}`);
  await page.keyboard.press('Enter');
  await expect('asks for a name before it is sent', () => page.getByLabel('Your name').evaluate((e) => document.activeElement === e));
  check('and sends nothing yet', !ana.seen.calls.includes('comment'));
  await page.keyboard.type('Ana <i>A</i>');
  await page.keyboard.press('Enter');
  await expect('sends it', async () => !(await box.count()) && (await feedback()).comments.length === 3);
  await tabTo(page, /Comments/);
  await expect('the comment is there as text', () => thread(page, evil).isVisible());
  check('and did nothing', await page.evaluate(() => window.hacked === undefined && !document.querySelector('.jc-thread img, .jc-thread b b')));
  check('the name as text too', await page.getByText('Ana <i>A</i>', { exact: true }).first().isVisible());
  check('one that came with the file can only be read', await (async () => { await thread(page, 'donut sells out').locator('.jc-num').click(); return !(await thread(page, 'donut sells out').getByRole('button', { name: /Resolve|Delete|Reply/ }).count()) && !(await thread(page, 'donut sells out').locator('textarea').count()); })());
  await tabTo(page, /Comments/);
  await expect('one on a screen that is gone is in the list, with its version', async () => /Version 2/.test(await thread(page, 'Do we need coupons?').textContent()));
  check('others are marked as clients', /Client/.test(await thread(page, 'Do we need coupons?').locator('.jc-who').textContent()));
  await thread(page, 'Do we need coupons?').locator('.jc-num').click();
  await expect('and can be answered', () => thread(page, 'Do we need coupons?').locator('textarea').isVisible());
  check('only the team, or who wrote it, resolves', !(await button(thread(page, 'Do we need coupons?'), 'Resolve').count()));
  await picture(page, `comments-${size}`);
  await thread(page, 'Do we need coupons?').locator('textarea').fill('I don’t think so');
  check('a name is asked once', !(await page.getByLabel('Your name').count()));
  await page.keyboard.press('Enter');
  await expect('an answer shows', async () => /I don’t think so/.test(await thread(page, 'Do we need coupons?').locator('.jc-reply').textContent()));

  console.log(`Somebody else, ${size}`);
  const ben = await person(options);
  await open(ben.page);
  await tabTo(ben.page, /Comments/);
  await expect('sees the comment', () => thread(ben.page, 'Smaller photo').isVisible());
  await kim('comment', { version: 3, screen: 'search', x: 0.5, y: 0.5, text: 'Said just now' });
  await back(ben.page);
  await expect('sees a new one without a reload, on coming back', () => thread(ben.page, 'Said just now').isVisible());
  if (!phone) {
    await kim('comment', { version: 3, screen: 'search', x: 0.5, y: 0.6, text: 'Said later' });
    await expect('and by waiting', () => thread(ben.page, 'Said later').isVisible(), 24_000);
    await ben.page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    const n = ben.seen.calls.length;
    await ben.page.waitForTimeout(21_000);
    check('asks nothing while nobody looks', ben.seen.calls.length === n);
  }

  console.log(`Resolve and remove, ${size}`);
  await page.reload();
  await expect('a reload doesn’t ask again', () => page.locator('.jc-canvas').isVisible());
  await tabTo(page, /Comments/);
  await thread(page, 'Smaller photo').locator('.jc-num').click();
  await button(thread(page, 'Smaller photo'), 'Resolve').click();
  await expect('their own comment can be resolved', async () => !(await thread(page, 'Smaller photo').count()) && (await feedback()).comments.some((c) => c.done));
  await button(page, 'Resolved').click();
  await thread(page, 'Smaller photo').locator('.jc-num').click();
  await button(thread(page, 'Smaller photo'), 'Open again').click();
  await expect('and opened again', () => button(thread(page, 'Smaller photo'), 'Resolve').isVisible());
  await button(thread(page, 'Smaller photo'), 'Delete').click();
  check('asks before it deletes', (await feedback()).comments.some((c) => /Smaller/.test(c.text)));
  await button(thread(page, 'Smaller photo'), 'Delete for good').click();
  await expect('deletes it', async () => !(await thread(page, 'Smaller photo').count()) && !(await feedback()).comments.some((c) => /Smaller/.test(c.text)));

  console.log(`In Play, ${size}`);
  await page.goto(`${base}/s/${s.id}#/play/snack`);
  await page.reload();
  await page.locator('.jc-device iframe[data-shown]').waitFor();
  await page.locator('.jc-play').focus();
  await page.keyboard.press('c');
  const device = await page.locator('.jc-device').boundingBox();
  await page.mouse.click(device.x + device.width * 0.4, device.y + device.height * 0.3);
  await expect('a pin on the screen that plays', () => box.isVisible());
  await picture(page, `play-${size}`);
  await box.fill('Offline words');
  check('knows the name after a reload', !(await page.getByLabel('Your name').count()));
  await ana.context.setOffline(true);
  await page.keyboard.press('Enter');
  await expect('offline: says so, and keeps the words', async () => /offline/.test(await page.locator('.jc-toast').textContent()) && (await box.inputValue()) === 'Offline words');
  await picture(page, `offline-${size}`);
  await ana.context.setOffline(false);
  await box.press('Enter');
  await expect('and sends them later', async () => (await feedback()).comments.some((c) => c.text === 'Offline words' && c.screen === 'snack' && c.version === 3));
  if (!phone) {
    s.world.trouble[`POST /view/${s.id}/reply`] = [409, { error: 'full', message: 'This link can’t hold more answers.' }];
    const reply = thread(page, 'Offline words').locator('textarea');
    await reply.fill('One too many');
    await reply.press('Enter');
    await expect('a full link says so, and keeps the words', async () => /can’t hold more/.test(await page.locator('.jc-toast').last().textContent()) && (await reply.inputValue()) === 'One too many');
    s.world.trouble = {};
    await reply.fill('');
  }

  console.log(`Approving, ${size}`);
  await tabTo(page, /Approval/);
  await button(page, 'Approve this journey').click();
  await expect('approves', () => page.getByText('Approved by Ana').isVisible());
  check('this version', (await feedback()).approvals.some((a) => a.version === 3 && !a.team));
  await picture(page, `approved-${size}`);
  await button(page, 'Take back').click();
  await expect('takes it back', async () => await button(page, 'Approve this journey').isVisible() && !(await feedback()).approvals.some((a) => a.version === 3));
  if (phone) await ben.page.keyboard.press('Escape');
  await tabTo(ben.page, /Approval/);
  await button(ben.page, 'Approve this journey').click();
  await expect('without a name it asks for one', () => ben.page.getByLabel('Your name').evaluate((e) => document.activeElement === e));
  await ben.page.keyboard.type('Ben');
  await ben.page.keyboard.press('Enter');
  await expect('and then approves', () => ben.page.getByText('Approved by Ben').isVisible());

  console.log(`A newer version, ${size}`);
  await s.next();
  await soon(async () => !(await page.locator('.jc-toast').count()), 10_000); // from before
  await button(page, 'Approve this journey').click();
  await expect('an old one can’t be approved, and the page says why', () => page.locator('.newer').isVisible());
  check('without a message in red', !(await page.locator('.jc-toast[data-bad]').count()) && await page.getByRole('button', { name: 'Open it' }).isVisible());
  await picture(page, `newer-${size}`);
  await page.locator('.newer button').click();
  await expect('opens it', async () => !(await page.locator('.newer').count()) && await page.locator('.jc-play').isVisible());

  console.log(`A new password, ${size}`);
  await tabTo(page, /Comments/);
  await thread(page, 'Offline words').locator('.jc-num').click();
  await thread(page, 'Offline words').locator('textarea').fill('Half written');
  await s.ask('POST', `/shares/${s.id}/password`, { as: s.people.robin, body: { password: 'cupcakes now' } });
  await page.keyboard.press('Enter');
  await expect('asks for the password again', () => page.locator('#password').isVisible());
  check('with the journey out of sight', !(await page.locator('.jc-play').isVisible()));
  await page.fill('#password', 'nope nope');
  await page.keyboard.press('Enter');
  await expect('a wrong one is a wrong one', async () => /isn’t the password/.test(await page.textContent('#note')));
  await page.fill('#password', 'cupcakes now');
  await page.keyboard.press('Enter');
  await expect('and the words are still there', async () => await thread(page, 'Offline words').locator('textarea').isVisible() && (await thread(page, 'Offline words').locator('textarea').inputValue()) === 'Half written');
  await thread(page, 'Offline words').locator('textarea').press('Enter');
  await expect('to send', async () => /Half written/.test(await thread(page, 'Offline words').locator('.jc-reply').textContent()));

  console.log(`A link without a password, ${size}`);
  const cy = await person(options);
  await cy.page.addInitScript(() => { if (window === top) new MutationObserver(() => { if (document.getElementById('password')) window.asked = true; }).observe(document, { childList: true, subtree: true }); });
  await cy.page.goto(`${base}/s/${s.free}`);
  await expect('opens by itself', () => cy.page.locator('.jc-canvas').isVisible());
  check('and never shows the form', await cy.page.evaluate(() => !window.asked));
  await pinOnHome(cy.page, phone);
  await cy.page.getByPlaceholder('What should change here?').fill('From a free link');
  await cy.page.getByLabel('Your name').fill('Cy');
  await cy.page.keyboard.press('Enter');
  await expect('takes comments', () => cy.page.locator('.jc-card[data-screen=home] .jc-pin:not(.jc-pin-new)').isVisible());

  console.log(`A teammate, ${size}`);
  const robin = await person(options), r = robin.page;
  await r.addInitScript(() => { window.gone = []; const free = URL.revokeObjectURL; URL.revokeObjectURL = (u) => { window.gone.push(u); free.call(URL, u); }; });
  /** As the account page does it. */
  const walkIn = async (hash = '', as) => { await r.goto(`${base}/account`); await r.evaluate(([id, key]) => sessionStorage.setItem(`journey-canvas/guest/${id}`, key), [s.id, await s.key(as)]); await r.goto(`${base}/s/${s.id}${hash}`); };
  await walkIn();
  await expect('needs no password', () => r.locator('.jc-canvas').isVisible());
  await tabTo(r, /Comments/);
  await thread(r, 'Do we need coupons?').locator('.jc-num').click();
  await thread(r, 'Do we need coupons?').locator('textarea').fill('Gone already');
  check('nor a name', !(await r.getByLabel('Your name').count()));
  await r.keyboard.press('Enter');
  await expect('answers with their own name', async () => /Robin Doe/.test(await thread(r, 'Do we need coupons?').locator('.jc-reply').last().textContent()));
  await button(thread(r, 'Do we need coupons?'), 'Resolve').click();
  await expect('resolves what others wrote', async () => !(await thread(r, 'Do we need coupons?').count()));
  await walkIn('#versions', s.people.mia);
  await expect('#versions opens the list', async () => (await r.locator('.vers li').count()) === 4);
  const rows = await r.locator('.vers li').allTextContents();
  check('newest first, with what is online', /^Version 4Online now/.test(rows[0]) && /Robin Doe, 9 screens/.test(rows[0]), rows[0]);
  check('and who approved which', /Ana <i>A<\/i> took their approval back/.test(rows[1]) && /Approved by Ben/.test(rows[1]) && /Approved by Kim/.test(rows[2]), rows.join('\n'));
  check('the address has no # left', !/#/.test(r.url()));
  await picture(r, `versions-${size}`);

  console.log(`Two versions side by side, ${size}`);
  await r.locator('.ver').nth(2).focus();
  await r.keyboard.press('Enter');
  await expect('the chosen one and the one online', async () => (await r.getByLabel('The older version').inputValue()) === '2' && (await r.getByLabel('The newer version').inputValue()) === '4');
  const pairs = () => r.locator('.pair h3').allTextContents();
  await expect('what is different comes first, the rest is folded', async () => (await pairs()).join() === 'CartChanged,CouponRemoved');
  check('says how much', /1 changed, 1 removed/.test(await r.locator('.compare [role=status]').textContent()));
  const inside = (i) => r.locator('.pair').first().locator('iframe').nth(i).evaluate((f) => f.contentDocument.querySelector('h1')?.textContent);
  await expect('shows both', async () => (await inside(0)) === 'Cart' && (await inside(1)) === 'Your cart');
  check('locked as everywhere', await r.evaluate(() => [...document.querySelectorAll('.shot iframe')].every((f) => f.src.startsWith('blob:') && f.getAttribute('sandbox') === 'allow-same-origin')));
  await expect('a long page shows whole', () => r.locator('.shot').first().evaluate((e) => e.offsetHeight > e.offsetWidth * 2.3));
  check('nothing scrolls sideways', await r.evaluate(() => { const b = document.querySelector('.compare-body'); return b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
  await picture(r, `compare-${size}`);
  if (phone) {
    check('one at a time on a phone', await r.locator('.pair').first().locator('figure').evaluateAll((all) => all.map((f) => getComputedStyle(f).visibility).join() === 'hidden,visible'));
    await r.locator('.flip button').first().click();
    await expect('and a press turns to the other', () => r.locator('.pair').first().locator('figure').evaluateAll((all) => all.map((f) => getComputedStyle(f).visibility).join() === 'visible,hidden'));
    await picture(r, `compare-before-${size}`);
  }
  await r.locator('.compare .jc-fold').click();
  await expect('the same ones can be seen too', async () => (await pairs()).length === 10);
  const old = await r.locator('.shot iframe').first().getAttribute('src');
  await r.getByLabel('The older version').selectOption('1');
  await expect('another version can be chosen', async () => (await pairs()).slice(0, 2).join() === 'HomeChanged,DeliveryAdded');
  check('the old pictures give their memory back', await r.evaluate((u) => window.gone.includes(u), old));
  s.world.trouble[`POST /view/${s.id}/version`] = [404, { error: 'not_found', message: 'This version isn’t kept any more.' }];
  await r.getByLabel('The newer version').selectOption('3');
  await expect('says when one can’t be had', () => r.getByText('This version isn’t kept any more.').isVisible());
  s.world.trouble = {};
  await button(r, 'Try again').click();
  await expect('and tries again', async () => (await pairs()).length > 1);
  await r.keyboard.press('Escape');
  await expect('Escape goes back to the row', async () => !(await r.locator('.compare').count()) && await r.evaluate(() => /^Version 2/.test(document.activeElement.textContent)));
  if (phone) for (const el of ['.jc-tools .jc-tool', '.jc-top .jc-btn', '.jc-panel .jc-btn-icon']) check(`room for a finger: ${el}`, await r.locator(el).evaluateAll((all) => all.every((e) => e.offsetHeight >= 40 && e.offsetWidth >= 40)));

  check('nothing asked for from outside', !all.some((p) => p.out.length), all.flatMap((p) => p.out).join(' '));
  check('no errors in any page', !all.some((p) => p.errors.length), all.flatMap((p) => p.errors).join('\n'));
  for (const p of [ana, ben, cy, robin]) await p.context.close();
  all.length = 0;
  s.close();
}

await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
