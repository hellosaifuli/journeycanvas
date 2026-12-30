/**
 * Does what a person does, in a real browser, on the sample app's Storybook, and checks the journey file after each step.
 *
 *   npm run build && npm run test:e2e            the sample app, on its own port
 *   npm run test:e2e -- --app /path/to/copy      another copy of it, such as one with Storybook 10
 *   npm run test:e2e -- --static                 the built Storybook, which is view only
 *   npm run test:e2e -- --only keeping           one part of it
 *
 * Needs Playwright's Chromium: npx playwright install chromium
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? true; };
const app = resolve(arg('app') ?? fileURLToPath(new URL('../example', import.meta.url)));
const port = Number(arg('port') ?? 6106), base = `http://localhost:${port}`, built = process.argv.includes('--static');
const shots = arg('shots');
const file = (slug) => join(app, '.storybook/journeys', `${slug}.journey.json`);
const kept = readFileSync(file('order-a-snack'), 'utf8'), cart = join(app, 'src/screens/Cart.tsx'), code = readFileSync(cart, 'utf8'), home = join(app, 'src/screens/Home.stories.tsx'), homeCode = readFileSync(home, 'utf8'), states = join(app, 'src/screens/Cart.stories.tsx'), statesCode = readFileSync(states, 'utf8'), everywhere = join(app, 'src/base.css'), baseCode = readFileSync(everywhere, 'utf8');
const settings = join(app, '.storybook/journeys/settings.json'), agentNote = join(app, `node_modules/.cache/journey-canvas/agents/${process.pid}.json`);
const journey = (slug = 'order-a-snack') => JSON.parse(readFileSync(file(slug), 'utf8'));

let failed = 0, passed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name); };
/** Waits for something to become true, so the run goes as fast as the page does. */
const soon = async (test, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) try { if (await test()) return true; } catch { /* not yet */ }
  return false;
};
const expect = async (name, test, ms) => check(name, await soon(test, ms));

/* ---------- Storybook ---------- */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let stop, run;
if (built) {
  const root = join(app, 'storybook-static');
  if (!existsSync(root)) throw new Error(`Build it first: npm --prefix ${app} run build-storybook`);
  const server = createServer((req, res) => {
    const path = join(root, normalize(decodeURIComponent(new URL(req.url, base).pathname)).replace(/\/$/, '/index.html'));
    try { const body = readFileSync(path); res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  }).listen(port);
  stop = () => server.close();
} else {
  run = () => {
    const sb = spawn('npx', ['storybook', 'dev', '-p', String(port), '--ci', '--no-open', '--exact-port'], { cwd: app, detached: true, stdio: 'ignore' });
    stop = () => { try { process.kill(-sb.pid); } catch { /* already gone */ } };
  };
  run();
}
const up = () => soon(async () => (await fetch(`${base}/index.json`)).status < 600, 60_000);
if (!await up()) { stop(); throw new Error('Storybook did not start.'); }

/* ---------- The browser ---------- */

const browser = await chromium.launch(), errors = [];
const open = async (options) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], ...options })).newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  return page;
};
const page = await open();
const shot = async (name, p = page) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: join(resolve(shots), `${name}.png`) }); } };
const middle = async (selector) => { const b = await page.locator(selector).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const drag = async (from, to, before) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 12, from.y + 12, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 8 }); await before?.(); await page.mouse.up(); };
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const press = (name) => button(name).first().click();
/** The button that opens the Review panel also says where the journey stands. */
const reviewButton = () => button(/^(Review|Approved|Out of date)/), tab = (name) => page.getByRole('tab', { name });
/** Goes to one tab of the Review panel. The button closes the panel when it's open already, so then only the tab is pressed. */
const review = async (name) => { if (await reviewButton().getAttribute('aria-pressed') !== 'true') await reviewButton().click(); await tab(name).click(); };
/** One line of the menu beside the zoom. */
const zoomTo = async (name) => { await page.locator('.jc-zoom').click(); await page.locator('.jc-zoom-menu').getByRole('button', { name }).click(); if (await page.locator('.jc-zoom-menu').count()) await page.keyboard.press('Escape'); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Presses a key again and again until the journey file says so. */
const until = async (keys, test) => { for (let i = 0; i < 60 && !test(); i++) { await page.keyboard.press(keys); await page.waitForTimeout(80); } return soon(test, 1500); };
/** The screen being played, once a person could see it. */
const frame = async () => { await page.locator('.jc-device iframe[data-shown]').waitFor(); return page.frameLocator('.jc-device iframe'); };

const live = async () => {
  console.log('Finding it');
  await page.goto(`${base}/?path=/story/screens-cart--default`);
  await press('Journeys');
  await expect('the toolbar button opens the page', () => page.url().includes('/journeys/') && page.locator('[data-screen]').count().then((n) => n === 9));
  await expect('screens show as they really look', () => page.locator('.jc-live[data-state=shown]').count().then((n) => n >= 6), 20_000);
  await shot('1-canvas');

  console.log('Looking closer');
  const canvas = page.locator('.jc-canvas'), world = () => page.locator('.jc-world').evaluate((el) => el.style.transform);
  const snack = page.locator('[data-screen=snack] .jc-face'), wide = async () => Math.round((await snack.boundingBox()).width), zoom = (n) => page.locator('.jc-tools output', { hasText: n }).count();
  const whole = await world();
  await snack.dblclick();
  await expect('press a screen twice for its real size', async () => await wide() === 390 && await zoom('100%'));
  await shot('1-real-size');
  await snack.dblclick();
  await expect('and twice again to go back', async () => await world() === whole);
  await canvas.focus();
  await page.keyboard.press('Escape');
  await zoomTo(/^Real size/);
  await expect('the button starts with the first screen', async () => Math.round((await page.locator('[data-screen=home] .jc-face').boundingBox()).width) === 390);
  await zoomTo(/^Show every screen/);
  await expect('and shows them all again', async () => await world() === whole);
  await zoomTo(/^Zoom in/);
  await expect('plus goes to the next round number', () => zoom(/^25%$/));
  await page.waitForTimeout(350); // until it stands still
  await page.keyboard.down(' ');
  const hold = await middle('[data-screen=snack] .jc-face');
  await drag(hold, { x: hold.x - 80, y: hold.y + 50 });
  await page.keyboard.up(' ');
  await expect('hold space to move the canvas from anywhere', async () => Math.abs((await middle('[data-screen=snack] .jc-face')).x - hold.x + 80) < 1.5);
  check('that moves and picks no screen', JSON.stringify(journey()) === JSON.stringify(JSON.parse(kept)) && !await page.locator('.jc-card[data-on]').count());
  await page.keyboard.up(' ');
  await page.mouse.move(100, 700);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.down(' ');
  await page.waitForTimeout(100);
  check('space does nothing while the mouse is beside the addon', !await page.locator('.jc-hand').count());
  await page.keyboard.up(' ');
  await snack.evaluate((el) => { const r = el.getBoundingClientRect(); for (const [type, by] of [['pointerdown', 0], ['pointermove', 20], ['pointercancel', 20]]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: r.x + 30, clientY: r.y + 30 + by })); });
  await page.waitForTimeout(100);
  check('a finger that scrolls the page picks no screen', !await page.locator('.jc-card[data-on]').count());
  await button('Move').hover();
  await page.keyboard.press('0');
  await expect('0 shows every screen, also after a click on a button', async () => await world() === whole);
  await page.keyboard.press('1');
  await expect('1 goes to the real size', () => zoom('100%'));
  await page.locator('[data-screen=home]').focus();
  for (let i = 0; i < 12 && !await page.locator('[data-screen=search]:focus').count(); i++) await page.keyboard.press('Tab');
  await page.waitForTimeout(350);
  const seen = await page.locator('[data-screen=search]').boundingBox(), room = await canvas.boundingBox();
  check('Tab brings the next screen into sight', seen.x >= room.x && seen.x + seen.width <= room.x + room.width && seen.y >= room.y && seen.y < room.y + 200);
  check('without scrolling the canvas away from its mouse', await canvas.evaluate((el) => !el.scrollTop && !el.scrollLeft));
  await page.keyboard.press('0');
  await expect('and 0 goes back', async () => await world() === whole);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);

  console.log('Connecting');
  await drag(await middle('[data-port=declined]'), await middle('[data-screen=cart]'));
  await expect('drag a line between two screens', () => journey().links.some((l) => l.from === 'declined' && l.to === 'cart'));
  await page.locator('.jc-chip', { hasText: 'Use another card' }).click();
  await expect('name it after a button on the screen', () => journey().links.find((l) => l.from === 'declined')?.label === 'Use another card');
  const itsName = page.locator('.jc-label', { hasText: 'Use another card' }), lineTo = () => journey().links.find((l) => l.from === 'declined')?.to;
  await itsName.click();
  await page.locator('.jc-link-pop').waitFor();
  check('pressing a line chooses it, and types nothing yet', await page.locator('.jc-label:focus', { hasText: 'Use another card' }).count() === 1);
  await page.keyboard.press('Enter');
  await expect('Enter goes into its name', () => page.locator('.jc-link-pop input:focus').count());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('Enter closes the name of a line', !await page.locator('.jc-link-pop').count());
  const onLine = await page.evaluate(() => {
    for (const line of document.querySelectorAll('.jc-line-hit')) for (let at = 0, m = line.getScreenCTM(); at < line.getTotalLength(); at += 8) {
      const p = line.getPointAtLength(at), x = p.x * m.a + m.e, y = p.y * m.d + m.f;
      if (document.elementFromPoint(x, y) === line) return { x, y };
    }
  });
  await page.mouse.click(onLine.x, onLine.y);
  await page.waitForTimeout(250);
  check('pressing the line itself opens it too', await page.locator('.jc-link-pop').count() === 1);
  await page.keyboard.press('Escape');
  const count1 = journey().links.length;
  await itsName.click();
  await page.keyboard.press('Delete');
  await expect('Delete removes the chosen line', async () => journey().links.length === count1 - 1 && await page.locator('.jc-canvas:focus').count() === 1);
  await page.keyboard.press('Control+z');
  await expect('and undo brings it back', () => journey().links.length === count1);
  await itsName.click();
  await drag(await middle('.jc-end'), await middle('[data-screen=sold-out]'));
  await expect('drag the end of a line to another screen, and it keeps its name', () => lineTo() === 'sold-out' && journey().links.length === count1 && journey().links.find((l) => l.from === 'declined').label === 'Use another card');
  await page.keyboard.press('Control+z');
  await expect('one undo leads it back', () => lineTo() === 'cart');
  await page.keyboard.press('Escape');
  const tool = (name) => page.locator('.jc-tool[aria-pressed=true]').getAttribute('aria-label').then((is) => is === name), [one, next] = [await middle('[data-screen=sold-out]'), await middle('[data-screen=placed]')];
  await page.keyboard.press('x');
  await page.mouse.click(one.x, one.y);
  await page.mouse.move(next.x, next.y - 200, { steps: 4 });
  await expect('the Connect tool: after a press on a screen the line follows the mouse', () => page.locator('.jc-line-new').count());
  await page.keyboard.press('Escape');
  check('Escape lets go of the line and keeps the tool', !await page.locator('.jc-line-new').count() && await tool('Connect'));
  await page.mouse.click(one.x, one.y);
  await page.mouse.click(next.x, next.y);
  await expect('a press on the next screen connects them', async () => journey().links.some((l) => l.from === 'sold-out' && l.to === 'placed') && await tool('Move'));
  await page.keyboard.press('Escape');
  await drag(await middle('[data-port=placed]'), { x: 720, y: 760 });
  await page.locator('.jc-missing input:focus').waitFor();
  await page.keyboard.type('Rate your order');
  await page.keyboard.press('Enter');
  await expect('drop a line on empty space to plan a screen', () => journey().screens.some((s) => s.missing === 'Rate your order') && journey().links.some((l) => l.from === 'placed'));
  check('it lies beside every other screen', await page.evaluate(() => { const all = [...document.querySelectorAll('.jc-face')].map((e) => e.getBoundingClientRect()); return all.every((a, i) => all.every((b, k) => i === k || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)); }));

  console.log('Moving and undoing');
  const was = journey().screens.find((s) => s.id === 'sold-out').x, name = await middle('[data-screen=sold-out] .jc-name');
  await drag(await middle('[data-screen=sold-out]'), { x: name.x + 90, y: name.y + 44 });
  await expect('move a screen by its middle', () => journey().screens.find((s) => s.id === 'sold-out').x !== was);
  await page.keyboard.press('Control+z');
  await expect('undo the move', () => journey().screens.find((s) => s.id === 'sold-out').x === was);
  check('undo everything', await until('Control+z', () => same(journey(), JSON.parse(kept))));
  check('redo everything', await until('Control+Shift+z', () => journey().links.some((l) => l.from === 'declined' && l.label) && journey().screens.some((s) => s.missing === 'Rate your order')));

  console.log('Like a design tool');
  const picked = () => page.locator('.jc-card[data-on]').count(), empty = { x: 330, y: 780 }, whole3 = journey();
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(400);
  const [cartBox, deliveryBox] = [await page.locator('[data-screen=cart]').boundingBox(), await page.locator('[data-screen=delivery]').boundingBox()];
  await drag({ x: cartBox.x - 14, y: cartBox.y - 50 }, { x: deliveryBox.x + 12, y: deliveryBox.y + 40 }, async () => check('a box shows while you draw it', await page.locator('.jc-marquee').count() === 1));
  await expect('drag a box to choose the screens it touches', async () => await picked() === 2 && await page.getByRole('complementary', { name: 'Chosen screens' }).count() === 1);
  await page.keyboard.press('Shift+Digit2');
  await expect('Shift 2 zooms to them', async () => (await page.locator('[data-screen=cart] .jc-face').boundingBox()).width > cartBox.width * 1.5);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(400);
  await page.keyboard.down('Shift');
  await page.locator('[data-screen=payment] .jc-face').click();
  await page.keyboard.up('Shift');
  await expect('Shift and a press adds one', async () => await picked() === 3);
  await button('Line up at the top').click();
  await expect('line them up', () => new Set(journey().screens.filter((s) => ['cart', 'delivery', 'payment'].includes(s.id)).map((s) => s.y)).size === 1);
  await page.mouse.click(empty.x, empty.y);
  await expect('a press on the background lets go of them', async () => await picked() === 0 && await page.getByRole('complementary', { name: 'Journey' }).count() === 1);
  await page.keyboard.press('Control+a');
  await expect('Ctrl A chooses every screen', async () => await picked() === journey().screens.length);
  await page.keyboard.press('Escape');
  await expect('Escape lets go', async () => !await picked());
  const count0 = journey().screens.length, ghost = await middle('[data-screen=sold-out]');
  await page.keyboard.down('Alt');
  await drag({ x: ghost.x, y: ghost.y + 30 }, { x: ghost.x - 100, y: ghost.y + 30 }, async () => check('a copy goes along while the screen stays', await page.locator('.jc-twin').count() === 1));
  await page.keyboard.up('Alt');
  await expect('Alt and a drag copies a screen', () => journey().screens.length === count0 + 1 && journey().screens.at(-1).missing === journey().screens.find((s) => s.id === 'sold-out').missing);
  await page.keyboard.press('Control+d');
  await expect('Ctrl D duplicates it', () => journey().screens.length === count0 + 2);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect('Ctrl C and Ctrl V too', () => journey().screens.length === count0 + 3);
  const last = journey().screens.at(-1).x;
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect('an arrow moves it by 1, with Shift by 10', () => journey().screens.at(-1).x === last + 11);
  check('and all of that can be undone', await until('Control+z', () => same(journey(), whole3)));
  await page.locator('.jc-canvas').hover({ position: { x: 20, y: 600 } });
  await page.mouse.wheel(0, 9000);
  await page.locator('.jc-tip').getByRole('button', { name: 'Show them' }).click();
  await expect('far away from every screen, one press brings them back', async () => await page.locator('.jc-lines').count() && !await page.locator('.jc-tip').count());
  await page.waitForTimeout(400);
  await page.keyboard.press('v');
  await page.keyboard.press('h');
  await expect('H takes the hand', () => page.locator('.jc-tool[aria-pressed=true][aria-label=Hand]').count());
  const from = await middle('[data-screen=cart]');
  await drag(from, { x: from.x - 40, y: from.y - 30 });
  check('which moves the canvas, also from a screen', Math.abs((await middle('[data-screen=cart]')).x - from.x + 40) < 1.5 && same(journey(), whole3));
  await page.keyboard.press('x');
  await expect('X takes the tool that connects', () => page.locator('.jc-tool[aria-pressed=true][aria-label=Connect]').count());
  const a = await middle('[data-screen=declined]'), b = await middle('[data-screen=sold-out]');
  await drag({ x: a.x, y: a.y + 30 }, b);
  await expect('drag from anywhere on a screen to another', () => journey().links.some((l) => l.from === 'declined' && l.to === 'sold-out'));
  await page.locator('.jc-link-pop').getByRole('button', { name: 'Remove connection' }).click();
  await expect('and remove that line again', () => same(journey(), whole3));
  check('after that you hold the arrow again', await page.locator('.jc-tool[aria-pressed=true][aria-label=Move]').count() === 1);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(400);
  await page.locator('[data-screen=cart] .jc-face').click({ button: 'right' });
  const pressMenu = page.locator('.jc-press');
  await expect('the right button opens a menu for a screen', async () => await pressMenu.getByRole('button', { name: 'Open story' }).count() === 1 && await picked() === 1);
  await shot('1-menu');
  await pressMenu.getByRole('button', { name: /^Duplicate/ }).click();
  await expect('duplicate from it', () => journey().screens.length === count0 + 1);
  await page.keyboard.press('Control+z');
  await expect('undo that', () => same(journey(), whole3));
  await page.mouse.click(empty.x, empty.y, { button: 'right' });
  await pressMenu.getByRole('button', { name: 'Plan a screen here' }).click();
  await page.locator('.jc-missing input:focus').waitFor();
  await page.keyboard.press('Enter');
  await expect('and one for the background', () => journey().screens.length === count0 + 1);
  await page.keyboard.press('Control+z');
  await expect('undo that too', () => same(journey(), whole3));
  await page.locator('[data-screen=cart] .jc-name').dblclick();
  await page.locator('.jc-name input:focus').waitFor();
  await page.keyboard.type('Your basket');
  await page.keyboard.press('Enter');
  await expect('press a name twice to change it', () => journey().screens.find((s) => s.id === 'cart').name === 'Your basket');
  const inspector = page.locator('.jc-inspect'), nameBox = (name) => inspector.getByRole('textbox', { name });
  await expect('the panel shows that screen by its new name', async () => await nameBox('Screen name').inputValue() === 'Your basket');
  await nameBox('Screen name').fill('');
  await page.keyboard.press('Enter');
  await expect('without a name it has the one of its story', () => journey().screens.find((s) => s.id === 'cart').name === undefined);
  await inspector.locator('.jc-row', { hasText: 'Delivery' }).click();
  await expect('a line in the panel opens on the canvas', () => page.locator('.jc-link-pop').count());
  await page.keyboard.press('Escape');
  await page.mouse.click(empty.x, empty.y);
  await inspector.locator('.jc-row', { hasText: 'Search' }).click();
  await expect('and a screen in the list is chosen there', () => page.locator('[data-screen=search][data-on]').count());
  await page.keyboard.press('Control+\\');
  await expect('Ctrl \\ hides the panel', async () => !await inspector.count());
  await page.keyboard.press('Control+\\');
  await expect('and brings it back', () => inspector.count());
  await page.locator('.jc-canvas').focus();
  await page.keyboard.press('?');
  await expect('? shows the keys', () => page.getByRole('dialog', { name: 'Keyboard shortcuts' }).count());
  await shot('1-keys');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await until('Control+z', () => same(journey(), whole3));

  console.log('Adding screens');
  const row = (id) => `[data-item-id="${id}"]`;
  await drag(await middle(row('screens-orders')), { x: 640, y: 700 });
  await expect('drag a component from Storybook’s sidebar', () => journey().screens.some((s) => s.story === 'screens-orders--default') && page.url().includes('/journeys/'));
  const held = await middle(row('screens-orders')), amount = journey().screens.length;
  await page.mouse.move(held.x, held.y);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.move(held.x + 40, held.y + 10, { steps: 4 });
  await page.mouse.move(760, 720, { steps: 8 });
  await page.mouse.up();
  await expect('drag it after holding it for a while', () => journey().screens.length === amount + 1);
  const above = await page.locator('[data-screen=sold-out] .jc-face').boundingBox();
  await drag(await middle(row('screens-orders')), { x: above.x + above.width / 2, y: above.y + above.height + above.width * 0.2 });
  await expect('dropped close below another screen it leaves room for its name', () => { const last = journey().screens.at(-1), up = journey().screens.find((s) => s.id === 'sold-out'); return journey().screens.length === amount + 2 && Math.abs(last.x - up.x) < 40 && last.y - up.y - 433 >= 30 && last.y - up.y - 433 < 110; });
  await page.locator(row('screens-cart--empty')).waitFor();
  await drag(await middle(row('screens-cart--empty')), { x: 460, y: 760 });
  await expect('drag one of its stories', () => journey().screens.some((s) => s.story === 'screens-cart--empty') && page.url().includes('/journeys/'));
  if (!await page.locator(row('screens-orders--empty')).count()) {
    await page.locator(row('screens-orders')).click();
    await expect('a plain press on a component still opens it', () => page.locator(row('screens-orders--empty')).count());
    if (!page.url().includes('/journeys/')) await page.goBack();
  }
  await page.locator(row('screens-cart--empty')).click();
  await expect('a plain press there still opens the story', () => page.url().includes('/story/screens-cart--empty'));
  await page.keyboard.press('j');
  await expect('the J key comes back', () => page.url().includes('/journeys/'));
  await press('Stories');
  await expect('the back arrow goes back to the story', () => page.url().includes('/story/screens-cart--empty'));
  await page.keyboard.press('j');
  await page.locator('.jc-tools').waitFor();
  await page.locator('.jc-tools').getByRole('button', { name: 'Add screens' }).click();
  await page.locator('.jc-tree').waitFor();
  await shot('2-add-screens');
  const search = page.getByRole('searchbox', { name: 'Find a story' }), leaf = (text) => page.locator('.jc-leaf', { hasText: text });
  const all = await page.locator('.jc-leaf').count();
  await search.fill('sign in');
  await expect('search the list', () => page.locator('.jc-leaf').count().then((n) => n === 4));
  await leaf('Default').click();
  await expect('press a story to add it', () => journey().screens.some((s) => s.story?.startsWith('screens-sign-in')));
  await search.fill('');
  await leaf('Orders').first().focus();
  await page.keyboard.press('ArrowLeft');
  await expect('close a component with the left key', () => page.locator('.jc-leaf').count().then((n) => n === all - 2));
  await page.keyboard.press('ArrowRight');
  await expect('open it with the right key', () => page.locator('.jc-leaf').count().then((n) => n === all));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowLeft');
  await expect('the left key goes back up to the component', () => page.evaluate(() => document.activeElement?.textContent === 'Orders'));

  console.log('Reviewing');
  await reviewButton().click();
  const on = (name) => page.getByRole('tab', { name, selected: true }), counted = (selector) => page.locator(selector).allTextContents().then((all) => all.reduce((sum, n) => sum + Number(n), 0));
  await expect('Review opens the panel, at what is missing first', async () => await page.getByRole('complementary', { name: 'Review' }).count() === 1 && await on(/^Missing/).count() === 1 && await page.locator('.jc-item').count() > 0);
  check('its number is what is missing and the open comments together', await counted('.jc-review .jc-count') > 0 && await counted('.jc-review .jc-count') === await counted('.jc-tab span'));
  await on(/^Missing/).focus();
  await page.keyboard.press('ArrowRight');
  await expect('the right key goes to the comments', async () => await on(/^Comments/).count() === 1 && await page.locator('.jc-tab:focus', { hasText: 'Comments' }).count() === 1 && await page.locator('.jc-panel .jc-thread').count() > 0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect('the left key goes round to the approval', async () => await on('Approval').count() === 1 && await page.locator('.jc-tab:focus', { hasText: 'Approval' }).count() === 1 && await button('Approve this journey').count() === 1);
  await reviewButton().click();
  await expect('Review closes the panel again', () => page.locator('.jc-panel:not(.jc-inspect)').count().then((n) => !n));

  console.log('Finding what is missing');
  await review(/^Missing/);
  await shot('3-missing');
  const count = journey().screens.length;
  await page.locator('.jc-others .jc-item').getByRole('button', { name: /^Add / }).first().click();
  await expect('add a state that has a story', () => journey().screens.length === count + 1 && journey().links.some((l) => l.to === journey().screens.at(-1).id));

  await page.locator('.jc-others .jc-item').first().hover();
  await page.getByRole('button', { name: /isn’t needed$/ }).first().click();
  await expect('mark a state as not needed', () => journey().screens.some((s) => s.skip?.length));
  await press('States without a story');
  await page.locator('.jc-idea[data-off]').getByRole('button', { name: 'Undo' }).click();
  await expect('and change your mind', () => !journey().screens.some((s) => s.skip?.length));

  console.log('With the sidebar hidden');
  const sidebar = async () => { await page.keyboard.press('Alt+s'); await page.waitForTimeout(400); };
  await sidebar();
  await expect('the page fills the window', async () => (await page.locator('.jc').boundingBox()).width > 1400);
  await sidebar();
  await expect('and makes room when it is back', async () => (await page.locator('.jc').boundingBox()).width < 1300);

  console.log('In a small window');
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.waitForTimeout(500);
  const [tools, space] = [await page.locator('.jc-tools').boundingBox(), await page.locator('.jc-canvas').boundingBox()];
  check('the tools fit beside a side panel', tools.x >= space.x && tools.x + tools.width <= space.x + space.width);
  await page.setViewportSize({ width: 640, height: 760 });
  await page.waitForTimeout(500);
  await page.locator('.jc-item').getByRole('button', { name: /^Show / }).first().click();
  await expect('a panel over the canvas makes room for the screen it shows', async () => !await page.locator('.jc-panel').count() && await page.locator('.jc-card[data-on]').count() === 1);
  await page.setViewportSize({ width: 640, height: 300 });
  await page.locator('.jc-card[data-on] .jc-face').click({ button: 'right', position: { x: 8, y: 8 } });
  await expect('a menu stays inside a low window', async () => { const [menu, all] = [await page.locator('.jc-press').boundingBox(), await page.locator('.jc-body').boundingBox()]; return menu.y >= all.y && menu.y + menu.height <= all.y + all.height; });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);

  console.log('Commenting');
  await page.locator('.jc-canvas').focus();
  await page.keyboard.press('0');
  await page.waitForTimeout(400);
  await page.keyboard.press('c');
  const spot = await middle('[data-screen=delivery]');
  await page.mouse.click(spot.x, spot.y + 20);
  await page.locator('.jc-note textarea:focus').waitFor();
  const [note, dot] = [await page.locator('.jc-note').boundingBox(), await page.locator('.jc-pin-new').boundingBox()];
  check('the box is beside the new pin, and no panel opens', note.x - dot.x - dot.width < 20 && note.x > dot.x && Math.abs(note.y - dot.y) < 20 && !await page.locator('.jc-panel:not(.jc-inspect)').count());
  await page.keyboard.type('Show the delivery fee here');
  await page.keyboard.press('Enter');
  const mine = () => journey().comments.find((c) => c.text === 'Show the delivery fee here');
  await expect('comment on a spot', () => mine()?.screen === 'delivery');
  await page.locator('[data-screen=delivery] .jc-pin').last().click();
  const thread = page.locator('.jc-thread', { hasText: 'Show the delivery fee here' });
  await thread.getByRole('textbox', { name: 'Reply' }).fill('It is on the cart already');
  await page.keyboard.press('Enter');
  await expect('reply', () => mine().replies?.length === 1);
  await shot('4-comments');
  const box = thread.getByRole('textbox', { name: 'Reply' });
  await box.fill('Half a tho');
  await box.press('Escape');
  await page.waitForTimeout(100);
  check('Escape keeps a half written reply', await box.inputValue() === 'Half a tho' && await page.locator('.jc-panel:focus').count() === 1);
  await box.fill('');
  await thread.getByRole('button', { name: 'Delete' }).click();
  await expect('delete a comment', () => !mine());
  await expect('the keys stay in the panel', () => page.locator('.jc-panel:focus').count());
  await press('Bring it back');
  await expect('bring it back with its replies', () => mine()?.replies?.length === 1);
  await expect('the keys stay on the page after that too', () => page.evaluate(() => document.activeElement !== document.body));
  await thread.getByRole('button', { name: /^Comment \d/ }).click();
  await box.pressSequentially('sto');
  const without = journey();
  without.comments = without.comments.filter((c) => c.text !== 'Show the delivery fee here');
  const whole2 = readFileSync(file('order-a-snack'), 'utf8');
  writeFileSync(file('order-a-snack'), JSON.stringify(without));
  await box.waitFor({ state: 'detached' });
  const stood = await world();
  await page.keyboard.type('p, c 1+', { delay: 40 });
  await page.waitForTimeout(200);
  check('what you go on typing when a comment goes away isn’t a shortcut', await world() === stood && !page.url().includes('/play') && !await page.locator('.jc-tip').count());
  writeFileSync(file('order-a-snack'), whole2);
  await expect('the comment is there again', () => page.locator('.jc-thread', { hasText: 'Show the delivery fee here' }).count());
  await thread.getByRole('button', { name: /^Comment \d/ }).click();
  await thread.getByRole('button', { name: 'Resolve' }).click();
  await expect('resolve', () => !!mine().done);
  check('only the comment being read can be replied to', await page.locator('.jc-thread .jc-write').count() <= 1);

  console.log('Two people at once');
  const other = await open({ colorScheme: 'dark' });
  // A browser can report "out of sight" and "in sight" together, and the screen has to load all the same.
  await other.addInitScript(() => { const Real = IntersectionObserver; window.IntersectionObserver = class extends Real { constructor(act, how) { super((news, self) => act(how?.rootMargin === '300px' ? [{ isIntersecting: false, target: news[0].target }, ...news] : news, self), how); } }; });
  await other.goto(`${base}/?path=/journeys/order-a-snack`);
  await other.locator('[data-screen]').first().waitFor();
  await expect('every screen shows in a second window', () => other.locator('.jc-live:not([data-state=shown])').count().then((n) => !n), 20_000);
  const file2 = journey();
  file2.screens.find((s) => s.id === 'home').y = -40;
  writeFileSync(file('order-a-snack'), JSON.stringify(file2));
  const top = (p) => p.locator('[data-screen=home]').evaluate((el) => el.style.transform + el.style.translate + el.style.top);
  await expect('a change to the file shows in every window', async () => (await top(page)).includes('-40') && (await top(other)).includes('-40'));
  const theirs = await other.locator('[data-screen=cart]').boundingBox();
  await other.mouse.move(theirs.x + 30, theirs.y + 40);
  await other.mouse.move(theirs.x + 40, theirs.y + 60, { steps: 4 });
  await expect('you see where the other person points', () => page.locator('.jc-pointer:not([data-agent])').count().then((n) => n === 1));
  mkdirSync(join(agentNote, '..'), { recursive: true });
  writeFileSync(agentNote, JSON.stringify({ name: 'Claude Code', slug: 'order-a-snack', screen: 'payment', at: Date.now() }));
  await expect('and where an agent works', () => page.locator('.jc-pointer[data-agent]', { hasText: 'Claude Code' }).count());
  await shot('5-others');
  await other.mouse.move(60, 500);
  await expect('the pointer goes when the mouse leaves', () => page.locator('.jc-pointer:not([data-agent])').count().then((n) => !n));
  await other.context().close();

  console.log('Sharing');
  await press('Share');
  const address = page.getByRole('textbox', { name: 'Where your Storybook is online' });
  await address.fill('not an address');
  await page.keyboard.press('Enter');
  await expect('a wrong address says so', () => page.locator('.jc-share [role=alert]').count());
  await address.fill('ui.example.com/?path=/story/screens-cart--default');
  await press('Copy link');
  await expect('copy a link to the Storybook that is online', async () => await page.evaluate(() => navigator.clipboard.readText()) === 'https://ui.example.com/?path=/journeys/order-a-snack');
  await expect('the team gets the address too', () => JSON.parse(readFileSync(settings, 'utf8')).online === 'https://ui.example.com/');
  await shot('5-share');
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await press('Copy link');
  await expect('copy it again without changing the address', async () => (await page.evaluate(() => navigator.clipboard.readText())).startsWith('https://ui.example.com/'));
  await expect('the client link only says it is coming', async () => /Coming soon/.test(await page.locator('.jc-share .jc-soon').innerText()) && !await page.locator('.jc-soon button, .jc-soon a, .jc-soon input').count());
  await page.waitForTimeout(5200); // A late complaint about the server would show up as an error in the page.
  await page.keyboard.press('Escape');

  console.log('Approving');
  await review('Approval');
  await press('Approve this journey');
  await expect('approve', () => journey().approvals.length === 1);
  await expect('it shows as current', () => page.locator('.jc-ok', { hasText: 'Approved by' }).count());
  await shot('5-approved');
  writeFileSync(cart, `${code}\n// changed by the browser test\n`);
  await expect('changing the code makes it out of date', () => page.getByRole('button', { name: 'Out of date' }).count(), 15_000);
  await expect('and it names the screen that changed', () => page.locator('.jc-changes .jc-chip', { hasText: 'Cart' }).count());
  await shot('6-out-of-date');
  writeFileSync(cart, code);
  await expect('putting the code back makes it current again', () => page.getByRole('button', { name: 'Approved' }).count(), 15_000);
  await press('Take back');
  await expect('take the approval back', () => journey().approvals.length === 0);

  console.log('Playing');
  await press('Play');
  await (await frame()).getByRole('button', { name: 'Glazed donut' }).first().click();
  await expect('pressing a real button moves on', () => page.url().includes('/play/snack'));
  await page.locator('.jc-device iframe[title="Snack"]').waitFor();
  await (await frame()).getByRole('button', { name: 'Add to cart' }).click();
  await expect('and again', () => page.url().includes('/play/cart'));
  check('the back arrow and Play are away while playing', !await button('Stories').count() && !await button('Play').count());
  await shot('7-play');
  await page.goBack();
  await expect('the browser’s back button goes back', () => page.url().includes('/play/snack'));
  await page.keyboard.press('Escape');
  await expect('escape stops playing', () => !page.url().includes('/play'));
  await expect('and leads back to the Play button', () => page.locator('.jc-btn-play:focus').count());

  console.log('With only the keyboard');
  await page.goto(`${base}/?path=/story/screens-cart--default`);
  await page.locator('#storybook-preview-iframe').waitFor();
  await button('Journeys').waitFor();
  await page.mouse.move(100, 700); // over the sidebar, not over the addon
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('j');
  await page.locator('[data-screen=cart]').waitFor();
  await page.keyboard.press('c');
  await expect('C works as soon as the page opens', () => page.locator('.jc-tip').count());
  await page.keyboard.press('Escape');
  await page.locator('[data-screen=cart]').focus();
  await page.keyboard.press('Shift+F10');
  await expect('Shift F10 opens the menu of a screen', () => page.locator('.jc-press button:focus', { hasText: 'Open story' }).count());
  await page.keyboard.press('ArrowDown');
  await expect('the arrow keys go through it', () => page.locator('.jc-press button:focus', { hasText: 'Play from here' }).count());
  await page.keyboard.press('Escape');
  await expect('and Escape leads back to the screen', () => page.locator('[data-screen=cart]:focus').count());
  for (let i = 0; i < 90 && await page.evaluate(() => !!document.activeElement.closest('.jc-canvas')); i++) await page.keyboard.press('Tab');
  check('Tab leaves the canvas after the last screen', await page.evaluate(() => !document.activeElement.closest('.jc-canvas')));
  await page.locator('[data-screen=cart]').focus();
  const total = journey().screens.length, lines = journey().links.length;
  await page.locator('.jc-label').first().focus();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(250);
  check('Delete on the name of a line leaves the chosen screen alone', journey().screens.length === total && journey().links.length === lines);
  await page.locator('[data-port=cart]').press('Enter');
  await page.locator('.jc-pop [data-row]:focus').waitFor();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(250);
  check('Delete in the list of screens removes no screen', journey().screens.length === total);
  await page.keyboard.press('Escape');
  await page.locator('[data-screen=cart]').focus();
  await page.keyboard.press('Delete');
  await expect('but on a screen it does', () => journey().screens.length === total - 1);
  await page.keyboard.press('Control+z');
  await expect('and that can be undone', () => journey().screens.length === total);

  console.log('The “…” menu');
  await press('More for this journey');
  await shot('8-more');
  await expect('version history only says it is coming', async () => /Version history\s*Coming soon/.test(await page.locator('.jc-more .jc-soon').innerText()) && !await page.locator('.jc-soon button, .jc-soon a').count());
  await press('AI agents');
  await expect('open the AI agents from it', async () => await page.getByRole('complementary', { name: 'AI agents' }).count() === 1 && await page.getByRole('combobox', { name: 'Your agent' }).count() === 1 && !await page.locator('.jc-menu').count());
  await press('Close ai agents');
  const spots = () => JSON.stringify(journey().screens.map((s) => [s.x, s.y])), before = spots();
  await press('More for this journey');
  await press('Tidy up the canvas');
  await expect('tidy up the canvas from it', () => spots() !== before);
  await press('More for this journey');
  await page.locator('.jc-menu').getByRole('button', { name: /^Undo/ }).click();
  await expect('and undo that', () => spots() === before);
  await page.keyboard.press('Escape');

  console.log('Making and deleting a journey');
  await page.locator('.jc-switch').click();
  await press('New journey');
  await page.locator('.jc-new').getByRole('textbox', { name: 'Journey name' }).fill('Return an order');
  await page.locator('.jc-sizes span', { hasText: 'Phone' }).click();
  await page.locator('.jc-sizes legend').click();
  await page.waitForTimeout(150);
  check('pick the size with the mouse', await page.locator('.jc-sizes :checked[value=phone]').count() === 1);
  await page.locator('.jc-new').getByRole('textbox', { name: 'Journey name' }).press('Enter');
  await expect('make a journey', () => journey('return-an-order').name === 'Return an order' && page.url().includes('/return-an-order'));
  await shot('8-new');
  await page.keyboard.press('Escape');
  await page.locator('.jc-canvas').focus();
  await page.keyboard.press('j');
  await expect('J closes the page', () => !page.url().includes('/journeys/'));
  await page.keyboard.press('j');
  await expect('and opens it at the same journey', () => page.url().includes('/return-an-order'));
  await press('More for this journey');
  await press('Rename');
  const box2 = page.getByRole('textbox', { name: 'Journey name' });
  await expect('rename from the menu', () => page.locator('.jc-namebox:focus').count());
  await box2.fill('Never mind');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('Escape leaves the name as it was', journey('return-an-order').name === 'Return an order');
  await press('More for this journey');
  await page.keyboard.press('Shift+Tab');
  await expect('a menu closes when Tab leaves it', async () => !await page.locator('.jc-menu').count() && await page.locator('[aria-label="More for this journey"]:focus').count() === 1);
  await page.keyboard.press('Escape');
  await box2.fill('Send it back');
  await page.mouse.click(700, 500);
  await expect('a new name is kept when you press beside it', () => journey('return-an-order').name === 'Send it back');
  await press('More for this journey');
  await press('Delete this journey');
  await expect('delete it', () => !existsSync(file('return-an-order')));
  await press('Bring it back');
  await expect('bring it back', () => existsSync(file('return-an-order')));
  await expect('the keys work after that', () => page.evaluate(() => !!document.activeElement.closest('.jc')));
  await page.goto(`${base}/?path=/journeys/constructor`);
  await expect('an address with an odd name opens no journey', () => page.locator('.jc-blank h1', { hasText: 'isn’t in this Storybook' }).count());
};

/** What has to stay: other people's work, your own when Storybook stops, and what a page says when it can't be sure. */
const keeping = async () => {
  const mine = 'keep-this', write = (change, slug = mine) => { const j = journey(slug); change(j); writeFileSync(file(slug), JSON.stringify(j)); }, at = (id) => journey(mine).screens.find((s) => s.id === id);
  const start = (more = {}) => writeFileSync(file(mine), JSON.stringify({
    version: 1, name: 'Keep this', size: 'phone', links: [{ id: 'l', from: 'cart', to: 'plan', label: 'Checkout' }], comments: [], approvals: [],
    screens: [{ id: 'cart', x: 0, y: 0, story: 'screens-cart--default' }, { id: 'plan', x: 350, y: 0, missing: 'Sold out' }], ...more,
  }));
  const go = async (path = mine) => { await page.goto(`${base}/?path=/journeys/${path}`); await page.locator('.jc-canvas, .jc-blank h1').first().waitFor(); };
  const toast = (text) => page.locator('.jc-toast', { hasText: text }).count();
  const menuUndo = async () => { await press('More for this journey'); await page.locator('.jc-menu').getByRole('button', { name: /^Undo/ }).click(); await page.keyboard.press('Escape'); };
  start();
  await go();

  console.log('A key at the moment that the last change is saved');
  // The page hears that a change is saved, and in the same instant somebody presses the next key.
  await page.evaluate(() => {
    const canvas = document.querySelector('.jc-canvas');
    window.keysLeft = 4; window.gone = 0;
    window.__STORYBOOK_ADDONS_CHANNEL__.on('journey-canvas/journey', () => { if (window.keysLeft-- > 0) canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
    new MutationObserver((all) => { for (const m of all) for (const n of m.removedNodes) if (n.dataset?.screen) window.gone++; }).observe(canvas, { childList: true, subtree: true });
  });
  await page.locator('.jc-tools').getByRole('button', { name: 'Add screens' }).click();
  await page.locator('.jc-tree').getByRole('button', { name: /^Snack/ }).first().click();
  await expect('each key counts for the new screen', () => page.evaluate(() => window.keysLeft < 0));
  await page.waitForTimeout(300);
  check('it never leaves the canvas, and stays chosen', await page.evaluate(() => window.gone) === 0 && await page.locator('.jc-card[data-on]').getAttribute('data-screen') === journey(mine).screens.at(-1).id);
  start();
  await go();

  console.log('Undo with somebody else around');
  await page.locator('[data-screen=plan]').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect('move a screen', () => at('plan').x === 360);
  write((j) => { j.screens[1].note = 'Offer something close to it'; j.screens[1].size = 'tablet'; });
  await expect('a teammate writes on the same screen', () => page.locator('[data-screen=plan] textarea').inputValue().then((v) => v.startsWith('Offer')));
  await page.locator('.jc-canvas').focus();
  await page.keyboard.press('Control+z');
  await expect('undo takes back only the move', () => at('plan').x === 350 && at('plan').note === 'Offer something close to it' && at('plan').size === 'tablet');
  await page.locator('.jc-tools').getByRole('button', { name: 'Add screens' }).click();
  await press('Plan a new screen');
  await expect('plan a new screen', () => journey(mine).screens.length === 3);
  const added = journey(mine).screens[2].id;
  write((j) => { j.comments = [{ id: 'theirs', screen: added, x: 0.5, y: 0.5, text: 'Keep this one', by: 'Teammate', at: new Date().toISOString() }]; });
  await expect('a teammate comments on it', () => page.locator(`[data-screen="${added}"] .jc-pin`).count());
  await menuUndo();
  await expect('undo says that it stays', () => toast('“New screen” stays'));
  await page.waitForTimeout(200);
  check('and it does, with the comment', journey(mine).screens.length === 3 && journey(mine).comments.length === 1);
  await shot('10-undo-stays');
  await page.locator('.jc-canvas').focus();
  await page.keyboard.press('0');
  await page.waitForTimeout(400);
  await page.locator('[data-screen=cart] .jc-name').click();
  await page.keyboard.press('Shift+ArrowDown');
  await expect('move another screen', () => at('cart').y === 10);
  await press('Close add screens');
  await page.locator('.jc-inspect').getByRole('button', { name: 'Open story' }).click();
  await expect('look at its story', () => page.url().includes('/story/screens-cart--default'));
  await press('Journeys');
  await menuUndo();
  await expect('undo still works after that', () => at('cart').y === 0);

  console.log('Storybook stops');
  const calm = errors.length, asks = [], ask = (d) => { asks.push(d.type()); void d.dismiss(); }, warning = page.locator('.jc-unsaved b');
  start();
  await go();
  page.on('dialog', ask);
  stop();
  await soon(async () => !await fetch(base).then(() => true, () => false));
  await page.waitForTimeout(500);
  check('nothing is said while there is nothing to save', !await warning.count());
  await page.locator('[data-screen=plan]').focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.locator('[data-screen=cart]').focus();
  await page.keyboard.press('Shift+ArrowUp');
  await expect('a change made now shows, with a short warning', async () => await warning.innerText() === 'Not saved yet' && await page.locator('.jc-unsaved small').innerText() === 'Storybook has stopped');
  check('and isn’t in the file', at('plan').y === 0);
  await shot('11-not-saved');
  await page.locator('.jc-inspect').getByRole('button', { name: 'Open story' }).click();
  await press('Journeys');
  await expect('it is still there after looking at a story', async () => await warning.count() === 1 && (await middle('[data-screen=plan] .jc-name')).y > (await middle('[data-screen=cart] .jc-name')).y + 5);
  await page.close({ runBeforeUnload: true });
  await expect('closing the tab asks first', () => asks.length === 1);
  write((j) => { j.screens = j.screens.filter((s) => s.id !== 'cart'); j.links = []; j.screens[0].note = 'Written meanwhile'; });
  run();
  await up();
  // Storybook 11 reloads the page by itself, Storybook 10 leaves that to the person.
  await expect('it is saved once Storybook runs again and the page was reloaded', async () => { const reload = button('Reload to save'); if (await reload.count()) await reload.click({ timeout: 500 }); return at('plan').y === 10; }, 30_000);
  check('the reload didn’t ask', asks.length === 1);
  check('next to what a teammate wrote meanwhile', at('plan').note === 'Written meanwhile');
  await expect('a change to a screen that is gone is dropped, and it says so', () => toast('couldn’t be saved'));
  check('without bringing the screen back', journey(mine).screens.length === 1);
  await expect('the warning goes', async () => !await warning.count());
  check('and nothing is left to send', await page.evaluate(() => Object.keys(sessionStorage).every((k) => !k.includes('unsaved'))));
  page.off('dialog', ask);
  errors.splice(calm); // A page without its server says so in the console.

  console.log('A story file with a mistake in it');
  start();
  await go();
  await review('Approval');
  await press('Approve this journey');
  await expect('approve', () => reviewButton().getAttribute('data-status').then((s) => s === 'ok'));
  writeFileSync(home, `${homeCode}\nexport const Half = {`);
  const cant = page.locator('.jc-unchecked');
  await expect('the approval says that it can’t be checked, and which file is wrong', async () => /Can’t be checked right now\s+src\/screens\/Home\.stories\.tsx has an error/.test(await cant.innerText()));
  check('and isn’t green any more', !await page.locator('.jc-approval .jc-ok').count() && await page.locator('.jc-approval').innerText().then((t) => t.includes('Approved by')));
  check('neither is the button, which shows its number', await reviewButton().getAttribute('data-status') === 'old' && await reviewButton().innerText().then((t) => /Review\s*\d/.test(t)));
  await shot('12-unchecked-approval');
  await tab(/^Missing/).click();
  check('Missing says it too', await cant.count() === 1);
  await go();
  await page.reload();
  await expect('after a reload the number is still there', () => reviewButton().innerText().then((t) => /Review\s*1/.test(t)), 20_000);
  await review(/^Missing/);
  await expect('and Missing never says that nothing is', async () => await cant.count() === 1 && await page.locator('.jc-item').count() === 1 && !await page.getByText('Nothing is missing').count());
  await shot('12-unchecked-missing');
  writeFileSync(home, homeCode);
  await expect('it is approved again once the file is right', () => reviewButton().getAttribute('data-status').then((s) => s === 'ok'), 20_000);
  await expect('and the message goes', async () => !await cant.count());
  errors.splice(calm);

  console.log('What ends an approval');
  const changes = page.locator('.jc-changes'), current = () => reviewButton().getAttribute('data-status').then((s) => s === 'ok');
  await review('Approval');
  writeFileSync(everywhere, `${baseCode}\nbody { letter-spacing: .2px }`);
  await expect('the styles for all screens', async () => await changes.innerText() === 'Styles for all screens');
  await shot('13-styles-changed');
  writeFileSync(everywhere, baseCode);
  await expect('until they are as before', current);
  const sizeTo = async (size) => { await press('Close review'); await page.getByLabel('Screen size').selectOption(size); await review('Approval'); };
  const spots = () => journey(mine).screens.map((s) => [s.x, s.y]).join(), stood = spots();
  await sizeTo('desktop');
  await expect('the size of the journey', async () => await changes.innerText() === 'Screen size');
  check('the bigger screens make room for each other', at('plan').x - at('cart').x > 460 + 40);
  await sizeTo('phone');
  await expect('until that is as before too', current);
  check('and then they stand where they stood', spots() === stood);
  write((j) => { j.screens[0].size = 'tablet'; });
  await expect('the size of one screen, by its name', async () => await changes.innerText() === 'Cart');
  write((j) => { const { by, at, screens, links } = j.approvals[0]; j.approvals = [{ by, at, screens, links }]; });
  await expect('but an older approval, which has no sizes in it, still holds', current);

  console.log('A journey that isn’t there');
  const title = page.locator('.jc-blank h1'), switcher = page.locator('.jc-switch b');
  await go('checkout-new');
  await expect('a link to it says so, and opens no other one', async () => await title.innerText() === 'This journey isn’t in this Storybook' && !await page.locator('[data-screen]').count());
  await shot('14-not-here');
  await page.locator('.jc-else .jc-row', { hasText: 'Keep this' }).click();
  await expect('the others are one press away', async () => page.url().endsWith(`/journeys/${mine}`) && await page.locator('[data-screen]').count() === 2);
  rmSync(file(mine));
  await expect('somebody deletes the journey that is open', async () => await title.innerText() === '“Keep this” isn’t here any more');
  start();
  await expect('and it opens again when it is back', () => page.locator('[data-screen]').count().then((n) => n === 2));
  await go('');
  await expect('an address without a name opens the first one', () => switcher.innerText().then((t) => t === 'Keep this'));
  const others = readdirSync(join(app, '.storybook/journeys')).filter((f) => f.endsWith('.journey.json') && !f.startsWith(mine));
  for (const f of others) renameSync(join(app, '.storybook/journeys', f), join(app, '.storybook/journeys', `${f}.away`));
  try {
    writeFileSync(file(mine), '<<<<<<< HEAD\n{}');
    await expect('also when its file is broken and it is the only one', async () => await title.innerText() === 'This journey can’t be opened' && await page.locator('.jc-blank').innerText().then((t) => t.includes('keep-this.journey.json') && t.includes('merge conflict')));
    await page.locator('.jc-switch').click();
    await expect('the list of journeys has it', () => page.locator('.jc-pop .jc-row', { hasText: 'can’t be opened' }).count());
    await page.keyboard.press('Escape');
    await shot('14-only-broken');
  } finally { for (const f of others) renameSync(join(app, '.storybook/journeys', `${f}.away`), join(app, '.storybook/journeys', f)); }

  console.log('A state for this size of screen');
  start();
  await go();
  writeFileSync(states, `${statesCode}\nexport const ErrorDesktop = meta.story();\nexport const ErrorMobile = meta.story();\n`);
  await review(/^Missing/);
  const row = page.locator('.jc-item').filter({ has: button('Add Cart, error') });
  await expect('a phone journey is offered the story for phones, and says which', () => row.getAttribute('title').then((t) => t === 'Adds the story “Error Mobile”, from Screens/Cart'), 15_000);
  await row.getByRole('button', { name: /^Add/ }).click();
  await expect('and gets it', () => journey(mine).screens.some((s) => s.story === 'screens-cart--error-mobile'));
  await expect('then it is there', async () => !await row.count());
  writeFileSync(states, statesCode);

  console.log('Half written text');
  const said = (id, text, more) => ({ id, screen: 'cart', x: 0.5, y: 0.5, text, by: 'Teammate', at: new Date().toISOString(), ...more }), notes = () => journey(mine).comments;
  const box = page.locator('.jc-write textarea'), fresh = page.locator('.jc-note textarea'), commentOn = async (id) => { await page.locator('.jc-canvas').focus(); await page.keyboard.press('c'); await page.locator(`[data-screen=${id}] .jc-face, [data-screen=${id}] .jc-missing`).first().click({ position: { x: 60, y: 150 }, force: true }); await fresh.waitFor(); };
  start({ comments: [said('one', 'First'), said('two', 'Second')] });
  await go();
  await commentOn('cart');
  await page.keyboard.type('Say what is');
  await review(/^Missing/);
  await commentOn('plan');
  check('another screen starts with an empty box', await fresh.inputValue() === '');
  await page.reload();
  await page.locator('[data-screen=cart]').waitFor();
  await commentOn('cart');
  check('a half written comment is there again, also after a reload', await fresh.inputValue() === 'Say what is');
  await page.keyboard.type(' in the cart');
  await page.keyboard.press('Enter');
  await expect('and goes on where it stopped', () => notes().some((c) => c.text === 'Say what is in the cart'));
  await commentOn('cart');
  check('once it is posted the box is empty', await fresh.inputValue() === '');
  await page.keyboard.press('Escape');
  await expect('Escape puts it away', async () => !await fresh.count() && !await page.locator('.jc-pin-new').count());
  await review(/^Comments/);
  const first = page.locator('.jc-thread', { hasText: 'First' }), second = page.locator('.jc-thread', { hasText: 'Second' });
  await first.locator('.jc-num').click();
  await box.fill('Half an ans');
  await second.locator('.jc-num').click();
  check('a reply belongs to its comment', await box.inputValue() === '');
  await first.locator('.jc-num').click();
  check('and waits there', await box.inputValue() === 'Half an ans');
  await box.focus();
  await page.keyboard.press('End');
  write((j) => { j.comments[0].done = { by: 'Teammate', at: new Date().toISOString() }; });
  await expect('somebody resolves the comment that you are answering, and it says who', () => first.getByText('Resolved by Teammate').count());
  await page.keyboard.type('wer');
  check('you go on typing', await first.locator('textarea').inputValue() === 'Half an answer');
  await shot('15-resolved-while-typing');
  await page.keyboard.press('Enter');
  await expect('the answer is posted, and the comment goes to the resolved ones', async () => notes()[0].replies?.[0].text === 'Half an answer' && !!notes()[0].done && !await first.count());
  const field = page.locator('[data-screen=plan] textarea'), noted = (text) => write((j) => { j.screens[1].note = text; });
  await field.focus();
  noted('Theirs');
  await page.waitForTimeout(400);
  check('a field you are in doesn’t change', await field.inputValue() === '');
  await field.press('Escape');
  await expect('until you leave it', () => field.inputValue().then((v) => v === 'Theirs'));
  await field.focus();
  await page.keyboard.press('End');
  await page.keyboard.type(' and mine');
  noted('Something else');
  await page.waitForTimeout(400);
  check('nor does what you typed', await field.inputValue() === 'Theirs and mine');
  await field.press('Escape');
  await expect('which is saved when you leave', () => at('plan').note === 'Theirs and mine');

  console.log('Reading and removing');
  start({ comments: [said('one', 'Two lines:\nsee https://example.com/a_(b)?c=1, or javascript:alert(1)', { replies: [{ text: 'First\n\nThird', by: 'Teammate', at: '2026-01-05T10:00:00.000Z' }] }), said('two', 'Second')] });
  await go();
  await review(/^Comments/);
  const words = page.locator('.jc-thread .jc-words'), link = words.locator('a');
  check('line breaks show', await words.first().innerText() === 'Two lines:\nsee https://example.com/a_(b)?c=1, or javascript:alert(1)' && await words.nth(1).evaluate((el) => el.getClientRects()[0].height > 50));
  check('a web address can be pressed, and nothing else', await link.count() === 1 && await link.getAttribute('href') === 'https://example.com/a_(b)?c=1' && await link.getAttribute('rel') === 'noopener noreferrer' && await link.getAttribute('target') === '_blank');
  await shot('16-comments');
  await review('Approval');
  await press('Approve this journey');
  await expect('the approval has its date in sight, and what is still missing', async () => await page.locator('.jc-approval .jc-when').innerText() === 'just now' && /1 thing is missing and 2 comments are open/.test(await page.locator('.jc-panel').innerText()));
  await shot('17-approved');
  await page.locator('[data-screen=cart] .jc-name').click();
  await page.keyboard.press('Delete');
  await expect('removing a screen says that its comments go too', () => toast('“Cart” was removed with its 2 comments.'));
  await expect('and they do', () => journey(mine).screens.length === 1 && !notes().length);
  await press('Bring it back');
  await expect('until you bring it back', () => journey(mine).screens.length === 2 && notes().length === 2 && journey(mine).links.length === 1);
};

const viewOnly = async () => {
  console.log('A built Storybook');
  await page.goto(`${base}/?path=/journeys/order-a-snack`);
  await expect('the journey shows', () => page.locator('[data-screen]').count().then((n) => n === 9));
  check('it says view only', await page.getByText('View only').count());
  check('nothing can be edited', !await page.locator('[data-port]').count() && !await button('Add screens').count() && !await page.locator('.jc-inspect input, .jc-inspect select').count());
  check('there is no “…” menu and no AI agents', !await button('More for this journey').count() && !await button('AI agents').count());
  check('but there is Review, Share and Play', await reviewButton().count() === 1 && await button('Share').count() === 1 && await button('Play').count() === 1);
  await shot('9-view-only');
  await page.locator('[data-screen=cart] .jc-face').dblclick();
  await expect('screens can be seen at their real size', async () => Math.round((await page.locator('[data-screen=cart] .jc-face').boundingBox()).width) === 390);
  await press('Share');
  check('there is nothing to fill in to share it', !await page.locator('.jc-share input').count());
  await press('Copy link');
  await expect('copy the link to this page', async () => await page.evaluate(() => navigator.clipboard.readText()) === `${base}/?path=/journeys/order-a-snack`);
  await page.keyboard.press('Escape');
  await review(/^Comments/);
  check('comments can be read', await page.locator('.jc-thread').count() === 2 && !await page.locator('.jc-write').count());
  await press('Play');
  await (await frame()).getByRole('button', { name: 'Glazed donut' }).first().click();
  await expect('it plays', () => page.url().includes('/play/snack'));
};

try {
  const only = arg('only');
  if (built) await viewOnly();
  else for (const [name, part] of Object.entries({ live, keeping })) if (!only || only === name) await part();
} catch (e) {
  failed++;
  console.log('  STOPPED', e.message.split('\n').slice(0, 6).join('\n  '));
  await page.screenshot({ path: join(resolve(shots ?? '/tmp'), 'stopped.png') });
} finally {
  if (!built) { writeFileSync(file('order-a-snack'), kept); writeFileSync(cart, code); writeFileSync(home, homeCode); writeFileSync(everywhere, baseCode); writeFileSync(states, statesCode); for (const f of [file('return-an-order'), file('keep-this'), settings, agentNote]) rmSync(f, { force: true }); }
  await browser.close();
  stop();
}
const seen = [...new Set(errors)];
check(`no errors in the page${seen.length ? `:\n       ${seen.slice(0, 5).map((e) => e.slice(0, 300)).join('\n       ')}` : ''}`, !seen.length);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
