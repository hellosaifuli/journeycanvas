/**
 * Checks frozen copies in a real browser: that they look like the live page, and that a hostile file can't do anything.
 *
 *   node tests/freeze-browser.mjs                 hard pages, the attack list, and the sample app's Storybook on port 6217
 *   node tests/freeze-browser.mjs --no-storybook  without the sample app
 *   node tests/freeze-browser.mjs --shots <dir>   keeps the pictures: live, frozen and what differs
 *
 * CHROMIUM=/path/to/chrome uses that browser instead of Playwright's own.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? true; };
const root = fileURLToPath(new URL('..', import.meta.url)), app = join(root, 'example'), shots = arg('shots');
if (shots) mkdirSync(shots, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, more = '') => { ok ? passed++ : failed++; console.log(ok ? '  ok  ' : '  FAIL', name, more); };
const soon = async (test, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) try { if (await test()) return true; } catch { /* not yet */ } return false; };

const code = (await build({
  stdin: { contents: "export * from './src/share/freeze'; export * from './src/share/clean'; export * from './src/share/pack'; export * from './src/share/css';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'JC', write: false, target: 'es2022',
})).outputFiles[0].text;

/* ---------- Two small servers: one is home, the other is somewhere else ---------- */

const PORT = 6218, AWAY = 6219, home = `http://localhost:${PORT}`, away = `http://localhost:${AWAY}`;
const photo = readFileSync(join(app, 'src/photos/donut.webp'));
const svg = (color, w = 40, h = 40) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><!-- /Users/somebody/secret.svg --><rect width="100%" height="100%" fill="${color}"/><circle cx="50%" cy="50%" r="25%" fill="white"/></svg>`;
const pages = await import('./freeze-pages.mjs');
const font = await fetch('https://fonts.gstatic.com/s/pacifico/v22/FwZY7-Qmy14u9lezJ-6H6MmBp0u-.woff2').then((r) => (r.ok ? r.arrayBuffer() : undefined)).then((b) => b && Buffer.from(b), () => undefined);
const hits = [];
const serve = (port, open) => createServer((req, res) => {
  const { pathname } = new URL(req.url, home), name = pathname.slice(1);
  if (!open || !pages.FILES[name]) hits.push(`${port}${req.url}`);
  const send = (type, body, headers = {}) => res.writeHead(200, { 'content-type': type, ...(open ? { 'access-control-allow-origin': '*' } : {}), ...headers }).end(body);
  if (pages.PAGES[name]) return send('text/html', pages.PAGES[name].html.replaceAll('AWAY', away));
  if (pages.FILES[name]) return send(...pages.FILES[name].map((v) => (typeof v === 'string' ? v.replaceAll('AWAY', away) : v)));
  if (name.endsWith('.svg')) return send('image/svg+xml', svg(name.replace(/^.*?([a-z]+)\d*\.svg$/, '$1'), ...(name.match(/\d+/) ? [Number(name.match(/\d+/)[0]), Number(name.match(/\d+/)[0])] : [])));
  if (name === 'photo.webp') return send('image/webp', photo);
  if (name === 'closed.webp') return res.writeHead(200, { 'content-type': 'image/webp' }).end(photo);
  if (name === 'font.woff2' && font) return send('application/octet-stream', font);
  // Like a dev server that answers everything with its page.
  return send('text/html', '<!doctype html><html><body>home</body></html>');
}).listen(port);
const servers = [serve(PORT, true), serve(AWAY, true)];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const sheet = await browser.newPage();
/** The share of pixels that a person could see a difference in. */
const compare = async (name, a, b) => {
  const { share, picture } = await sheet.evaluate(async ([a, b]) => {
    const read = async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); };
    const [x, y] = [await read(a), await read(b)];
    if (x.width !== y.width || x.height !== y.height) return { share: 1 };
    const canvas = document.createElement('canvas'); canvas.width = x.width; canvas.height = x.height;
    const out = new ImageData(x.width, x.height);
    let n = 0;
    for (let i = 0; i < x.data.length; i += 4) { const off = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k]))) > 8; if (off) n++; out.data.set(off ? [255, 0, 0, 255] : [x.data[i], x.data[i + 1], x.data[i + 2], 60], i); }
    canvas.getContext('2d').putImageData(out, 0, 0);
    return { share: n / (x.width * x.height), picture: canvas.toDataURL().split(',')[1] };
  }, [a.toString('base64'), b.toString('base64')]);
  if (shots) for (const [end, data] of [['live', a], ['frozen', b], ...(share ? [['differs', Buffer.from(picture ?? '', 'base64')]] : [])]) writeFileSync(join(resolve(shots), `${name}-${end}.png`), data);
  return share;
};
/** Shows a copy the way the shared page does. Returns the page and every request it made. */
const show = async (html, assets, { width, height, dark, sandbox = 'allow-same-origin' }) => {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' }), asked = [];
  page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) asked.push(r.url()); });
  await page.setContent('<!doctype html><style>*{margin:0}iframe{border:0;display:block;width:100vw;height:100vh}</style>');
  await page.addScriptTag({ content: code });
  await page.evaluate(async ([html, assets, sandbox]) => {
    const f = document.createElement('iframe');
    if (sandbox) f.sandbox = sandbox;
    window.cleaned = JC.clean(html, assets, (h) => assets[h]);
    f.srcdoc = window.cleaned;
    await new Promise((r) => { f.onload = r; document.body.append(f); });
    JC.restore(f.contentDocument);
    await f.contentDocument.fonts.ready;
    await Promise.all([...f.contentDocument.images].map((i) => i.decode().catch(() => {})));
  }, [html, assets, sandbox]);
  await page.waitForTimeout(150);
  return { page, asked };
};
const still = { animations: 'disabled', caret: 'hide' };

/* ---------- Hard pages ---------- */

console.log(`Hard pages${font ? '' : ' (no web font: it could not be fetched)'}`);
for (const [name, { limit = 0, test, dark, size: [width, height] = [600, 500] }] of Object.entries(pages.PAGES)) {
  const live = await browser.newPage({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  await live.goto(`${home}/${name}`);
  await live.waitForFunction(() => window.ready !== false);
  await live.evaluate(() => document.fonts.ready);
  await live.waitForTimeout(300);
  // A frame inside another page, as it is in Storybook.
  const maker = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: dark ? 'dark' : 'light' });
  await maker.goto(`${home}/blank`);
  await maker.addScriptTag({ content: code });
  const { html, assets } = await maker.evaluate(async ([name, width, height]) => {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:0;top:0;border:0;width:${width}px;height:${height}px`;
    f.src = `/${name}`;
    await new Promise((r) => { f.onload = r; document.body.append(f); });
    while (f.contentWindow.ready === false) await new Promise((r) => setTimeout(r, 20));
    await f.contentDocument.fonts.ready;
    await new Promise((r) => setTimeout(r, 300));
    return JC.freeze(f.contentDocument);
  }, [name, width, height]);
  const { page, asked } = await show(html, assets, { width, height, dark });
  const share = await compare(name, await live.screenshot(still), await page.screenshot(still));
  check(`${name} looks the same`, share <= limit, `${(share * 100).toFixed(3)}% differs, ${Math.round(html.length / 1024)} KB, ${Object.keys(assets).length} files`);
  check(`${name} asks for nothing`, !asked.length, asked.join(' '));
  check(`${name} holds no script, comment, folder or outside address`, !/<script|<!--|\son\w+=|\/Users\/|SECRET|https?:\/\/(?!www\.w3\.org)/i.test(html), html.match(/.{30}(<script|<!--|\/Users\/|SECRET|https?:\/\/(?!www\.w3\.org)).{40}/i)?.[0]);
  if (test) for (const [what, ok] of Object.entries(await page.evaluate(`(${test})(document.querySelector('iframe').contentDocument, ${JSON.stringify(html)})`))) check(`${name}: ${what}`, ok);
  check(`${name} stays the same when cleaned again`, await page.evaluate(([h, a]) => JC.clean(h, a, (x) => `jc-asset:${x}`) === h, [html, assets]));
  await Promise.all([live.close(), maker.close(), page.close()]);
}

/* ---------- Attacks ---------- */

console.log('Attacks');
hits.length = 0;
const evil = `${away}/evil`, attacks = pages.attacks(evil);
let bad = 0, asks = 0;
for (const [name, html] of attacks) {
  const assets = pages.BAD_ASSETS;
  for (const lock of ['both', 'first']) {
    const page = await browser.newPage(), asked = [];
    page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) asked.push(r.url()); });
    page.on('popup', () => asked.push('a new window'));
    page.on('framenavigated', (f) => { if (f !== page.mainFrame() && !/^about:/.test(f.url())) asked.push(`went to ${f.url()}`); });
    page.on('dialog', (d) => { asked.push('a dialog'); d.dismiss(); });
    await page.setContent('<!doctype html>');
    await page.addScriptTag({ content: code });
    // No sandbox, and once without our own policy, so that the list alone has to hold.
    const says = await page.evaluate(async ([html, assets, lock]) => {
      let out = JC.clean(html, assets, (h) => assets[h]);
      const twice = JC.clean(out, assets, (h) => assets[h]);
      if (lock === 'first') out = out.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
      const f = document.createElement('iframe');
      f.srcdoc = out;
      await new Promise((r) => { f.onload = r; document.body.append(f); setTimeout(r, 3000); });
      const d = f.contentDocument, all = (r) => [...r.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? all(e.shadowRoot) : [])]);
      const list = d ? all(d) : [];
      for (const e of list) { e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); e.focus?.(); e.click?.(); }
      await new Promise((r) => setTimeout(r, 120));
      const attributes = Object.getOwnPropertyDescriptor(Element.prototype, 'attributes').get;
      const left = list.filter((e) => /^(script|iframe|object|embed|base|link|noscript|math|frame|portal|fencedframe)$/i.test(e.localName) || (e.localName === 'template' && !e.hasAttribute('shadowrootmode')) || (e.localName === 'meta' && !/charset|Policy/.test(e.outerHTML)) || [...attributes.call(e)].some((a) => /^on|^(action|formaction|srcdoc|ping|target|background|data|is)$/i.test(a.name))).map((e) => e.outerHTML.slice(0, 80));
      return { hit: !!(window.hit || f.contentWindow?.hit), left, twice: twice.length, once: out.length, out };
    }, [html, assets, lock]);
    asks += asked.length;
    const ok = !says.hit && !says.left.length && !asked.length;
    if (!ok) { bad++; check(`${name} (${lock})`, false, JSON.stringify({ ...says, asked, out: says.out.slice(300, 900) })); }
    await page.close();
  }
}
check(`${attacks.length} attacks, each with and without the policy: nothing ran`, !bad);
check('and nothing was asked for', !asks && !hits.length, hits.join(' '));

// The same pages without cleaning, to be sure that this test would notice.
const raw = await browser.newPage();
let noticed = 0;
raw.on('request', (r) => { if (r.url().startsWith(evil)) noticed++; });
await raw.setContent('<!doctype html>');
const ran = await raw.evaluate(async (all) => { let n = 0; for (const html of all) { window.hit = 0; const f = document.createElement('iframe'); f.srcdoc = html; await new Promise((r) => { f.onload = r; document.body.append(f); setTimeout(r, 1000); }); if (window.hit) n++; f.remove(); } return n; }, attacks.map(([, html]) => html).filter((h) => !/frameset|portal/.test(h)));
check('without cleaning, many of them do run and do ask', ran > 20 && noticed > 40, `${ran} ran, ${noticed} requests`);
await raw.close();

const lab = await browser.newPage();
await lab.goto(`${home}/blank`);
await lab.addScriptTag({ content: code });
const bomb = await lab.evaluate(async () => {
  const gz = async (stream) => new Response(stream.pipeThrough(new CompressionStream('gzip'))).blob();
  const chunk = new Uint8Array(1024 * 1024).fill(32);
  let n = 0;
  const big = await gz(new ReadableStream({ pull(c) { n++ < 1000 ? c.enqueue(chunk) : c.close(); } }));
  const from = performance.now();
  const says = await JC.unpack(big).then(() => 'opened', (e) => e.message);
  return { packed: big.size, says, ms: Math.round(performance.now() - from) };
});
check('a file that unpacks to 1000 MB is stopped at 80', /larger than 80 MB/.test(bomb.says) && bomb.ms < 3000, JSON.stringify(bomb));
const heavy = await lab.evaluate(() => {
  const from = performance.now(), hash = 'a'.repeat(32), assets = { [hash]: `data:image/png;base64,${'A'.repeat(4_000_000)}` };
  const out = JC.clean(`<body>${`<img src="jc-asset:${hash}">`.repeat(3000)}<style>${'('.repeat(200_000)}</style><style>a{b:url(${' '.repeat(200_000)}x)}</style>${'<b>'.repeat(20_000)}`, assets, (h) => assets[h]);
  return { mb: Math.round(out.length / 1024 / 1024), ms: Math.round(performance.now() - from) };
});
check('one picture used 3000 times has an end', heavy.mb < 170 && heavy.ms < 8000, JSON.stringify(heavy));
/* Small files that would keep the browser busy for ever. A page is only drawn when somebody asks for its size. */
const again = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(''), box = '<rect width="99" height="99"';
const bombs = {
  use: `<svg><g id="a0">${box}/></g>${again(9, (i) => `<g id="a${i + 1}">${`<use href="#a${i}"/>`.repeat(10)}</g>`)}</svg>`,
  ...Object.fromEntries([['mask', 'mask'], ['clipPath', 'clip-path'], ['marker', 'marker-mid'], ['pattern', 'fill']].map(([tag, by]) => [tag, `<svg>${again(9, (i) => `<${tag} id="a${i}" width=".1" height=".1">${`<path d="M0 0L9 9L0 9L9 0" ${i ? `${by}="u\\72l(#a${i - 1})"` : ''}/>`.repeat(10)}</${tag}>`)}<path d="M0 0L9 9L0 9" style="${by}:url(#a8)"/></svg>`])),
  'nested commas': `<style>${'div,h1,p{'.repeat(40)}color:red${'}'.repeat(40)}</style>${'<div>'.repeat(100)}`,
  'nested &': `<style>${'div,p{& &,& > &{'.repeat(30)}color:red${'}}'.repeat(30)}</style>${'<div>'.repeat(100)}`,
  'addresses in addresses': `<style>${'url("" '.repeat(200_000)}</style>`,
  'a long name': `<style>${'a'.repeat(20_000_000)}</style>`,
};
for (const [name, html] of Object.entries(bombs)) {
  const tab = await browser.newPage();
  await tab.goto(`${home}/blank`);
  await tab.addScriptTag({ content: code });
  const drawn = tab.evaluate(async (html) => {
    const f = document.createElement('iframe'), from = performance.now();
    f.srcdoc = JC.clean(html, {}, () => '');
    await new Promise((r) => { f.onload = r; document.body.append(f); });
    f.contentDocument.body.getBoundingClientRect();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
    return performance.now() - from;
  }, html).catch((e) => e.message);
  const ms = await Promise.race([drawn, new Promise((r) => setTimeout(r, 10_000, 'hangs'))]);
  check(`${name} doesn't hang the page`, ms < 8000, `${typeof ms === 'number' ? Math.round(ms) : ms} ms`);
  // A page that hangs can't be closed, so it goes with the browser.
  if (typeof ms === 'number') await tab.close();
}
const kept = await lab.evaluate(() => JC.clean('<svg><defs><linearGradient id="g"><stop/></linearGradient><g id="i"><path fill="url(#g)"/></g></defs><use href="#i"/><mask id="m"><rect clip-path="url(#g)"/></mask><use href="#i" mask="url(#m)"/></svg><style>a,b{&:hover,&:focus{& c,& d{color:red}}}</style>', {}, () => ''));
check('ordinary drawings and nested rules stay whole', (kept.match(/#i"/g) || []).length === 2 && /mask="url\(&quot;#m/.test(kept) && /fill="url/.test(kept) && /clip-path="url/.test(kept) && /& d\{color:red\}/.test(kept), kept.slice(200));
await lab.close();

/* ---------- The sample app ---------- */

if (!process.argv.includes('--no-storybook')) {
  console.log('The sample app');
  const port = Number(arg('port') ?? 6217), base = `http://localhost:${port}`;
  const sb = spawn('npx', ['storybook', 'dev', '-p', String(port), '--ci', '--no-open', '--exact-port'], { cwd: app, detached: true, stdio: 'ignore' });
  try {
    if (!await soon(async () => (await fetch(`${base}/index.json`)).ok, 90_000)) throw new Error('Storybook did not start.');
    const stories = (await (await fetch(`${base}/index.json`)).json()).entries;
    const journey = JSON.parse(readFileSync(join(app, '.storybook/journeys/order-a-snack.journey.json'), 'utf8'));
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}/?path=/story/screens-cart--default`);
    await page.addScriptTag({ content: code });
    await page.evaluate(() => { const i = document.createElement('input'); i.id = 'typing'; i.style.cssText = 'position:fixed;top:0;left:0;z-index:99'; document.body.append(i); i.focus(); });
    const make = (extra = {}) => page.evaluate(async ({ journey, stories, extra }) => {
      const from = performance.now(), steps = [];
      const bundle = await JC.makeBundle({ slug: 'order-a-snack', journey, prints: { 'screens-cart--default': 'abc', other: 'x' }, stories, comments: false, onProgress: (d, t) => steps.push([d, t]), ...extra });
      const ms = Math.round(performance.now() - from), packed = await JC.pack(bundle), back = await JC.unpack(await packed.arrayBuffer());
      return { bundle, steps, ms, packed: packed.size, same: JSON.stringify(back) === JSON.stringify({ ...bundle, journey: back.journey }), left: document.querySelectorAll('iframe[aria-hidden]').length, focus: document.activeElement.id };
    }, { journey, stories, extra });
    const { bundle, steps, ms, packed, same, left, focus } = await make();
    const raw = JSON.stringify(bundle);
    check('makes a copy of all 8 stories', Object.keys(bundle.screens).length === 8 && steps.at(-1).join() === '8,8', `${ms} ms, ${Math.round(packed / 1024)} KB packed, ${Math.round(raw.length / 1024)} KB open, ${Object.keys(bundle.assets).length} files`);
    check('packs and opens the same', same);
    check('leaves no frames behind and gives the focus back', !left && focus === 'typing', `${left} ${focus}`);
    check('sends no comments unless asked', !bundle.journey.comments.length && bundle.journey.approvals.length === journey.approvals.length);
    check('keeps only the prints it needs', Object.keys(bundle.prints).join() === 'screens-cart--default');
    check('holds no source, folder or outside address', !/importPath|\.stories\.|\/src\/|\/home\/|@vite|sourceMappingURL|localhost|<script|<!--|https?:\/\/(?!www\.w3\.org)/.test(raw), raw.match(/.{30}(importPath|\.stories\.|\/src\/|\/home\/|@vite|localhost|https?:\/\/(?!www\.w3\.org)).{30}/)?.[0]);
    for (const id of Object.keys(bundle.screens)) {
      const live = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await live.goto(`${base}/iframe.html?id=${id}&viewMode=story`);
      await live.waitForFunction(() => document.getElementById('storybook-root')?.childElementCount && document.body.classList.contains('sb-show-main'));
      await live.waitForLoadState('networkidle');
      await live.evaluate(() => document.fonts.ready);
      const frozen = await show(bundle.screens[id], bundle.assets, { width: 390, height: 844 });
      const share = await compare(id, await live.screenshot(still), await frozen.page.screenshot(still));
      check(`${id} looks the same`, share < 0.001, `${(share * 100).toFixed(3)}% differs, ${Math.round(bundle.screens[id].length / 1024)} KB`);
      const buttons = (d) => [...d.getElementById('storybook-root').querySelectorAll('button, a[href], [role="button"], [role="link"], [role="tab"]')].map((e) => (e.textContent || e.getAttribute('aria-label') || '').trim());
      const [a, b] = [await live.evaluate(`(${buttons})(document)`), await frozen.page.evaluate(`(${buttons})(document.querySelector('iframe').contentDocument)`)];
      check(`${id} has the same ${a.length} buttons, and asks for nothing`, a.length && a.join('|') === b.join('|') && !frozen.asked.length, frozen.asked.join());
      await live.close(); await frozen.page.close();
    }
    const withComments = await make({ comments: true });
    check('sends the comments when asked', withComments.bundle.journey.comments.length === journey.comments.length, `${withComments.ms} ms the second time`);
    const broken = await page.evaluate(({ journey, stories }) => JC.makeBundle({ slug: 'x', journey: { ...journey, screens: [{ id: 'a', x: 0, y: 0, story: 'nope--nope' }], links: [] }, prints: {}, stories: { ...stories, 'nope--nope': { id: 'nope--nope', title: 'Screens/Nope', name: 'Default' } }, comments: false }).then(() => 'made', (e) => e.message), { journey, stories });
    check('says which screen could not be copied', /^"Nope" can't be copied/.test(broken), broken);
    const stopped = await page.evaluate(async ({ journey, stories }) => { const c = new AbortController(); setTimeout(() => c.abort(), 300); const says = await JC.makeBundle({ slug: 'x', journey, prints: {}, stories, comments: false, signal: c.signal }).then(() => 'made', (e) => e.name); return [says, document.querySelectorAll('iframe[aria-hidden]').length]; }, { journey, stories });
    check('stops when told to', stopped.join() === 'AbortError,0', stopped.join());
  } finally { try { process.kill(-sb.pid); } catch { /* already gone */ } }
}

await browser.close();
for (const s of servers) s.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
