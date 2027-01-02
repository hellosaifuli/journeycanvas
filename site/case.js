/* One use case, in a frame of its own. The addon in it is the real one (addon.js), in a Storybook with its sidebar hidden.
   In link.html it is the real page behind a client link instead (s/app.js), with link.js as its server.
   A storyboard plays it once: a hand that everybody can see goes to the addon's own buttons, fields and dots, and uses them.
   As soon as the visitor presses or types in here the storyboard stops, and the addon is theirs. uses.js talks to this page with messages. */
{
const LINK = window.JCLink, host = document.getElementById('sb'), SLUG = 'buy-a-ticket', PAGE = `/journeys/${SLUG}`, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const q = s => host.querySelector(s), all = s => [...host.querySelectorAll(s)], clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), now = () => new Date().toISOString();

/* The addon notes in the browser which panel is open, and what was half typed. A case starts the same each time and leaves nothing behind for the demo above it */
const shelf = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() }; };
for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { value: shelf(), configurable: true });

/* ---------- What is in this Storybook, and in the journey ---------- */
const STORIES = [['Screens/Explore', ['Default']], ['Screens/Search', ['Default']], ['Screens/Event', ['Default']], ['Screens/Tickets', ['Default']],
  ['Components/Banner', ['Default', 'Sold out']], ['Components/Button', ['Primary', 'Disabled']], ['Components/Event card', ['Default', 'Loading']], ['Components/Quantity', ['Default']]];
/* The same list with other stories for some screens */
const stories = (more = {}) => { const list = STORIES.map(([t, names]) => [t, more[t] ?? names]); return [...list.slice(0, 4), ...Object.entries(more).filter(([t]) => !STORIES.some(s => s[0] === t)), ...list.slice(4)]; };
const STORY = { explore: 'explore--default', search: 'search--default', event: 'event--default', tickets: 'tickets--default', soldout: 'sold-out--default', big: 'event--big-picture', first: 'event--tickets-first' };
const WAY = { 'explore search': 'Search', 'search event': 'Jazz Night', 'search big': 'Jazz Night', 'search first': 'Jazz Night', 'event tickets': 'Purchase Ticket' };
/* Screens as { id: [x, y, story, size] }. The story and the size only when they aren't the usual ones */
const screen = (id, [x, y, story = STORY[id], size]) => ({ id, x, y, ...(story ? { story: `screens-${story}` } : { missing: 'Sold out' }), ...(size ? { size } : {}) });
const line = way => { const [from, to] = way.split(' '); return { id: way.replace(' ', '-'), from, to, label: WAY[way] }; };


/* ---------- The keyboard stays where the visitor has it ---------- */
/* The addon moves the keyboard to what was pressed. When the storyboard presses nobody asked for that: it would pull the keyboard, and the page, into this frame.
   So until somebody takes over the addon only believes that it has the focus, as src/page/calm.ts does with the stories in it. */
let mine = true, on;                                    // mine: the storyboard has the addon. on: what believes it has the keyboard
const TAKES = 'a[href],button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex]', real = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement'), { focus, blur } = HTMLElement.prototype;
function turn(to) {
  const was = on?.isConnected ? on : undefined, tell = (el, types, other) => types.forEach(t => el.dispatchEvent(new FocusEvent(t, { bubbles: t.length > 5, relatedTarget: other })));
  if (was === to) return; on = to;
  if (was) { was.removeAttribute('data-keys'); tell(was, ['blur', 'focusout'], to); }
  if (to && on === to) { if (to.matches('input,textarea')) to.setAttribute('data-keys', ''); tell(to, ['focus', 'focusin'], was); }
}
/* In a frame the browser would also scroll the page around it, so whatever has to come into view does that in here */
function bring(el) { const a = el.getBoundingClientRect(); for (let box = el.parentElement; box && box !== host; box = box.parentElement) if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)) { const b = box.getBoundingClientRect(); box.scrollTop += a.top < b.top ? a.top - b.top - 8 : Math.max(0, Math.min(a.top - b.top, a.bottom - b.bottom + 8)); } }
HTMLElement.prototype.focus = function () { if (!mine) focus.call(this, { preventScroll: true }); else if (this.matches(TAKES)) turn(this); else return; bring(this); };
HTMLElement.prototype.blur = function () { if (!mine) blur.call(this); else if (on === this) turn(); };
Object.defineProperty(document, 'activeElement', { configurable: true, get: () => mine && on?.isConnected ? on : real.get.call(document) });
Element.prototype.scrollIntoView = function () { bring(this); };
/* In Safari these two take the keyboard as well */
for (const kind of [HTMLInputElement, HTMLTextAreaElement]) for (const act of ['select', 'setSelectionRange']) { const was = kind.prototype[act]; kind.prototype[act] = function (...at) { if (!mine) was.apply(this, at); }; }

/* ---------- The clock. It stands still while the storyboard is paused ---------- */
/* run counts what was started: everything that takes a while ends when something else has begun. quick goes through a storyboard without showing it */
const STOP = Symbol('stop'), PEAK = Symbol('peak'), ease = p => p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
let run = 0, state = '', quick = false, clock = 0, drawn = 0;
async function tick() {
  const me = run; do { await new Promise(requestAnimationFrame); const t = performance.now(); if (state !== 'paused') clock += clamp(t - drawn, 0, 60); drawn = t; } while (state === 'paused' && me === run);
  if (me !== run) throw STOP;
}
/* Lets time pass, and calls back with how much of it is gone, from 0 to 1 */
async function pass(ms, each) { for (let from = clock, p = 0; p < 1;) { await tick(); p = quick || !(ms > 0) ? 1 : Math.min(1, (clock - from) / ms); each?.(p); } }
async function until(test, ms = 5000) { for (const end = performance.now() + ms; ;) { const v = test(); if (v) return v; if (performance.now() > end) throw new Error(`Not there: ${test}`); await tick(); } }

/* ---------- What it says ---------- */
const post = m => { if (parent !== window) parent.postMessage({ jc: m.text ? 'say' : 'state', name, ...m }, location.origin); };
let said = '', due = 0;
/* Each line stays as long as it takes to read it */
async function say(text) { await pass(due - clock); said = text; due = clock + 900 + text.length * 30; if (!quick) post({ text }); if (!quick) await pass(300); }
const set = value => { state = value; post({ value }); };

/* ---------- The hand ---------- */
const hand = Object.assign(document.createElement('div'), { className: 'hand away', innerHTML: '<svg width="26" height="28" viewBox="0 0 22 24"><path d="M2 2l5.500 18 4.500-7 8-2z" fill="#2e3338" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>' });
document.body.append(hand);
let spot, held, over = [];
/* What the hand points at looks the way the addon draws it for a mouse. Its own rules for that, copied for data-hand, and the ones for the field with the keyboard for data-keys */
const likeMouse = document.body.appendChild(document.createElement('style'));
const copyRules = () => { if (!likeMouse.textContent && q('.jc > style')) likeMouse.textContent = [...q('.jc > style').sheet.cssRules].map(r => r.cssText).filter(t => /:hover|:focus/.test(t)).join('\n').replace(/:hover/g, '[data-hand]').replace(/:focus(-visible)?(?!-)/g, '[data-keys]'); };
function point(p) {
  const under = []; for (let el = p && document.elementFromPoint(p.x, p.y); el && el !== host; el = el.parentElement) under.push(el);
  over.forEach(el => under.includes(el) || el.removeAttribute('data-hand')); under.forEach(el => el.setAttribute('data-hand', '')); over = under;
  if (p) hand.style.translate = `${p.x - 2.4}px ${p.y - 2.4}px`; spot = p; hand.classList.toggle('away', !p || quick);
}
/* Where a part of something is in this frame, also when it is on a screen that is being played */
function place(el, x = .5, y = .5) {
  const r = el.getBoundingClientRect(), p = { x: r.left + r.width * x, y: r.top + r.height * y }, frame = el.ownerDocument !== document && el.ownerDocument.defaultView?.frameElement; if (!frame) return p;
  const f = frame.getBoundingClientRect(), k = f.width / frame.offsetWidth; return { x: f.left + p.x * k, y: f.top + p.y * k, own: p };
}
function fire(el, type, p, more) {
  const win = el.ownerDocument.defaultView, Kind = type.startsWith('pointer') ? win.PointerEvent : win.MouseEvent, { x, y } = p.own ?? p, down = /down|move/.test(type);
  el.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, composed: true, view: win, detail: 1, pointerId: 99, pointerType: 'mouse', isPrimary: false, button: type === 'pointermove' ? -1 : 0, buttons: down ? 1 : 0, clientX: x, clientY: y, ...more }));
}
async function reach(el, x, y) {
  const a = spot ?? { x: innerWidth * .64, y: innerHeight * .8 }; let b = place(el, x, y);
  if (still) { point(b); return pass(450); }
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  await pass(clamp(300 + far * .9, 420, 950), p => { if (el.isConnected) b = place(el, x, y); const e = ease(p); point({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(p * Math.PI) * Math.min(22, far * .07) }); });
}
const down = (el, p, more) => { held = { el, p }; hand.classList.add('down'); fire(el, 'pointerdown', p, more); fire(el, 'mousedown', p, more); };
const up = (el, p, more) => { held = undefined; hand.classList.remove('down'); fire(el, 'pointerup', p, more); fire(el, 'mouseup', p, more); };
/* When the storyboard stops in the middle of a drag, the addon hears that the mouse is gone */
const letGo = () => { const was = held; held = undefined; hand.classList.remove('down'); if (was) fire(q('.jc-canvas') ?? was.el, 'pointercancel', was.p); };
/* Goes to something and presses it: the middle, or another part of it. What it is can also be asked for, and then it waits until that is there */
async function press(what, { x, y, times = 1, ...more } = {}) {
  const el = await until(typeof what === 'function' ? what : () => what); await reach(el, x, y); await pass(130); const p = place(el, x, y);
  for (let n = 1; n <= times; n++) { down(el, p, { detail: n, ...more }); await pass(n < times ? 50 : 100); up(el, p, { detail: n, ...more }); fire(el, 'click', p, { detail: n, ...more }); if (n < times) await pass(70); }
  if (times > 1) fire(el, 'dblclick', p, { detail: 2 });
  await pass(120);
}
async function drag(el, to) {
  await reach(el); await pass(220); const canvas = q('.jc-canvas'), a = place(el), b = to(); down(el, a); await pass(120);
  await pass(still ? 0 : 1000, p => { const e = ease(p), at = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(p * Math.PI) * 18 }; point(at); held = { el, p: at }; fire(canvas, 'pointermove', at); });
  await pass(still ? 400 : 260); up(canvas, b);
}
const put = (field, text) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text); field.dispatchEvent(new InputEvent('input', { bubbles: true })); };
/* Somebody who takes over in the middle of a word gets the whole text */
async function write(what, text) { const field = await until(what); try { put(field, ''); for (let n = 1; n < text.length && !still; n++) { put(field, text.slice(0, n)); await pass(48); } } finally { if (field.isConnected) put(field, text); } await pass(300); }
const choose = (field, value) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, value); field.dispatchEvent(new Event('change', { bubbles: true })); };
const key = (el, k, more) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
const away = () => { letGo(); point(); };

/* ---------- The parts of the addon that it uses, by the names a person sees ---------- */
const card = id => q(`.jc-card[data-screen="${id}"]`), dot = id => q(`[data-port="${id}"]`);
const button = (words, within = '') => () => all(`${within} button`).find(b => words.test(b.getAttribute('aria-label') ?? b.textContent) && b.offsetParent);
const tab = of => () => q(`#jc-tab-${of}`);
/* Review opens at the tab that needs a look first, and that can be another one */
async function review(of) { await press(() => q('.jc-review')); await until(tab(of)); if (tab(of)().ariaSelected !== 'true') await press(tab(of)); }
/* In a narrow frame a panel lies over the canvas, so it closes before there is something to see there */
const small = () => innerWidth <= 680, shut = async () => { if (small() && q('.jc-panel')) await press(button(/^Close /, '.jc-panel')); };

/* ---------- The camera: scrolling and zooming on the canvas, as a person does it ---------- */
const CARD = { phone: [200, 433], tablet: [290, 417], desktop: [460, 288] };
const view = (of = q('.jc-world').style.transform) => new DOMMatrix(of);
/* Goes to some screens. The first ones matter most: the others only come along while everything stays at least as big as `least` */
async function see(ids, { most = 1.14, least = .84, ms = 750 } = {}) {
  const el = q('.jc-canvas'), w = el.clientWidth, h = el.clientHeight, found = ids.map(id => typeof id === 'string' ? j().screens.find(s => s.id === id) : id).filter(Boolean).map(s => { const [cw, ch] = s.w ? [s.w, s.h] : CARD[s.size ?? j().size]; return { l: s.x, t: s.y - 28, r: s.x + cw, b: s.y + ch }; });
  const fit = n => {
    const some = found.slice(0, n), l = Math.min(...some.map(b => b.l)), t = Math.min(...some.map(b => b.t)), r = Math.max(...some.map(b => b.r)), b = Math.max(...some.map(b => b.b)), k = Math.min(most, (w - 40) / (r - l), (h - 76) / (b - t));
    return { k, x: (w - (r - l) * k) / 2 - l * k, y: 6 + (h - 70 - (b - t) * k) / 2 - t * k };
  };
  /* In a low frame even the first one alone doesn't get that big. Then the others may come along as long as they don't make it smaller */
  let n = found.length, to = fit(n); for (const want = Math.min(least, fit(1).k * .96); to.k < want && n > 1;) to = fit(--n);
  const v = view(getComputedStyle(q('.jc-world')).transform), r = el.getBoundingClientRect(), wheel = o => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.left, clientY: r.top, ...o }));
  /* One step towards a place. The addon takes at most a quarter of a zoom at a time */
  const step = ({ k, x, y }) => { const at = view(), by = clamp(Math.log(k / at.a) / -.009, -24, 24), now = Math.abs(by) > .01 ? Math.exp(-by * .009) : 1; if (now !== 1) wheel({ deltaY: by, ctrlKey: true }); wheel({ deltaX: at.e * now - x, deltaY: at.f * now - y }); };
  const turned = Math.abs(to.k - v.a) > .004;
  await pass(still ? 0 : ms, p => { const e = ease(p), k = v.a * (to.k / v.a) ** e, f = turned ? (k - v.a) / (to.k - v.a) : e; step({ k, x: v.e + (to.x - v.e) * f, y: v.f + (to.y - v.f) * f }); });
  for (let n = 0; n < 24; n++) { const at = view(); if (Math.abs(at.a / to.k - 1) < .001 && Math.hypot(at.e - to.x, at.f - to.y) < .6) break; step(to); await tick(); }
}
/* Where a place on the canvas is in this frame */
const onCanvas = (x, y) => { const r = q('.jc-canvas').getBoundingClientRect(), v = view(); return { x: r.left + v.e + x * v.a, y: r.top + v.f + y * v.a }; };

/* ---------- Tom and the agents. Their changes reach the addon the way a real change does ---------- */
let tom; const points = at => { tom = at; demo.pointer({ id: 'tom', name: 'Tom', slug: SLUG, at, gone: !at }); };
setInterval(() => tom && mine && points(tom), 5000);   // the addon forgets a pointer that it hasn't heard from for a while
const onScreen = (id, x, y) => { const s = j().screens.find(o => o.id === id); return { x: s.x + CARD.phone[0] * x, y: s.y + CARD.phone[1] * y }; };
async function visit(id, x, y, ms = 1000) { const b = onScreen(id, x, y), a = tom ?? { x: b.x + 250, y: b.y + 120 }; let last = -1; await pass(still ? 0 : ms, p => { if (p < 1 && clock - last < 50) return; last = clock; const e = 1 - (1 - p) ** 3; points({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }); }); }
const AGENTS = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI' };
/* An agent's pointer stands on the screen that it changed last */
const agents = list => demo.agents(Object.entries(list).map(([id, screen]) => ({ id, name: AGENTS[id], slug: SLUG, screen, at: Date.now() })));
const add = (screens, lines = []) => patch({ screens: Object.fromEntries(Object.entries(screens).map(([id, at]) => [id, screen(id, at)])), links: Object.fromEntries(lines.map(line).map(l => [l.id, l])) });
const comment = () => j().comments[0], answer = part => patch({ comments: { [comment().id]: { ...comment(), ...part } } });
const reply = (text, by, agent) => answer({ taken: undefined, replies: [...(comment().replies ?? []), { text, by, at: now(), ...(agent ? { agent } : {}) }] });
/* Somebody saves other code for a screen: its story looks different from then on, and the addon hears that its print changed */
let other; const renew = frame => { if (other && frame.src.includes(other[0]) && !frame.contentWindow.location.search.includes(other[1])) frame.contentWindow.location.replace(frame.src.replace(...other)); };
const recode = (story, as) => { other = [story, as]; all('iframe').forEach(renew); demo.changeCode(`screens-${story}`); };
const ASKS = 'What happens if it’s sold out?';

/* ---------- The cases ---------- */
/* TEAM: whether people can buy the Team plan. Without it a link has no password in the first two cases, and the two that need the plan say that they come later */
const TEAM = false, SHARED = { paid: TEAM }, SARA = { by: 'Sara', client: true, link: true };
/* first: what it says while the case stands ready. view: where it looks then. tell: the storyboard, and peak() is where it stands for somebody who wants nothing to move. last: what it says at the end */
const peak = () => { if (quick) throw PEAK; };
/* A part of the canvas: the middle of it, when it isn't a screen */
const part = (x, y, w, h) => ({ x, y, w, h });
/* The path in one row, or with room beside Event for two ways on */
const ROW = { explore: [0, 0], search: [330, 0], event: [660, 0], tickets: [990, 0] }, FORK = { ...ROW, tickets: [1035, -300] }, FREE = [1035, 190], PATH = ['explore search', 'search event', 'event tickets'];
const AHEAD = ['event', part(660, -75, 575, 508), part(330, -75, 905, 508)], BOTH = [part(660, 0, 575, 623)], UP = [part(660, -330, 575, 763)];
const planned = () => j().screens.find(s => !s.story).id, newest = () => j().screens.at(-1).id;
const CASES = {
  versions: {
    screens: { search: [590, -530], event: [350, 0], big: [590, 0], first: [830, 0], tickets: [1160, 0] }, lines: ['search event', 'search big', 'search first'],
    stories: { 'Screens/Event': ['Default', 'Big picture', 'Tickets first'] }, view: [part(590, -60, 200, 493), part(350, -60, 680, 493), part(350, -60, 1010, 493)],
    first: 'An agent made three versions of the Event screen.', last: 'Now you: press Play, or move a screen.',
    async tell() {
      agents({ claude: 'first' }); await pass(700);
      await say('Look at one at its real size, and go back.'); await press(card('big'), { y: .3, times: 2 }); await pass(1300); await press(card('big'), { y: .2, times: 2 }); await pass(500); agents({});
      await say('Connect the one you like: drag its dot to Tickets.'); await see(['first', 'tickets', 'big'], { least: .5 }); await drag(dot('first'), () => place(card('tickets'), .3, .5));
      await say('Pick the button that leads there.'); await press(button(/^Purchase Ticket$/, '.jc-link-pop')); await pass(500);
      await say('Take the other two out of the journey.'); await see(['event', 'big', 'first'], { least: .5 }); await press(card('event'), { y: .4 }); await press(card('big'), { y: .4, shiftKey: true }); await pass(200);
      const at = place(card('big'), .5, .4); hand.classList.add('down'); fire(card('big'), 'contextmenu', at, { button: 2 }); await pass(160); hand.classList.remove('down'); await press(button(/^Remove/, '.jc-press')); await pass(200);
      await see([part(830, -60, 200, 493), part(830, -60, 530, 493)], { least: .5 }); await say('One version left. All three stories stay in your code.'); peak(); await pass(1200);
    }
  },
  plan: {
    screens: FORK, lines: PATH, view: AHEAD,
    first: 'This path works, until the event is sold out.', last: 'Now you: say what that screen should do.',
    async tell() {
      await pass(900); await say('Drag the dot on Event to an empty spot.'); await see(BOTH, { least: .5 }); await drag(dot('event'), () => onCanvas(1060, 406));
      await say('The addon plans a screen there and asks for its name.'); await pass(400); if (small()) await see([planned()]);
      await write(() => q('.jc-missing input'), 'Sold out'); key(q('.jc-missing input'), 'Enter'); await pass(500);
      await say('It stands on the canvas as not built yet.'); await pass(900);
      await say('Review counts it, so nobody forgets to build it.'); await review('fix'); await reach(await until(() => q('.jc-item')), .4, .5); peak(); await pass(1200); if (small()) { await shut(); await see([planned()]); }
    }
  },
  sizes: {
    /* A narrow frame has room for one screen in three sizes */
    get screens() { return small() ? { ep: [0, 0, STORY.event], et: [250, 16, STORY.event, 'tablet'], ed: [40, 510, STORY.event, 'desktop'] }
      : { ep: [0, 0, STORY.event], tp: [330, 0, STORY.tickets], et: [640, 8, STORY.event, 'tablet'], tt: [1060, 8, STORY.tickets, 'tablet'], ed: [0, 540, STORY.event, 'desktop'], td: [590, 540, STORY.tickets, 'desktop'] }; },
    get view() { return Object.keys(this.screens); }, least: .2, panel: true,
    get first() { return `Event${small() ? '' : ' and Tickets'} on a phone, a tablet and a desktop.`; }, last: 'Now you: pick a size for another screen.',
    async tell() {
      await pass(1200); await say('Zoom in on the desktop one.'); await press(card('ed'), { y: .5 });
      await press(() => q('.jc-zoom')); await press(button(/^Zoom to what is chosen/, '.jc-zoom-menu')); await pass(400);
      await say('It’s the real component, at 1280 pixels wide.'); await pass(1200);
      await say('Pick another size and the screen follows.');
      if (!q('.jc-inspect')) await press(button(/^Details$/)); const field = await until(() => q('.jc-inspect select')); await reach(field, .5, .5); await pass(200);
      hand.classList.add('down'); await pass(120); hand.classList.remove('down'); choose(field, 'tablet'); await pass(300); await shut(); await see(['ed'], { most: 1.6 }); await pass(300); peak();
      await say('The same story, now on a tablet.'); await pass(900);
    }
  },
  play: {
    screens: ROW, lines: PATH, view: ['explore', 'search', 'event', 'tickets'],
    first: 'Four screens, joined by the buttons people press.', last: 'That’s the whole path. Now walk it yourself.',
    async tell() {
      await pass(800); await say('Press Play and walk the path like a user.'); await press(button(/^Play$/, '.jc-top'));
      const tap = async (id, words) => press(() => { const d = q(`.jc-device[data-play="${id}"]:not([data-wait]) iframe[data-shown]`)?.contentDocument; return d && [...d.querySelectorAll('button')].find(b => b.textContent === words); });
      await pass(700); await say('The screens are live. Press Search.'); await tap('explore', 'Search'); await pass(600);
      await say('Press the event you want to go to.'); await tap('search', 'Jazz Night'); await pass(500); peak(); await pass(300);
      await say('Purchase Ticket leads on, as in the real app.'); await tap('event', 'Purchase Ticket'); await pass(1200);
    }
  },
  comment: {
    screens: { search: [0, 0], event: [330, 0], tickets: [660, 0] }, lines: PATH.slice(1), view: ['event', 'search', 'tickets'],
    first: 'Something on Event isn’t clear. Say it on the spot.', last: 'Now you: press Comment, then a spot on a screen.',
    async tell() {
      await pass(900); await say('Take the Comment tool and press the spot you mean.'); await press(button(/^Comment$/, '.jc-tools')); await press(card('event'), { x: .46, y: .66 });
      await say('Ask it right there.'); await write(() => q('.jc-write textarea'), 'Why are there no refunds?'); await press(() => all('.jc-write button').find(b => b.type === 'submit')); await pass(300);
      await say('Tom sees it on the same spot and answers.'); const pin = () => press(() => q('.jc-pin')); await (small() ? shut() : pin()); await visit('event', .9, .7); await pass(700); reply('Good question. I’ll add a line about it.', 'Tom'); if (small()) await pin(); peak(); await pass(1200);
      await say('That settles it, so resolve the comment.'); await press(button(/^Resolve$/, '.jc-panel')); await pass(700); await shut(); await pass(300);
    }
  },
  approve: {
    screens: ROW, lines: PATH, view: ['event', 'tickets', 'search', 'explore'],
    first: 'The journey is ready. Say yes to it in Review.', last: 'Signed off again. Now you: press Play and check it.',
    async tell() {
      await pass(700); await review('approval'); await press(button(/^Approve this journey$/, '.jc-panel')); await pass(900);
      await say('Then somebody changes the code of Event.'); await pass(900); recode(STORY.event, STORY.big); await pass(700);
      await say('The approval goes out of date, and names the screen.'); await reach(await until(() => q('.jc-changes .jc-chip')), .5, .5); peak(); await pass(1200);
      await say('Look at what changed.'); await press(() => q('.jc-changes .jc-chip')); await pass(1100);
      if (!q('.jc-panel')) await review('approval'); await say('Still good? Approve it again.'); await press(button(/^Approve again$/, '.jc-panel')); await pass(1000);
    }
  },
  missing: {
    screens: { ...ROW, soldout: [990, 620, null] }, lines: [...PATH, 'event soldout'], stories: { 'Screens/Explore': ['Default', 'Loading'], 'Screens/Tickets': ['Default', 'Empty'] }, view: ['explore', 'search', 'event', 'tickets'],
    first: 'Four screens. Is anything missing?', last: 'One screen left to build. Now you: press Show.',
    async tell() {
      await pass(700); await say('Press Review to see what’s missing.'); await review('fix'); await pass(700);
      await say('Nobody has built Sold out yet. Show it.'); await press(button(/^Show Sold out$/)); await pass(900); peak();
      if (!q('.jc-panel')) await review('fix');
      await say('Explore has a loading state that isn’t in the journey. Add it.'); await press(button(/^Add Explore, loading$/)); await pass(small() ? 300 : 1300); if (small()) { await shut(); await see([newest()]); await pass(900); }
      if (!q('.jc-panel')) await review('fix');
      await say('Tickets can be empty too. Add that one as well.'); await press(button(/^Add Tickets, empty$/)); await pass(1300);
    }
  },
  draft: {
    screens: { explore: [0, 0] }, view: ['explore', part(0, 0, 860, 433)],
    first: 'Ask your AI agent to draft the ticket journey.', last: 'Now you: press Search and walk the path.',
    async tell() {
      await pass(1100); await say('Claude Code puts your screens on the canvas.');
      add({ search: FORK.search }, PATH.slice(0, 1)); agents({ claude: 'search' }); await see(['search', part(0, 0, 860, 433)]); await pass(700); add({ event: FORK.event }, PATH.slice(1, 2)); agents({ claude: 'event' }); await pass(900);
      await see(AHEAD); await say('It connects them by the buttons that are on them.'); await see(UP); add({ tickets: FORK.tickets }, PATH.slice(2)); agents({ claude: 'tickets' }); await pass(1400);
      await say('Codex sees what nobody thought of: sold out.'); agents({ claude: 'tickets', codex: 'event' }); await see(BOTH, { least: .5 }); add({ soldout: [...FREE, null] }, ['event soldout']); agents({ claude: 'tickets', codex: 'soldout' }); await pass(900); peak(); await pass(700);
      await say('You look at it, and press Play.'); await see([...BOTH, part(0, -75, 1235, 698)], { least: .5 }); await press(button(/^Play$/, '.jc-top')); await pass(1300);
    }
  },
  fix: {
    screens: FORK, lines: PATH, view: AHEAD,
    comments: () => [{ id: 'c1', screen: 'event', x: .62, y: .86, text: ASKS, by: 'Tom', at: new Date(Date.now() - 6e5).toISOString() }],
    first: 'Tom left a comment on Event.', last: 'Now you: press Play and find the new screen.',
    async tell() {
      const pin = () => press(() => q('.jc-pin')); await pass(600); await pin(); await pass(600);
      await say('Claude Code takes it. Everybody can see that.'); answer({ taken: { by: 'Claude Code', at: now() } }); agents({ claude: 'event' }); await pass(1700);
      await say('It builds the screen from your components and connects it.'); await shut(); await see(BOTH, { least: .5 }); demo.setStories(stories({ 'Screens/Sold out': ['Default'] })); add({ soldout: FREE }, ['event soldout']); agents({ claude: 'soldout' });
      await pass(1300); reply('Built it from Banner and Button. It’s in Screens/Sold out.', 'Claude Code', true); if (small()) await pin(); peak(); await pass(600);
      await say('Gemini CLI checks the work.'); agents({ claude: 'soldout', gemini: 'event' }); await pass(900); reply('Checked it. People can get there from Event.', 'Gemini CLI', true); await pass(900);
      await say('You decide: resolve the comment.'); await press(button(/^Resolve$/, '.jc-panel')); await pass(900);
    }
  },
  /* ---------- With a client ---------- */
  send: {
    screens: ROW, lines: PATH, view: ['event', 'search', 'tickets', 'explore'], shared: still ? { ...SHARED, links: [] } : SHARED,   // signing in takes a moment, and nobody would see it
    first: 'Your client can’t open your Storybook. Send a link.', last: TEAM ? 'Send both, and your client is in. Now you: press Update.' : 'Your client opens it in any browser. Now you: press Update.',
    async tell() {
      await pass(700); await say('Press Share, and sign in once.'); await press(button(/^Share$/, '.jc-top')); if (!still) await press(button(/^Sign in$/, '.jc-hosted'));
      await until(button(/^Create link$/, '.jc-hosted'), 9000);
      if (TEAM) { await say('In Team you can put a password on it.'); await press(button(/^Suggest a password$/, '.jc-hosted')); await pass(500); }
      await say('The screens are copied, without your code.'); await press(button(/^Create link$/, '.jc-hosted')); await until(button(TEAM ? /^Copy link and password$/ : /^Copy the client link$/, '.jc-hosted'), 15000); await pass(400);
      await say(TEAM ? 'Copy the link and its password.' : 'Copy the link. It works for 30 days.'); await press(button(TEAM ? /^Copy link and password$/ : /^Copy the client link$/, '.jc-hosted')); peak(); await pass(900);
    }
  },
  yes: {
    link: true, view: ['event', 'search', 'tickets'], shared: { password: TEAM },
    first: 'This is what your client sees. No install, no account.', last: 'You have a yes, with a name and a date. Now you: press Play.',
    async tell() {
      if (TEAM) { await pass(500); await say('They type the password you sent.'); await write(() => q('#password'), 'maple-otter-brass-47'); await press(() => q('.go')); }
      await until(() => q('.jc-world')); copyRules(); await until(pictures, 6000); await see(CASES.yes.view, { ms: still ? 0 : 500 });
      await say('They press Comment, then the spot they mean.'); await press(button(/^Comment$/, '.jc-tools')); await press(card('event'), { x: .5, y: .22 });
      await write(() => q('.jc-write textarea'), 'This picture sells it. Keep it.'); await write(() => q('.jc-field input'), 'Sara'); await press(() => all('.jc-write button').find(b => b.type === 'submit')); await pass(900);
      await say('Happy with it? They approve this version.'); await shut(); await review('approval'); await press(button(/^Approve/, '.jc-panel')); await pass(600); peak(); await pass(1600); if (small()) await shut();
    }
  },
  answer: {
    screens: ROW, lines: PATH, view: ['event', 'search', 'tickets', 'explore'], shared: { paid: true, links: [{ slug: SLUG, name: 'Buy a ticket', screens: 4, comments: 1, createdAt: new Date(Date.now() - 9e6).toISOString(), updatedAt: new Date(Date.now() - 9e6).toISOString() }] },
    comments: () => [{ id: 'sara000000000001', screen: 'event', x: .5, y: .3, text: 'Can the picture be bigger?', ...SARA, at: new Date(Date.now() - 9e5).toISOString() }],
    first: 'Sara commented on your link. In Team you see it here.', last: 'Sara finds your answer on the same link.',
    async tell() {
      const pin = () => press(() => q('.jc-pin')); await pass(700); await pin(); await pass(900);
      await say('Your AI agent takes it and changes Event.'); answer({ taken: { by: 'Claude Code', at: now() } }); agents({ claude: 'event' }); await pass(1300); await shut(); recode(STORY.event, STORY.big); await pass(900);
      reply('Done. The picture now fills the top.', 'Claude Code', true); if (small()) await pin(); peak(); await pass(900);
      await say('Good? Resolve it.'); await press(button(/^Resolve$/, '.jc-panel')); await pass(500); await shut();
      await say('Then update the link. Its address stays the same.'); await press(button(/^Share$/, '.jc-top')); await press(button(/^Update$/, '.jc-hosted')); await press(button(/^Update link$/, '.jc-hosted')); await until(button(/^Update$/, '.jc-hosted'), 15000); await pass(700);
    }
  },
  history: {
    link: true, view: ['event', 'search', 'tickets', 'explore'], get shared() { return { me: { name: 'You', team: true }, approvals: [{ name: 'Sara', team: false, version: 2, at: LINK.ago(42), mine: false }], versions: [
      { n: 2, name: 'Buy a ticket', screens: 5, by: 'You', at: LINK.ago(95), kept: true, approvals: [{ name: 'Sara', team: false, at: LINK.ago(42) }] },
      { n: 1, name: 'Buy a ticket', screens: 4, by: 'You', at: LINK.ago(2900), kept: true, approvals: [] }] }; },
    first: 'In Team, every version of a link is kept.', last: 'Now you: go back, and press another version.',
    async tell() {
      await pass(700); await say('Press Versions to see who approved which.'); await press(button(/^Versions$/, '.jc-top')); await pass(1300);
      await say('Press one to see what changed.'); await press(() => q('button.ver')); await until(() => q('.compare .pair')); await pass(900);
      await say('Event has a bigger picture.'); const flip = n => press(() => all('.flip button')[n]); if (q('.flip')) { await flip(0); await pass(900); await flip(1); await pass(600); } peak(); await pass(900);
      await say('And Sold out is new.'); const body = q('.compare-body'), to = () => { const p = all('.compare .pair').find(e => /^Sold out/.test(e.getAttribute('aria-label'))); return p ? Math.min(body.scrollHeight - body.clientHeight, body.scrollTop + p.getBoundingClientRect().top - body.getBoundingClientRect().top - 24) : body.scrollTop; }, a = body.scrollTop, b = to(); away();
      await pass(still ? 0 : 900, p => { body.scrollTop = a + (b - a) * ease(p); }); await pass(1500);
    }
  }
};

/* ---------- Starting, stopping, and who has the addon ---------- */
const about = new URLSearchParams(location.search), here = n => Object.hasOwn(CASES, n) && !!CASES[n].link === !!LINK, asked = about.get('case') ?? location.hash.slice(1);
let name = here(asked) ? asked : LINK ? 'yes' : 'play', fresh = false, wanted = false, used = false;
const demo = LINK ?? JCAddon.mount(host, () => {
  const c = CASES[name]; localStorage.setItem('journey-canvas/start', '{"did":[],"shut":true}'); localStorage.setItem('journey-canvas/panel', c.panel ? 'on' : 'off');
  return { path: PAGE, shared: c.shared, stories: stories(c.stories), journeys: { [SLUG]: { version: 1, name: 'Buy a ticket', size: 'phone', screens: Object.entries(c.screens).map(([id, at]) => screen(id, at)), links: (c.lines ?? []).map(line), comments: c.comments?.() ?? [], approvals: [] } } };
}, { sidebar: false });
const j = () => demo.journey(SLUG), patch = p => j() && demo.patch(SLUG, p);
/* Every picture that can be seen is there */
const pictures = () => all('.jc-live').every(l => l.dataset.state === 'far' || (l.dataset.state === 'shown' && [...l.firstElementChild.contentDocument.images].every(i => i.complete)));

/* Sets a case up from the start. What was there fades first, and the new one comes when its pictures are there */
async function open(which, go) {
  if (LINK && used) return location.replace(`link.html?case=${which}${go ? '&go' : ''}`);   // the page behind a link starts once, so a new one comes instead
  used = true; run++; letGo(); state = ''; fresh = quick = false; wanted = go; tom = other = undefined; const c = CASES[name = which]; post({ text: said = c.first });
  try {
    if (!host.classList.contains('turning')) { host.classList.add('turning'); await pass(150); }
    away(); turn(); mine = true; all('.jc-write textarea').forEach(t => put(t, '')); if (LINK) { localStorage.setItem('journey-canvas/start', '{"did":[],"shut":true}'); await LINK.mount(c); } else demo.reset();
    await until(() => q('#password') || q('.jc-world') && (LINK ? j().screens.map(s => s.id) : Object.keys(c.screens)).every(card));
    if (q('.jc-world')) { copyRules(); await see(c.view, { ms: 0, least: c.least }); await until(pictures, 3000).catch(e => { if (e === STOP) throw e; }); }
    due = clock + 900 + said.length * 30;
    /* Nothing moves by itself for somebody who wants it calm: the case stands at its most telling moment */
    if (still && !wanted) { quick = true; await c.tell().catch(e => { if (e !== PEAK) throw e; }); quick = false; away(); await pass(300); host.classList.remove('turning'); post({ text: said }); return set('done'); }
    host.classList.remove('turning'); fresh = true; if (wanted) tell();
  } catch (e) { fail(e); }
}
async function tell() {
  fresh = false; set('playing'); const c = CASES[name];
  try { await c.tell(); away(); await say(c.last); set('done'); } catch (e) { fail(e); }
}
/* A part of the addon that isn't where the storyboard looks for it: then the visitor has it to themselves a little sooner */
function fail(e) { if (e === STOP) return; console.error(e); quick = false; away(); host.classList.remove('turning'); post({ text: said = CASES[name].last }); set('done'); }
function play() { if (state === 'paused') set('playing'); else if (state === 'playing') return; else if (state) open(name, true); else if (fresh) tell(); else wanted = true; }
function pause() { if (state === 'playing') set('paused'); else wanted = false; }
/* From here on the addon is the visitor's */
let base = 1;
function take() { if (!mine) return; run++; away(); turn(); mine = fresh = false; host.classList.remove('turning'); base = q('.jc-world') ? view().a : 1; post({ text: said = `Your turn. This is the real ${LINK ? 'page behind a link' : 'addon'}.` }); set('yours'); }

/* ---------- What the visitor does in here ---------- */
/* Pressing and typing takes over. Moving the mouse doesn't, and a finger that scrolls the page doesn't either: that only counts when it was a tap */
const busy = () => state === 'playing' || state === 'paused';
function listen(win) {
  const on = (type, act) => win.addEventListener(type, e => { if (e.isTrusted) act(e); }, { capture: true, passive: true });
  on('pointerdown', e => { if (e.pointerType !== 'touch' || !e.isPrimary) take(); else if (busy()) e.stopImmediatePropagation(); });
  on('click', take);
  on('keydown', e => { if (!/^(Tab|Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) take(); });
}
listen(window);
/* A screen that is played is a page of its own */
document.addEventListener('load', e => { if (e.target.matches?.('iframe')) { renew(e.target); if (e.target.closest('.jc-play')) listen(e.target.contentWindow); } }, true);

/* The page around the frame keeps scrolling past the canvas, until somebody has zoomed in there. Then the canvas moves, as long as there is more to see that way */
const near = () => !mine && !!q('.jc-world') && view().a > base * 1.03;
const more = e => { const r = q('.jc-canvas').getBoundingClientRect(), b = all('.jc-card').map(c => c.getBoundingClientRect()); return Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey || (e.deltaY > 0 ? b.some(c => c.bottom > r.bottom - 8) : b.some(c => c.top < r.top + 8)); };
let last = 0, moves = false;
addEventListener('wheel', e => {
  if (!e.isTrusted || !e.target.closest?.('.jc-canvas')) return; if (e.ctrlKey || e.metaKey) return take();
  if (e.timeStamp - last > 200) moves = near() && more(e); last = e.timeStamp; if (!moves) e.stopImmediatePropagation();
}, { capture: true, passive: true });
new MutationObserver(() => host.toggleAttribute('data-close', near())).observe(host, { subtree: true, attributes: true, attributeFilter: ['style'] });

/* ---------- Messages with uses.js ---------- */
addEventListener('message', e => {
  if (e.source !== parent || e.origin !== location.origin) return; const m = e.data ?? {};
  if (m.jc === 'case' && here(m.name)) open(m.name); else if (m.jc === 'play') play(); else if (m.jc === 'pause') pause();
});
open(name, about.has('go') || (parent === window && !still)); if (parent !== window) parent.postMessage({ jc: 'ready', name }, location.origin);
}
