/**
 * What screens do to the page around them, in a real browser: phones, focus, the project's toolbar, scrolled pages and what can be pressed.
 * It puts a few awkward stories and a journey in the sample app, and takes them out again.
 *
 *   npm run build && node tests/e2e-screens.mjs --app /path/to/copy --port 6107
 *   ... --static          the built Storybook, which is view only
 *   ... --only focus      one part: phone, focus, toolbar, scroll, buttons, play or touch
 */
import { spawn } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? true; };
const app = resolve(arg('app') ?? fileURLToPath(new URL('../example', import.meta.url)));
const port = Number(arg('port') ?? 6107), base = `http://localhost:${port}`, built = process.argv.includes('--static'), only = arg('only'), shots = arg('shots');
const file = join(app, '.storybook/journeys/late-snack.journey.json'), stories = join(app, 'src/screens/Awkward.stories.tsx');

let failed = 0, passed = 0;
const check = (name, ok, more) => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || more === undefined ? '' : JSON.stringify(more)); };
const soon = async (test, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ }
  return false;
};
const expect = async (name, test, ms) => check(name, await soon(test, ms));
const journey = () => JSON.parse(readFileSync(file, 'utf8'));

/* ---------- The journey ---------- */

const at = (id, story, x, y = 0, more) => ({ id, x, y, story: `awkward--${story}`, ...more });
const link = (from, to, label) => ({ id: `${from}-${to}`, from, to, label });
const START = {
  version: 1, name: 'Late snack', size: 'phone',
  screens: [
    at('orders', 'long-page', 0), at('inner', 'long-list', 350), at('table', 'wide-table', 700), at('cart', 'open-drawer', 1050), at('login', 'two-ways', 1400), at('done', 'plain', 1750),
    at('zero', 'focus-at-once', 0, 550), at('soon', 'focus-soon', 350, 550), at('late', 'focus-late', 700, 550), at('always', 'focus-again', 1050, 550), at('dialog', 'focus-dialog', 1400, 550), at('typed', 'typed-in', 1750, 550),
  ],
  links: [
    link('orders', 'inner', 'Order 3'), link('inner', 'table', 'Order 12'), link('table', 'cart', 'Order 1043'), link('cart', 'login', 'Pay now'), link('login', 'done', 'Sign in'), { ...link('login', 'orders', 'Sign in') },
    link('done', 'zero', 'Go on'), link('zero', 'always', 'Go on'),
  ],
  comments: [], approvals: [],
};

/* ---------- Storybook ---------- */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let stop;
if (built) {
  const server = createServer((req, res) => {
    const path = join(app, 'storybook-static', normalize(decodeURIComponent(new URL(req.url, base).pathname)).replace(/\/$/, '/index.html'));
    try { const body = readFileSync(path); res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  }).listen(port);
  stop = () => server.close();
} else {
  copyFileSync(fileURLToPath(new URL('awkward.stories.tsx', import.meta.url)), stories);
  writeFileSync(file, JSON.stringify(START));
  const sb = spawn('npx', ['storybook', 'dev', '-p', String(port), '--ci', '--no-open', '--exact-port'], { cwd: app, detached: true, stdio: 'ignore' });
  stop = () => { try { process.kill(-sb.pid); } catch { /* already gone */ } rmSync(file, { force: true }); rmSync(stories, { force: true }); };
}
if (!await soon(async () => (await fetch(`${base}/index.json`)).ok, 60_000)) { stop(); throw new Error('Storybook did not start.'); }

/* ---------- The browser ---------- */

const browser = await chromium.launch(), errors = [];
const open = async (path, options) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], ...options })).newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${base}/?path=${path}`);
  return page;
};
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: join(resolve(shots), `${name}.png`) }); } };
const box = (page, selector) => page.locator(selector).first().boundingBox();
const slug = built ? 'order-a-snack' : 'late-snack';
/** The screen being played, once a person could see it. */
const played = async (page, id) => { await page.locator(`.jc-device${id ? `[data-play="${id}"]` : ''} iframe[data-shown]`).first().waitFor(); return page.frameLocator('.jc-device iframe[data-shown]'); };

const parts = {
  async phone() {
    console.log('On a phone');
    for (const width of [390, 599]) {
      const page = await open(`/journeys/${slug}`, { viewport: { width, height: 844 } });
      await expect(`the canvas fills a window of ${width} px`, async () => (await box(page, '.jc-canvas')).height > 700);
      await page.goto(`${base}/?path=/journeys/${slug}/play`);
      await expect('and so does Play', async () => (await box(page, '.jc-stage')).height > 500 && (await box(page, '.jc-device')).height > 400);
      await page.context().close();
    }
    const page = await open('/journeys/order-a-snack', { viewport: { width: 390, height: 844 } });
    const cut = () => page.evaluate(() => [...document.querySelectorAll('.jc :is(button,input,select,h2,.jc-pop,.jc-tools)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.jc-world') && (r.left < -1 || r.right > innerWidth + 1); }).map((e) => e.textContent || e.className).concat(document.scrollingElement.scrollWidth > innerWidth ? ['sideways'] : []));
    await page.locator('.jc-tools').waitFor();
    if (!built) {
      for (let i = 0; i < 12; i++) await page.keyboard.press('-');
      await page.waitForTimeout(350);
      const dots = await page.locator('.jc-port').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().width));
      check('the dots to connect with stay large enough for a finger', dots.length > 0 && dots.every((w) => w >= 23.9), dots);
      await page.keyboard.press('0');
      await page.waitForTimeout(350);
    }
    const all = [['the canvas'], ['Review', /^Review/], ['Share', 'Share', 'Escape'], ['Play', 'Play']];
    for (const [name, press, close] of all) {
      if (press) await page.getByRole('button', { name: press }).first().click();
      await page.waitForTimeout(350);
      const bad = await cut();
      check(`nothing is cut off: ${name}`, !bad.length, bad);
      await shot(page, `phone-${name}`);
      if (name === 'Review') await page.getByRole('button', { name: 'Close review' }).click();
      if (close) await page.keyboard.press(close);
    }
    await page.context().close();
  },

  async focus() {
    if (built) return;
    console.log('Stories that focus themselves');
    const text = 'the quick brown fox jumps over the lazy dog, twice. ', inside = (page, id, act) => page.locator(`[data-screen=${id}] iframe`).evaluate(act);
    let page = await open('/journeys/late-snack');
    await page.locator('.jc-canvas').waitFor();
    for (let i = 0; i < 50; i++) { await page.keyboard.press('='); await page.waitForTimeout(60); }
    check('the keys stay on the canvas while the cards load', await page.locator('.jc-zoom').innerText().then((t) => t.includes('200%')));
    await page.keyboard.press('0');
    await page.keyboard.press('c');
    await expect('also at the end', () => page.locator('.jc-tip').count());
    await expect('a story that types still fills itself in', () => inside(page, 'typed', (f) => [...f.contentDocument.querySelectorAll('input')].map((i) => i.value).join() === '4242 4242 4242,Sam Baker' && f.contentDocument.body.innerText.includes('Card left')));
    await page.context().close();

    page = await open('/journeys/late-snack');
    await page.locator('.jc-canvas').waitFor();
    await page.keyboard.press('c');
    const b = await box(page, '[data-screen=done] .jc-face');
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.locator('.jc-write textarea:focus').waitFor();
    await page.evaluate(() => { window.lefts = 0; document.querySelector('.jc-write textarea').addEventListener('blur', () => { window.lefts++; }); });
    await page.keyboard.type(text.repeat(2), { delay: 25 });
    check('a comment keeps every letter while the cards load', await page.locator('.jc-write textarea').inputValue() === text.repeat(2), await page.locator('.jc-write textarea').inputValue());
    check('and only the browser’s own dialog could touch the box', await page.evaluate(() => window.lefts) <= 1, await page.evaluate(() => window.lefts));
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Close review' }).click();
    await page.getByRole('button', { name: 'Add screens' }).first().click();
    const search = page.getByRole('searchbox', { name: 'Find a story' }), names = ['Focus again', 'Focus dialog', 'Open drawer', 'Focus soon'];
    // Pressing one that is there already would only show it.
    const rest = START.screens.filter((s) => !names.some((n) => s.story.endsWith(n.toLowerCase().replace(' ', '-'))));
    writeFileSync(file, JSON.stringify({ ...START, screens: rest, links: START.links.filter((l) => [l.from, l.to].every((id) => rest.some((s) => s.id === id))) }));
    await expect('the list knows which ones are gone', () => page.locator('[data-screen]').count().then((n) => n === rest.length));
    for (const name of names) {
      await search.fill(name);
      await page.locator('.jc-leaf', { hasText: name }).last().click();
      await search.fill('');
      await search.focus();
      await page.keyboard.type(text, { delay: 25 });
      check(`so does a search after adding “${name}”`, await search.inputValue() === text, await search.inputValue());
    }
    writeFileSync(file, JSON.stringify(START));
    await page.context().close();

    for (const id of ['zero', 'soon', 'late', 'always', 'dialog', 'cart']) {
      page = await open(`/journeys/late-snack/play/${id}`);
      await played(page);
      await page.waitForTimeout(id === 'late' ? 1500 : 800);
      await page.keyboard.press('Escape');
      await expect(`the keys work in Play on “${id}”`, () => !page.url().includes('/play'));
      await page.context().close();
    }
    page = await open('/journeys/late-snack/play/soon');
    await (await played(page)).getByLabel('Snack').click();
    await page.keyboard.type('Cupcake 1');
    check('but whoever presses in a screen types there', await (await played(page)).getByLabel('Snack').inputValue() === 'Cupcake 1');
    await page.context().close();
    page = await open('/journeys/late-snack/play/cart');
    await played(page);
    await page.waitForTimeout(400);
    for (let i = 0; i < 12 && await page.evaluate(() => document.activeElement?.tagName !== 'IFRAME'); i++) await page.keyboard.press('Tab');
    await page.waitForTimeout(100);
    await page.keyboard.press('Tab');
    check('and Tab leads into the drawer that is open there', await (await played(page)).locator(':focus').getAttribute('aria-label') === 'Close');
    await page.context().close();
  },

  async toolbar() {
    console.log('What is chosen in Storybook’s toolbar');
    const dark = 'rgb(51, 51, 51)', paint = (frame) => frame.locator('body').evaluate((b) => getComputedStyle(b).backgroundColor);
    const card = (page) => page.frameLocator('.jc-live[data-state=shown] iframe').first(), chosen = '&globals=backgrounds.value:dark';
    let page = await open('/story/screens-cart--default');
    await page.frameLocator('#storybook-preview-iframe').locator('#storybook-root *').first().waitFor();
    await page.getByRole('button', { name: 'Journeys' }).click();
    await expect('without a choice nothing is added to the address', async () => await paint(card(page)) !== dark && !page.url().includes('globals'));
    await page.getByRole('button', { name: 'Stories', exact: true }).click();
    await page.getByRole('button', { name: 'Preview background' }).click();
    await page.getByRole('option', { name: 'dark' }).click();
    await soon(() => page.url().includes(chosen));
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Journeys' }).click();
    await expect('a card shows the background that was chosen', async () => await paint(card(page)) === dark);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect('so does Play', async () => await paint(await played(page)) === dark);
    check('and the address keeps it', page.url().endsWith(`/play${chosen}`), page.url());
    await page.reload();
    await expect('also after a reload', async () => await paint(await played(page)) === dark);
    if (built) {
      await page.getByRole('button', { name: 'Share' }).click();
      await page.getByRole('button', { name: 'Copy link' }).click();
      const text = () => page.evaluate(() => navigator.clipboard.readText());
      await expect('a link carries it', async () => (await text()).endsWith(`/play${chosen}`));
      await page.keyboard.press('Escape');
    }
    await page.evaluate((path) => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')); }, `?path=/journeys/${slug}&globals=backgrounds.value:light`);
    await expect('a change while the page is open reaches the cards', async () => await card(page).locator('body').evaluate((b) => getComputedStyle(b).backgroundColor) === 'rgb(248, 248, 248)');
    await page.goBack();
    await expect('and the way back does too', async () => await paint(await played(page)) === dark);
    await page.getByRole('button', { name: /^Stop/ }).click();
    await page.getByRole('button', { name: 'Stories', exact: true }).click();
    await expect('it is still chosen in Storybook afterwards', async () => page.url().includes(chosen) && await paint(page.frameLocator('#storybook-preview-iframe')) === dark);
    await page.context().close();
  },

  async scroll() {
    if (built) return;
    console.log('Comments on a scrolled page');
    const near = (a, b, by = 3) => Math.abs(a - b) <= by, pin = (page, more = '') => page.locator(`.jc-pin${more}`).first();
    /** The point of a pin, which is its bottom left corner, and the middle of a button in the screen. */
    const tip = async (page, more) => { const b = await pin(page, more).boundingBox(); return { x: b.x, y: b.y + b.height }; };
    const middle = async (at) => { const b = await at.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const down = async (page, by) => { const b = await box(page, '.jc-device'); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.wheel(0, by); await page.waitForTimeout(250); };
    for (const [id, name] of [['orders', 'a page that scrolls'], ['inner', 'a list that scrolls in a page']]) {
      const page = await open(`/journeys/late-snack/play/${id}`), order = (n) => page.frameLocator('.jc-device iframe').getByRole('button', { name: `Order ${n}`, exact: true });
      await played(page, id);
      await page.getByRole('button', { name: 'Comment', exact: true }).click();
      await down(page, 900);
      const at = await middle(order(18));
      check(`${name}: the wheel still scrolls it while you pick a spot`, at.y > 0 && at.y < 900, at);
      await page.mouse.click(at.x, at.y);
      await page.locator('.jc-write textarea').fill('Wrong price');
      check('the press only places the comment', page.url().endsWith(`/play/${id}`) && !await page.locator('.jc-exits[data-nudge]').count());
      await expect('and the pin is where it was pressed', async () => { const now = await middle(order(18)); return near((await tip(page)).y, now.y) && near((await tip(page)).x, now.x); });
      await page.getByRole('button', { name: 'Comment', exact: true }).last().click();
      await expect('the file says how far the page was scrolled', () => { const c = journey().comments.at(-1); return c?.screen === id && c.scroll > 500 && c.y > 0 && c.y < 1; });
      const stood = (await middle(order(18))).y;
      await down(page, 300);
      const moved = await middle(order(18));
      check('the pin goes along when the page scrolls', stood - moved.y > 100 && near((await tip(page)).y, moved.y), [moved, await tip(page)]);
      await down(page, -3000);
      const b = await box(page, '.jc-device');
      check('and waits at the edge when its place is out of sight', near((await tip(page, '[data-off=down]')).y, b.y + b.height), await tip(page));
      await shot(page, `scroll-play-${id}`);
      await pin(page).click();
      await expect('pressing it scrolls to the place', async () => near((await tip(page)).y, (await middle(order(18))).y) && !await page.locator('.jc-pin[data-off]').count());

      await page.goto(`${base}/?path=/journeys/late-snack`);
      const card = page.locator(`[data-screen=${id}]`), face = card.locator('.jc-face');
      await card.locator('.jc-live[data-state=shown]').waitFor();
      const edge = async (e) => { const f = await face.boundingBox(); return near((await tip(page, e)).y, f.y + f.height); };
      await expect('on the canvas it is at the bottom of the card, with a sign', () => edge('[data-off=down]'));
      await shot(page, `scroll-canvas-${id}`);
      await card.locator('.jc-pin').click();
      const row = async () => { const f = await face.boundingBox(), r = await card.locator('iframe').evaluate((el) => { const r = [...el.contentDocument.querySelectorAll('button')].find((e) => e.textContent === 'Order 18').getBoundingClientRect(); return (r.top + r.height / 2) / el.contentWindow.innerHeight; }); return f.y + r * f.height; };
      await expect('opening it scrolls the picture there', async () => !await card.locator('.jc-pin[data-off]').count() && near((await tip(page)).y, await row()));
      await shot(page, `scroll-canvas-${id}-open`);
      await page.getByRole('button', { name: 'Resolve', exact: true }).click();
      await expect('and afterwards the picture is as it was', () => card.locator('iframe').evaluate((el) => [...el.contentDocument.querySelectorAll('*')].every((e) => !e.scrollTop)));
      await page.context().close();
    }
    const page = await open('/journeys/late-snack/play/inner');
    await played(page, 'inner');
    await down(page, 900);
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    const bar = await box(page, '.jc-device');
    await page.mouse.click(bar.x + bar.width / 2, bar.y + 12);
    await page.locator('.jc-write textarea').fill('Shorter');
    await page.getByRole('button', { name: 'Comment', exact: true }).last().click();
    await expect('a bar that stays put has no scroll', () => { const c = journey().comments.at(-1); return c.text === 'Shorter' && !('scroll' in c); });
    await page.goto(`${base}/?path=/journeys/late-snack/play/login`);
    await played(page, 'login');
    await page.getByRole('button', { name: 'Comment', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect('the keyboard can still place one', () => page.locator('.jc-pin-new').count());
    await page.context().close();
  },

  async buttons() {
    if (built) return;
    console.log('What can be pressed on a screen');
    let page = await open('/journeys/late-snack');
    /** Opens a connection by its name, and reads what is offered for it. */
    const offers = async (label) => {
      await page.locator('.jc-label', { hasText: label }).first().click();
      await page.locator('.jc-chip').nth(1).waitFor();
      return page.locator('.jc-chip').allTextContents();
    };
    const name = page.locator('.jc-link-pop input'), more = page.locator('.jc-chips>span').last();
    let list = await offers('Pay now');
    check('what is in an open drawer comes first', list[0] === 'Close', list);
    await name.fill('');
    await expect('and it says that there is more', async () => /^Type to find \d+ more$/.test(await more.innerText()));
    await name.fill('check');
    await expect('typing finds the rest', async () => (await page.locator('.jc-chip').allTextContents()).join() === 'Checkout');
    await shot(page, 'buttons-typed');
    await name.fill('Pay now');
    await page.keyboard.press('Escape');

    list = await offers('Order 1043');
    check('rows and boxes that can be pressed are there, before the bars at the top', list.join() === 'Order 1044,Order 1045,See all orders,Menu,Help,Account,Home,Orders', list);
    check('and what is hidden, switched off or has no name isn’t', !list.some((t) => /Not|Bar/.test(t)));
    await shot(page, 'buttons-rows');
    await page.locator('.jc-chip', { hasText: 'See all orders' }).click();
    await expect('choosing one names the connection', () => journey().links.find((l) => l.id === 'table-cart').label === 'See all orders');
    await page.context().close();

    page = await open('/journeys/late-snack/play/table');
    await (await played(page, 'table')).getByText('See all orders').click();
    await expect('pressing that box in Play follows it', () => page.url().endsWith('/play/cart'));
    await (await played(page, 'cart')).getByRole('button', { name: 'Pay now' }).click();
    await expect('so does a button in a drawer', () => page.url().endsWith('/play/login'));
    writeFileSync(file, JSON.stringify(START));
    await page.goto(`${base}/?path=/journeys/late-snack/play/table`);
    await (await played(page, 'table')).getByText('Order 1044').click();
    await page.waitForTimeout(300);
    check('another row doesn’t lead anywhere', page.url().endsWith('/play/table'));
    await (await played(page, 'table')).getByText('Donut').first().click();
    await expect('a row leads on, wherever it is pressed', () => page.url().endsWith('/play/cart'));
    await page.context().close();
  },

  async play() {
    if (built) return;
    console.log('Playing');
    writeFileSync(file, JSON.stringify(START));
    let page = await open('/journeys/late-snack/play/orders');
    const press = async (id, name) => (await played(page, id)).getByRole('button', { name, exact: true }).click(), at = (id) => () => page.url().endsWith(`/play/${id}`);
    const said = page.locator('.jc-said');
    /** How much of the current name shows, from 0 to 1. */
    const shows = () => page.locator('.jc-trail').evaluate((el) => { const a = el.getBoundingClientRect(), b = el.querySelector('[aria-current]').getBoundingClientRect(); return (Math.min(a.right, b.right) - Math.max(a.left, b.left)) / b.width; });
    const seen = [];
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const [id, name, to] of [['orders', 'Order 3', 'inner'], ['inner', 'Order 12', 'table'], ['table', 'Order 1043', 'cart'], ['cart', 'Pay now', 'login']]) {
      if (id === 'table') await (await played(page, id)).getByText(name).click(); else await press(id, name);
      await expect(`“${name}” leads on`, at(to));
      seen.push(await shows());
    }
    check('the name of the screen you are on is always whole', seen.every((s) => s > .99), seen);
    const names = page.locator('.jc-trail li:not([data-cut])');
    check('and older ones give way whole', await names.count() < 5 && await names.first().evaluate((li) => li.offsetLeft >= 0), await names.allTextContents());
    await shot(page, 'play-trail');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.jc-trail button', { hasText: 'wide table' }).click();
    await expect('pressing an earlier one goes back there', async () => at('table')() && await page.locator('.jc-trail li').count() === 3);

    await page.goto(`${base}/?path=/journeys/late-snack/play/login`);
    await press('login', 'Sign in');
    const pick = page.getByRole('dialog', { name: 'Sign in leads to' });
    await expect('one button that leads to two screens asks which', async () => await pick.getByRole('button').count() === 2 && at('login')());
    await shot(page, 'play-two-ways');
    await pick.getByRole('button').nth(1).click();
    await expect('and goes where you say', at('orders'));

    for (const reducedMotion of ['no-preference', 'reduce']) {
      await page.emulateMedia({ reducedMotion });
      await page.goto(`${base}/?path=/journeys/late-snack/play/login`);
      await press('login', 'Send');
      await expect(`a button without a connection says so (${reducedMotion})`, async () => await said.innerText() === 'Send isn’t connected' && await said.evaluate((el) => !!el.closest('[role=status]') && getComputedStyle(el).opacity > .9));
      if (reducedMotion === 'reduce') await shot(page, 'play-said');
      await expect('and only for a moment', async () => !await said.count());
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // One line without a button, and one with a text that somebody typed as they remembered it.
    writeFileSync(file, JSON.stringify({ ...START, screens: START.screens.map((s) => (s.id === 'done' ? { ...s, name: 'Sign in, done' } : s)), links: [{ id: 'bare', from: 'login', to: 'done' }, link('cart', 'login', 'Pay it now')] }));
    await page.goto(`${base}/?path=/journeys/late-snack/play/login`);
    await press('login', 'Send');
    await expect('while a line has no button it says to pick one', async () => await said.innerText() === 'On the canvas, pick the button that leads to Sign in, done');
    await shot(page, 'play-pick');
    await press('login', 'Sign in');
    await expect('a button with the name of that screen leads there all the same', at('done'));
    await page.goto(`${base}/?path=/journeys/late-snack/play/cart`);
    await press('cart', 'Pay now');
    await expect('a text that is nearly the name of the button will do', at('login'));
    writeFileSync(file, JSON.stringify(START));
    await page.goto(`${base}/?path=/journeys/late-snack/play/cart`);
    await press('cart', 'Close');
    await page.waitForTimeout(500);
    check('one that does something by itself doesn’t', !await said.count());

    await page.goto(`${base}/?path=/journeys/late-snack/play/orders`);
    await (await played(page, 'orders')).getByRole('heading').click();
    await page.keyboard.press('ArrowRight');
    await expect('the arrow keys work after a press in the screen', at('inner'));
    await (await played(page, 'inner')).getByText('All orders').click();
    await page.keyboard.press('ArrowLeft');
    await expect('back as well', at('orders'));
    await (await played(page, 'orders')).getByRole('heading').click();
    await page.keyboard.press('1');
    await expect('and the number keys', at('inner'));
    await page.goto(`${base}/?path=/journeys/late-snack/play/login`);
    const email = (await played(page, 'login')).getByLabel('Email');
    await email.click();
    await page.keyboard.type('c1 2');
    check('but not while you type in a field', await email.inputValue() === 'c1 2' && at('login')());
    await page.keyboard.press('Escape');
    await page.keyboard.press('2');
    await expect('Escape leaves the field', at('orders'));
    await page.goto(`${base}/?path=/journeys/late-snack/play/cart`);
    const drawer = (await played(page, 'cart')).getByRole('dialog');
    await drawer.click({ position: { x: 200, y: 60 } });
    await page.keyboard.press('Escape');
    await expect('Escape first closes the drawer that is open', async () => at('cart')() && !await drawer.count());
    await page.keyboard.press('c');
    await expect('C picks a spot for a comment', () => page.locator('.jc-play-pinner').count());
    await page.keyboard.press('Escape');
    await expect('Escape ends that', async () => !await page.locator('.jc-play-pinner').count() && at('cart')());
    await page.keyboard.press('Escape');
    await expect('and then stops playing', () => !page.url().includes('/play'));

    await page.goto(`${base}/?path=/journeys/late-snack/play/orders`);
    await played(page, 'orders');
    await page.waitForTimeout(500);
    // A frame of the film is empty when no screen with a drawn story covers the middle of the stage.
    await page.evaluate(() => {
      window.film = [];
      const look = () => {
        window.film.push([...document.querySelectorAll('.jc-stage iframe')].some((f) => { let see = 1; for (let el = f; el && el.className !== 'jc-stage'; el = el.parentElement) see *= getComputedStyle(el).opacity; return see > .95 && !!f.contentDocument?.getElementById('storybook-root')?.childElementCount; }));
        if (window.film.length < 2000) requestAnimationFrame(look);
      };
      look();
    });
    await press('orders', 'Order 3');
    await played(page, 'inner');
    await page.waitForTimeout(700);
    const film = await page.evaluate(() => window.film.splice(0));
    check('no empty card between two screens', film.length > 20 && film.every(Boolean), film.filter((f) => !f).length);
    check('and only one screen stays', await page.locator('.jc-stage iframe').count() === 1);
    await page.context().close();
  },

  async touch() {
    if (built) return;
    console.log('With a finger');
    writeFileSync(file, JSON.stringify(START));
    const page = await open('/journeys/late-snack', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), at = (id) => () => page.url().endsWith(`/play/${id}`);
    const tap = async (id, name) => (await played(page, id)).getByRole('button', { name, exact: true }).tap();
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    await tap('orders', 'Order 3');
    await expect('a tap on a button leads on', at('inner'));
    await tap('inner', 'Order 12');
    await expect('and again', at('table'));
    await page.getByRole('button', { name: 'Back', exact: true }).tap();
    await expect('Back goes back', at('inner'));
    await played(page, 'inner');
    await page.getByRole('button', { name: 'Comment', exact: true }).tap();
    const b = await box(page, '.jc-device'), x = b.x + b.width / 2, finger = await page.context().newCDPSession(page);
    const touch = (type, y) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
    await touch('touchStart', 600);
    for (let y = 600; y >= 250; y -= 25) { await touch('touchMove', y); await page.waitForTimeout(16); }
    await touch('touchEnd');
    const down = () => page.locator('.jc-device iframe').evaluate((f) => [...f.contentDocument.querySelectorAll('*')].reduce((n, e) => n + e.scrollTop, 0));
    await expect('a finger that moves scrolls, and places nothing', async () => await down() > 200 && !await page.locator('.jc-pin').count());
    let still = -1;
    await soon(async () => { const n = await down(), same = n === still; still = n; if (!same) await page.waitForTimeout(150); return same; });
    await page.touchscreen.tap(x, 400);
    await expect('a tap places the comment, and the keyboard is in its box', async () => await page.locator('.jc-write textarea:focus').count() === 1 && at('inner')());
    await page.keyboard.type('Too small');
    await page.locator('.jc-write').getByRole('button', { name: 'Comment' }).tap();
    await expect('which is kept with how far the page was scrolled', async () => { const c = journey().comments.at(-1); return c?.text === 'Too small' && Math.abs(c.scroll - still) < 2; });
    await page.getByRole('button', { name: 'Close review' }).tap();
    await expect('the pin is where the finger was', async () => { const p = await box(page, '.jc-pin'); return Math.abs(p.y + p.height - 400) < 4 && Math.abs(p.x - x) < 4; });
    await shot(page, 'touch-comment');
    check('nothing scrolls sideways', await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));
    await page.context().close();
  },
};

try {
  for (const [name, run] of Object.entries(parts)) if (!only || only === name) await run();
} catch (e) {
  failed++;
  console.log('  STOPPED', e.message.split('\n').slice(0, 6).join('\n  '));
} finally {
  await browser.close();
  stop();
}
const seen = [...new Set(errors)];
check(`no errors in the page${seen.length ? `:\n       ${seen.slice(0, 5).map((e) => e.slice(0, 300)).join('\n       ')}` : ''}`, !seen.length);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
