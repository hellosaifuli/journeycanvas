/* Makes site/demo/link-1.bin and link-2.bin: the two versions of a client link that link.html on the homepage opens.
   They are made by the addon's own code (src/share/freeze.ts and pack.ts) from the demo's own stories, as it does when somebody presses "Create link".
   Serve site/ first, then: node copies.mjs http://localhost:8130/   It needs Playwright with Chromium, which this folder doesn't install. */
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(import.meta.url)('playwright'), site = process.argv[2] ?? 'http://localhost:8130/';
const { outputFiles: [{ text }] } = await build({ stdin: { contents: "export * from './src/share/freeze'; export * from './src/share/pack';", resolveDir: join(here, '..'), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'JC', target: 'es2022' });

const SCREENS = { explore: ['Explore', 'Default'], search: ['Search', 'Default'], event: ['Event', 'Default'], big: ['Event', 'Big picture'], tickets: ['Tickets', 'Default'], soldout: ['Sold out', 'Default'] };
const idOf = ([title, name]) => `screens-${title}--${name}`.toLowerCase().replaceAll(' ', '-');
const stories = Object.fromEntries(Object.values(SCREENS).map((s) => [idOf(s), { id: idOf(s), title: `Screens/${s[0]}`, name: 'Default' }]));
const screen = (id, x, y, story = id) => ({ id, x, y, story: idOf(SCREENS[story]) }), line = (from, to, label) => ({ id: `${from}-${to}`, from, to, label });
const PATH = [line('explore', 'search', 'Search'), line('search', 'event', 'Jazz Night'), line('event', 'tickets', 'Purchase Ticket')], ROW = [screen('explore', 0, 0), screen('search', 330, 0)];
const VERSIONS = [
  { screens: [...ROW, screen('event', 660, 0), screen('tickets', 990, 0)], links: PATH },
  { screens: [...ROW, screen('event', 660, 0, 'big'), screen('tickets', 1035, -300), screen('soldout', 1035, 190)], links: [...PATH, line('event', 'soldout')] },
];

const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
// Storybook marks a page this way once it has drawn the story.
await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.body.classList.add('sb-show-main')));
await page.goto(new URL('robots.txt', site).href);
await page.addScriptTag({ content: text });
for (const [i, v] of VERSIONS.entries()) {
  const made = await page.evaluate(async ({ v, stories, base }) => {
    const prints = Object.fromEntries(Object.keys(stories).map((id) => [id, `${id}-1`]));
    const bundle = await JC.makeBundle({ slug: 'buy-a-ticket', journey: { version: 1, name: 'Buy a ticket', size: 'phone', comments: [], approvals: [], ...v }, prints, stories, comments: false, base });
    return [...new Uint8Array(await (await JC.pack(bundle)).arrayBuffer())];
  }, { v, stories, base: site });
  writeFileSync(join(here, `../site/demo/link-${i + 1}.bin`), Buffer.from(made));
  console.log(`site/demo/link-${i + 1}.bin, ${Math.round(made.length / 1024)} KB, ${v.screens.length} screens`);
}
await browser.close();
