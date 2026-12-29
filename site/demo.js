/* The demo window. The canvas in it is the addon's own page (addon.js), so everything inside works as it does in Storybook.
   This file only tells the story around it: which screens there are, the three steps, what a teammate and the agents do, and what to do next. */
{
const { $, still, wait } = JC;
const host = $('sb'), SLUG = 'buy-a-ticket', PAGE = `/journeys/${SLUG}`;
const q = s => host.querySelector(s), all = s => [...host.querySelectorAll(s)];
const wide = () => host.clientWidth > 980, phone = () => host.clientWidth <= 640;

/* ---------- What is in this Storybook ---------- */
const STORIES = [['Screens/Explore', ['Default', 'Loading']], ['Screens/Search', ['Default']], ['Screens/Event', ['Default']], ['Screens/Tickets', ['Default', 'Empty']],
  ['Components/Banner', ['Default', 'Sold out']], ['Components/Button', ['Primary', 'Disabled']], ['Components/Event card', ['Default', 'Loading']], ['Components/Quantity', ['Default']]];
const BUILT = [...STORIES.slice(0, 3), ['Screens/Sold out', ['Default']], ...STORIES.slice(3)];
const STORY = { explore: 'screens-explore--default', search: 'screens-search--default', event: 'screens-event--default', tickets: 'screens-tickets--default', soldout: 'screens-sold-out--default', loading: 'screens-explore--loading', empty: 'screens-tickets--empty' };
const FOUR = ['explore', 'search', 'event', 'tickets'];
const AT = () => phone() ? { explore: [0, 0], search: [320, 0], event: [320, 523], tickets: [0, 523], soldout: [640, 523] } : { explore: [0, 0], search: [350, 0], event: [700, 0], tickets: [1050, 0], soldout: [700, 523], loading: [0, 523], empty: [1050, 523] };
const LINES = { hs: ['explore', 'search', 'Search'], sn: ['search', 'event', 'Jazz Night'], nc: ['event', 'tickets', 'Purchase Ticket'], nx: ['event', 'soldout'], hl: ['explore', 'loading'], te: ['tickets', 'empty'] };
const now = () => new Date().toISOString();

const demo = JCAddon.mount(host, () => ({ path: PAGE, stories: STORIES, journeys: { [SLUG]: { version: 1, name: 'Buy a ticket', size: 'phone', screens: [], links: [], comments: [], approvals: [] } } }));
const j = () => demo.journey(SLUG), patch = p => j() && demo.patch(SLUG, p);
/* The screen on the canvas for one of the names above. People can add and remove screens themselves, so it goes by the story. */
const card = k => j()?.screens.find(s => s.story === STORY[k] || (k === 'soldout' && s.id === 'soldout'));
const line = id => { const [a, b] = LINES[id], from = card(a)?.id, to = card(b)?.id; return from && to && j().links.find(l => l.from === from && l.to === to); };
const until = async (test, ms = 3000) => { const end = performance.now() + ms; for (;;) { const v = test(); if (v || performance.now() > end) return v; await wait(16); } };

/* ---------- Things a teammate or an agent changes. They reach the page the way a real change does ---------- */
function putScreens(keys) {
  const at = AT(), screens = Object.fromEntries(keys.filter(k => !card(k)).map(k => [k, { id: k, x: at[k][0], y: at[k][1], ...(k === 'soldout' && !built() ? { missing: 'Sold out', note: 'An event can sell out, but there’s no screen for it.' } : { story: STORY[k] }) }]));
  if (Object.keys(screens).length) patch({ screens });
}
function putLines(ids) {
  const links = Object.fromEntries(ids.filter(id => !line(id) && card(LINES[id][0]) && card(LINES[id][1])).map(id => { const [a, b, label] = LINES[id]; return [id, { id, from: card(a).id, to: card(b).id, label }]; }));
  if (Object.keys(links).length) patch({ links });
}
const built = () => demo.stories().includes(STORY.soldout);
const comment = () => j()?.comments.find(c => c.id === 'c1');
const say = (text, by, more) => ({ text, by, at: now(), ...more });
function ask() { if (!comment() && card('event')) patch({ comments: { c1: { id: 'c1', screen: card('event').id, x: .72, y: .82, ...say('What happens if it’s sold out?', 'Tom') } } }); }
/* Tom has the same Storybook open, so his pointer shows. The addon forgets a pointer it hasn't heard from for a while, so it's said again. */
let tom;
const point = at => { tom = at; demo.pointer({ id: 'tom', name: 'Tom', slug: SLUG, at, gone: !at }); };
setInterval(() => tom && point(tom), 5000);
const spot = (k, x, y) => { const c = card(k); return c && { x: c.x + 200 * x, y: c.y + 433 * y }; };
async function visit(k, x, y, ms = 900) {
  const to = spot(k, x, y), from = tom || (to && { x: to.x + 260, y: to.y + 60 }), me = s.run; if (!to) return;
  for (let t0 = performance.now(), p = still ? 1 : 0; ; ) { const e = 1 - (1 - p) ** 3; point({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }); if (p === 1) return; await wait(60); if (me !== s.run) return; p = Math.min(1, (performance.now() - t0) / ms); }
}
/* An agent's pointer stands on the comment it has taken, or on the screen it changed */
const agent = (...list) => demo.agents(list.map(([id, name, screen]) => ({ id, name, slug: SLUG, screen: card(screen)?.id, at: Date.now() })));
const answer = part => { const c = comment(); if (c) patch({ comments: { c1: { ...c, taken: undefined, ...part } } }); };
/* The last two gaps: Storybook has a loading Explore and an empty Tickets. There is no room for them on a phone, so there they count as not needed. */
const CHECKED = () => phone() ? 'Checked it. Nothing on this path is missing now.' : 'Added the loading and empty screens too. Nothing is missing now.';
function complete() {
  if (!phone()) { putScreens(['loading', 'empty']); return putLines(['hl', 'te']); }
  const all = [['explore', 'loading'], ['tickets', 'empty']].map(([k, state]) => [card(k), state]).filter(([c]) => c && !c.skip); if (all.length) patch({ screens: Object.fromEntries(all.map(([c, state]) => [c.id, { ...c, skip: [state] }])) });
}
function finish() {
  if (!built()) demo.setStories(BUILT);
  const c = card('soldout'); if (c?.missing) patch({ screens: { [c.id]: { ...c, missing: undefined, note: undefined, story: STORY.soldout } } });
}

/* ---------- Pressing the addon's own buttons ---------- */
const tool = name => all('.jc-top .jc-btn').find(b => name.test(b.textContent)), isOn = b => b?.getAttribute('aria-pressed') === 'true';
const TOOL = { fix: /^Missing/, comments: /^Comments/, approval: /^(Approv|Out of date)/ };
const openPanel = name => { const b = tool(TOOL[name]); if (b && !isOn(b)) b.click(); };
const closePanel = () => q('.jc-panel > header .jc-btn')?.click();
const commenting = is => { const c = q('.jc-canvas'), b = all('.jc-tools .jc-btn').find(x => x.textContent.startsWith('Comment')); if (b && c && !!c.dataset.commenting !== is) b.click(); };
const fit = () => q('.jc-canvas')?.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
const view = () => { const m = new DOMMatrix(getComputedStyle(q('.jc-world')).transform); return { x: m.e, y: m.f, k: m.a }; };

/* Moves the canvas so that some screens fill it, as if somebody scrolled and zoomed there */
let flight = 0;
async function look(keys, most = 1, ms = still ? 0 : 550) {
  const el = q('.jc-canvas'); if (!el) return; const me = ++flight, r = el.getBoundingClientRect(), v = view();
  const all = keys.map(card).filter(Boolean); if (!all.length) return;
  const l = Math.min(...all.map(s => s.x)), t = Math.min(...all.map(s => s.y)) - 30, w = Math.max(...all.map(s => s.x)) + 200 - l, h = Math.max(...all.map(s => s.y)) + 433 - t;
  const k = Math.min(most, (r.width - 64) / w, (r.height - 110) / h), to = { k, x: (r.width - w * k) / 2 - l * k, y: (r.height - 40 - h * k) / 2 - t * k };
  const wheel = o => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.left, clientY: r.top, ...o }));
  const start = performance.now(), turn = Math.sign(k - v.k);
  for (;;) {
    const p = ms ? Math.min(1, (performance.now() - start) / ms) : 1, e = 1 - (1 - p) ** 3; if (me !== flight || !el.isConnected) return;
    const aim = { k: v.k + (to.k - v.k) * e }, f = turn ? (aim.k - v.k) / (to.k - v.k) : e; aim.x = v.x + (to.x - v.x) * f; aim.y = v.y + (to.y - v.y) * f;
    for (let i = 0; i < 6; i++) { const is = view().k, by = Math.log(aim.k / is) / -.009; if (Math.abs(by) < .05) break; wheel({ deltaY: Math.max(-60, Math.min(60, by)), ctrlKey: true }); await new Promise(requestAnimationFrame); }
    const is = view(); wheel({ deltaX: is.x - aim.x, deltaY: is.y - aim.y }); if (p === 1) return; await new Promise(requestAnimationFrame);
  }
}

/* ---------- The page keeps scrolling past the canvas until somebody zooms in on it ---------- */
const spread = () => { const c = q('.jc-canvas'), b = all('.jc-card').map(x => x.getBoundingClientRect()); return c && b.length && { c: c.getBoundingClientRect(), t: Math.min(...b.map(r => r.top)), b: Math.max(...b.map(r => r.bottom)), l: Math.min(...b.map(r => r.left)), r: Math.max(...b.map(r => r.right)) }; };
let last = 0, mine = false;
host.addEventListener('wheel', e => {
  if (!e.isTrusted || !e.target.closest('.jc-canvas') || e.ctrlKey || e.metaKey) return;
  if (e.timeStamp - last > 200) { const s = spread(); mine = !!s && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey ? true : e.deltaY > 0 ? s.b > s.c.bottom - 8 : s.t < s.c.top + 8); }
  last = e.timeStamp; if (!mine) e.stopPropagation();
}, { capture: true, passive: true });

/* ---------- What to do next. This speaks for the page, not for the addon ---------- */
const s = { step: 0, busy: '', run: 0 };
const playing = () => demo.path().startsWith(`${PAGE}/play`);
const home = () => demo.navigate(PAGE);
function guide() {
  const g = words();
  if ($('say').textContent !== g[0]) $('say').textContent = g[0];
  if ($('next').textContent !== g[1]) $('next').textContent = g[1];
  $('next').setAttribute('aria-disabled', !g[2]); $('next').onclick = g[2] ? () => g[2]() : null;
}
function words() {
  if (s.busy) return [s.busy, 'Working on it', null];
  if (JC.loose?.()) return ['Single screens. Nothing shows how they join up.', 'Put them on the canvas', () => { front(); JC.placeAll(); }];
  if (!demo.path().startsWith(PAGE)) return demo.path().startsWith('/journeys') ? ['This is another journey.', 'Back to Buy a ticket', home] : ['This is one story on its own, as Storybook shows it.', 'Back to the journey', home];
  if (!j()) return ['This journey is gone.', 'Start again', reset];
  if (playing()) {
    const id = demo.path().split('/')[4], here = j().screens.find(x => x.id === id) || card('explore'), way = here && j().links.find(l => l.from === here.id && l.label);
    return [way ? `Press ${way.label} on the screen to move on.` : here && here === card('event') ? 'This path stops at Event. Nothing connects it to Tickets yet.' : 'That’s the whole path, as a user would walk it.', 'Back to the canvas', home];
  }
  if (s.step === 0) {
    if (!FOUR.every(card)) return ['Some of the four screens aren’t on the canvas.', 'Put them back', () => { putScreens(FOUR); putLines(['hs', 'sn']); fit(); }];
    const l = line('nc'); if (l?.label) return ['Four screens, one journey. It’s saved as a file in your repo.', 'Next: check it', () => step(1)];
    return l ? ['Now say what takes people there.', 'Pick Purchase Ticket', name] : ['Drag the dot on Event to Tickets.', 'Connect it for me', connect];
  }
  if (s.step === 1) return built() ? ['Found and fixed before anyone tested it.', 'Next: get it approved', () => step(2)] : ['An event can sell out, but nobody has built that screen.', 'Let an agent build it', build];
  if (j().approvals.length) return isOn(tool(TOOL.approval)) || !/^Out/.test(tool(TOOL.approval)?.textContent) ? ['Signed off. Everyone can see what was agreed.', 'Start again', reset] : ['It changed after you approved it.', 'Look at the approval', () => openPanel('approval')];
  return q('.jc-panel[aria-label=Approval]') ? ['You’re the reviewer now. Happy with the journey?', 'Approve it for me', () => q('.jc-panel .jc-btn-play')?.click()] : ['You’re the reviewer now. Press a screen to comment on it.', 'Review and approve', () => { commenting(false); openPanel('approval'); }];
}

/* ---------- Step 1: connect ---------- */
const middle = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
/* Makes the same drag a person would: from the dot on Event to the middle of Tickets */
async function connect() {
  const me = s.run; closePanel(); commenting(false);
  const port = q(`[data-port="${card('event').id}"]`), to = q(`[data-screen="${card('tickets').id}"]`), canvas = q('.jc-canvas');
  if (!still && port && to && matchMedia('(pointer: fine)').matches && !phone()) {
    s.busy = 'A line starts at the dot on a screen.'; guide();
    const a = middle(port.getBoundingClientRect()), t = to.getBoundingClientRect(), b = { x: t.left + t.width * .35, y: t.top + t.height * .5 }, o = host.getBoundingClientRect();
    const hand = host.appendChild(Object.assign(document.createElement('div'), { className: 'hand', innerHTML: '<svg width="22" height="24" viewBox="0 0 22 24"><path d="M2 2l5.500 18 4.500-7 8-2z" fill="#2e3338" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>' }));
    const fire = (type, el, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 99, pointerType: 'mouse', isPrimary: false, button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX: p.x, clientY: p.y }));
    const show = p => hand.style.translate = `${p.x - o.left - 2}px ${p.y - o.top - 2}px`;
    show(a); await wait(260); fire('pointerdown', port, a);
    for (let t0 = performance.now(), p = 0; p < 1;) { p = Math.min(1, (performance.now() - t0) / 750); const e = p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2, at = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(p * 3.14) * 26 }; if (me !== s.run) { fire('pointercancel', canvas, at); hand.remove(); return; } show(at); fire('pointermove', canvas, at); await new Promise(requestAnimationFrame); }
    await wait(120); fire('pointerup', canvas, b); await wait(850); hand.remove(); s.busy = ''; if (me !== s.run) return guide();
  }
  if (!line('nc')?.label) name();
}
/* The addon offers the texts of the real buttons on Event. Press the one that leads to Tickets */
function name() {
  const chip = all('.jc-link-pop .jc-chip').find(c => c.textContent === LINES.nc[2]), l = line('nc');
  if (chip) return chip.click();
  if (l) patch({ links: { [l.id]: { ...l, label: LINES.nc[2] } } }); else putLines(['nc']);
}

/* ---------- Step 2: check. The agents work in the open, as they do through MCP ---------- */
async function build() {
  const me = ++s.run, on = () => me === s.run, c = () => comment();
  ask(); s.busy = 'Claude Code reads the comment, and builds the screen.'; guide();
  if (wide()) openPanel('comments'); else closePanel();
  answer({ taken: { by: 'Claude Code', at: now() } });
  await wait(still ? 300 : 2300); if (!on()) return;
  demo.setStories(BUILT);
  await wait(still ? 100 : 900); if (!on()) return;
  finish(); agent(['claude', 'Claude Code', 'soldout']); look(['event', 'soldout'], .8);
  answer({ replies: [...(c()?.replies ?? []), say('Built it from Banner and Button. It’s in Screens/Sold out.', 'Claude Code', { agent: true })] });
  s.busy = 'Gemini CLI checks the work.'; guide(); await wait(still ? 0 : 500); agent(['claude', 'Claude Code', 'soldout'], ['gemini', 'Gemini CLI', phone() ? 'event' : 'tickets']);
  await wait(still ? 100 : 1500); if (!on()) return;
  complete(); if (!phone()) { await wait(60); fit(); }
  answer({ replies: [...(c()?.replies ?? []), say(CHECKED(), 'Gemini CLI', { agent: true })] });
  s.busy = ''; guide(); await wait(2500); if (on()) agent();
}

/* ---------- The three steps ---------- */
/* Does whatever is still needed to stand at the start of a step */
async function step(n) {
  s.run++; s.busy = ''; s.step = n; JC.dropLoose?.(); if (!demo.path().startsWith(PAGE) || playing()) home();
  marks(); putScreens(FOUR); putLines(['hs', 'sn']);
  if (n > 0) { if (line('nc')) name1(); else putLines(['nc']); if (!built()) putScreens(['soldout']); putLines(['nx']); if (n > 1 || still) ask(); } else point();
  if (n > 1) { finish(); complete(); const c = comment(); if (c && !c.done) answer({ replies: c.replies ?? [say('Built it from Banner and Button. It’s in Screens/Sold out.', 'Claude Code', { agent: true })], done: { by: 'Tom', at: now() } }); }
  guide(); await until(() => n ? q('[data-screen]') : q('.jc-canvas')); await wait(60);
  if (n === 1) wide() ? openPanel('fix') : closePanel(); else closePanel();
  commenting(n === 2); await wait(80);
  if (n === 1 && phone()) look(['event', 'soldout'], .7); else fit();
  if (n === 2) agent();
  if (n && !still) { const me = s.run; await wait(500); if (me !== s.run) return; if (n === 1 && !comment()) { await visit('event', .72, .82); if (me === s.run) ask(); await wait(500); } if (me === s.run) phone() ? visit('soldout', .4, 1.08) : visit('soldout', 1.12, .8); }
}
function name1() { const l = line('nc'); if (!l.label) patch({ links: { [l.id]: { ...l, label: LINES.nc[2] } } }); }
function reset() { s.run++; flight++; s.busy = ''; demo.reset(); return step(0); }
const marks = () => document.querySelectorAll('[data-step]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.step === s.step)));
/* Going back starts that step over. Going on keeps what you made. */
document.querySelectorAll('[data-step]').forEach(b => b.onclick = async () => { const n = +b.dataset.step, back = n <= s.step && !JC.loose?.(); front(); if (back) { s.run++; flight++; demo.reset(); } await step(n); });
/* The first press brings the whole window into view, so nothing happens below the fold */
function front() { const deck = document.querySelector('.deck'), y = (deck.offsetParent || deck.offsetHeight ? deck : document.querySelector('.steps')).getBoundingClientRect().top; if (y > 120 && host.getBoundingClientRect().bottom > innerHeight) scrollBy({ top: y - 68, behavior: still ? 'auto' : 'smooth' }); }

/* ---------- Follow everything that happens in the window ---------- */
let due = false;
const soon = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; const v = spread(); host.toggleAttribute('data-close', !!v && (v.b - v.t > v.c.height + 40 || v.r - v.l > v.c.width + 40)); guide(); }); };
demo.follow(soon);
new MutationObserver(soon).observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'data-commenting', 'style'] });
/* A phone turned on its side, or a window made smaller: the four screens take the other layout if nobody moved them */
let form = phone();
new ResizeObserver(() => { if (form === phone()) return; form = phone(); const was = form ? [350, 0] : [320, 0], x = card('search'); if (!x || x.x !== was[0] || x.y !== was[1]) return; const at = AT(); patch({ screens: Object.fromEntries(j().screens.filter(c => at[c.id]).map(c => [c.id, { ...c, x: at[c.id][0], y: at[c.id][1] }])) }); setTimeout(fit, 60); }).observe(host);

/* ---------- What hero.js uses: the loose screens above the window fly onto the canvas ---------- */
const sheet = document.head.appendChild(document.createElement('style'));
Object.assign(JC, { host, card, guide: soon, follow: demo.follow,
  /* Puts the four screens on the canvas without showing them, so a flying one knows where to land */
  async ready() {
    if (FOUR.every(card)) return; host.classList.add('now', 'flying'); JC.hide(FOUR.filter(k => !card(k))); putScreens(FOUR); putLines(['hs', 'sn']);
    await until(() => FOUR.every(k => q(`[data-screen="${card(k)?.id}"]`))); fit(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  },
  hide(keys) { sheet.textContent = keys.length ? `${keys.map(k => `.host [data-screen=${k}]`).join()}{visibility:hidden}` : ''; if (!keys.length && host.classList.contains('flying')) { host.classList.remove('flying', 'now'); host.classList.add('landed'); setTimeout(() => host.classList.remove('landed'), 600); } },
  face: k => q(`[data-screen="${card(k)?.id}"] .jc-face`)?.getBoundingClientRect()
});
marks(); guide();
if (still) step(0);
}
