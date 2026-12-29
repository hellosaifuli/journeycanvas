/* The demo window: Journey Canvas open in a Storybook for the snack app Jetsnack.
   Wording, panels and lines follow the real addon (src/page in this repo). Nothing is saved. */
{
const { $, still, wait, esc } = JC;
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#s-${n}"/></svg>`;
const sb = $('sb'), canvas = $('canvas'), wires = $('wires'), marks = $('marks'), panel = $('panel'), tree = $('tree'), player = $('player'), port = $('port');
const hover = matchMedia('(hover: hover)').matches;

/* ---------- What is in this Storybook ---------- */
const TREE = [
  ['Screens', [['Home', ['Default', 'Loading']], ['Search', ['Default']], ['Snack', ['Default']], ['Sold out', ['Default']], ['Cart', ['Default', 'Empty']]]],
  ['Components', [['Button', ['Primary', 'Disabled']], ['Snack card', ['Default', 'Loading']], ['Filter', ['Default', 'Selected']], ['Quantity', ['Default']]]]
];
const CARD = {                                     // the screens that can be on the canvas, and the story each one shows
  home: { name: 'Home', story: 'Home:Default' }, search: { name: 'Search', story: 'Search:Default' }, snack: { name: 'Snack', story: 'Snack:Default' }, cart: { name: 'Cart', story: 'Cart:Default' },
  soldout: { name: 'Sold out', story: 'Sold out:Default' }, loading: { name: 'Home, loading', story: 'Home:Loading', of: 'home' }, empty: { name: 'Cart, empty', story: 'Cart:Empty', of: 'cart' }
};
const LINK = [                                     // hit: where the button is on the picture, in percent
  { id: 'hs', from: 'home', to: 'search', label: 'Search', hit: [40, 91, 19, 9], more: ['Cupcake', 'Glazed donut'] },
  { id: 'sn', from: 'search', to: 'snack', label: 'Glazed donut', hit: [3, 60, 94, 14], more: ['Donuts', 'Desserts'] },
  { id: 'nc', from: 'snack', to: 'cart', label: 'Add to cart', hit: [43, 90, 55, 10], more: ['Back', 'One more'] },
  { id: 'nx', from: 'snack', to: 'soldout' }, { id: 'hl', from: 'home', to: 'loading' }, { id: 'ce', from: 'cart', to: 'empty' }
];
const node = Object.fromEntries(Object.keys(CARD).map(k => [k, $('n-' + k)]));
/* Each screen has its own colour and icon: on the canvas, in the sidebar, and on the line that leads to it */
const HUE = { home: '#ec4f8b', search: '#0e9a94', snack: '#f0701f', cart: '#1f9d6b', soldout: '#e0401c', loading: '#3f7fe8', empty: '#8a56ea' };
const GLYPH = { home: 'home', search: 'search', snack: 'snack', cart: 'cart', soldout: 'alert', loading: 'sync', empty: 'cart' };
Object.entries(node).forEach(([k, n]) => { n.style.setProperty('--c', HUE[k]); n.querySelector('.name').insertAdjacentHTML('afterbegin', `<span class="tile">${ic(GLYPH[k])}</span>`); });
const PART = { Button: '#8a56ea', 'Snack card': '#f0701f', Filter: '#3f7fe8', Quantity: '#b58a00' };
const hueOf = id => { const c = id.split(':')[0]; return PART[c] || HUE[cardOf(id)] || HUE[{ Home: 'home', Search: 'search', Snack: 'snack', Cart: 'cart', 'Sold out': 'soldout' }[c]]; };
const cardOf = story => Object.keys(CARD).find(k => CARD[k].story === story);
const tag = story => (story.match(/Loading|Empty/) || [''])[0].toLowerCase();

const s = { step: 0, out: new Set(), linked: false, planned: false, built: false, building: false, log: [], extras: new Set(), notes: [], active: 0, draft: null, asking: false,
  approved: '', panel: 'add', sel: '', trail: null, labels: Object.fromEntries(LINK.map(l => [l.id, l.label || ''])) };
let fresh = '', count = 0;                         // fresh: the line to draw in on the next render
const on = k => !s.out.has(k) && (k === 'soldout' ? s.planned : CARD[k].of ? s.extras.has(k) : true);
const onCanvas = () => Object.keys(CARD).filter(on);
const links = () => LINK.filter(l => on(l.from) && on(l.to) && (l.id !== 'nc' || s.linked));
const stories = () => TREE.flatMap(([group, comps]) => comps.filter(([c]) => c !== 'Sold out' || s.built).map(([c, list]) => [group, c, list]));
const small = () => innerWidth <= 640;

/* ---------- Lines: the addon's routes (src/page/geometry.ts), right angles with round corners ---------- */
const NAME = 28;                                   // room above a card for its name
/* Layout position plus any drag. Not getBoundingClientRect, which moves while a screen animates in. */
const box = n => { const l = n.offsetLeft + n.dx, t = n.offsetTop + n.dy, w = n.offsetWidth, h = n.offsetHeight; return { l, t, r: l + w, b: t + h, x: l + w / 2, y: t + h / 2 }; };
function rounded(p, radius = 12) {
  p = p.filter((a, i) => !i || Math.hypot(a[0] - p[i - 1][0], a[1] - p[i - 1][1]) > .5); let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], m = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(radius, m / 2, n / 2);
    d += `L${b[0] + (a[0] - b[0]) / m * r},${b[1] + (a[1] - b[1]) / m * r}Q${b} ${b[0] + (c[0] - b[0]) / n * r},${b[1] + (c[1] - b[1]) / n * r}`;
  }
  return `${d}L${p.at(-1)}`;
}
function route(a, b) {
  const p = [a.r, a.y], q = [b.l, b.y], gap = q[0] - p[0], top = b.t - NAME;
  if (gap >= 24) {                                 // the next screen is to the right
    if (Math.abs(p[1] - q[1]) < 1) return { d: rounded([p, q]), end: q, label: [(p[0] + q[0]) / 2, q[1]] };
    const x = (p[0] + q[0]) / 2; return { d: rounded([p, [x, p[1]], [x, q[1]], q]), end: q, label: [x, (p[1] + q[1]) / 2] };
  }
  if (top - a.b > 12 && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 30) {   // right below: straight down into it
    const y = (a.b + top) / 2; return { d: rounded([[a.x, a.b], [a.x, y], [b.x, y], [b.x, top]]), end: [b.x, top], down: true, label: [b.x, y] };
  }
  const y = top - a.b > 12 ? (a.b + top) / 2 : Math.max(a.b, b.b) + 22;    // going back: through the gap between the rows
  return { d: rounded([p, [p[0] + 15, p[1]], [p[0] + 15, y], [q[0] - 16, y], [q[0] - 16, q[1]], q]), end: q, label: [(p[0] + q[0]) / 2, y] };
}
function draw() {
  const at = {};
  wires.innerHTML = links().filter(l => !(small() && l.id === 'hl')).map(l => {
    const r = route(box(node[l.from]), box(node[l.to])); at[l.id] = r.label;
    return `<path data-w="${l.id}" style="--c:${HUE[l.to]}" d="${r.d}"/><path class="tip-end" style="--c:${HUE[l.to]}" d="${r.down ? 'M-5-7L0 0 5-7' : 'M-7-5L0 0-7 5'}" transform="translate(${r.end})"/>`;
  }).join('');
  const w = fresh && wires.querySelector(`[data-w=${fresh}]`);
  if (w) { w.style.setProperty('--len', w.getTotalLength()); w.classList.add('draw'); fresh = ''; }
  for (const m of marks.children) {
    if (m.dataset.k) { const b = box(node[m.dataset.k]); m.style.translate = `${b.l + (b.r - b.l) * m.dataset.x / 100}px ${b.t + (b.b - b.t) * m.dataset.y / 100}px`; }
    else if (at[m.dataset.v]) m.style.translate = `${at[m.dataset.v][0]}px ${at[m.dataset.v][1]}px`;
  }
  port.style.translate = `${start()[0]}px ${start()[1]}px`;
}

/* ---------- What the addon works out by itself ---------- */
function gaps() {
  const shown = onCanvas(), all = links(), out = [];
  if (on('soldout') && !s.built) out.push({ k: 'soldout', kind: 'missing' });
  if (shown.length > 1) shown.filter(k => !all.some(l => l.from === k || l.to === k)).forEach(k => out.push({ k, kind: 'loose' }));
  for (const k of ['loading', 'empty']) if (on(CARD[k].of) && !s.extras.has(k)) out.push({ k, kind: 'unused' });
  return out;
}
const open = () => s.notes.filter(n => !n.done).length;
/* An approval remembers the journey as it was, so a later change shows as out of date */
const print = () => JSON.stringify([onCanvas(), links().map(l => [l.id, s.labels[l.id]]), s.built]);
const status = () => !s.approved ? '' : s.approved === print() ? 'yes' : 'stale';

/* ---------- The bar ---------- */
function bar() {
  const b = (name, icon, text, n = 0, cls = '') => `<button type="button" class="b ${cls}" data-do="panel" data-v="${name}" aria-pressed="${s.panel === name}" title="${text}"><span class="tile">${ic(icon)}</span><span class="t">${text}</span>${n ? `<span class="count">${n}</span>` : ''}</button>`;
  const st = status(), html = `<div class="top-in"><button type="button" class="b switch" data-do="journeys" aria-haspopup="dialog"><span>Order a snack</span>${ic('down')}</button>`
    + b('add', 'add', 'Add screens') + b('fix', 'alert', 'Missing', gaps().length) + b('comments', 'comment', 'Comments', open()) + b('approval', 'passed', st === 'yes' ? 'Approved' : st ? 'Out of date' : 'Approval', 0, st) + b('agents', 'bolt', 'AI agents')
    + (s.trail ? '' : `<button type="button" class="b go" id="play" data-do="play" title="Play">${ic('play')}<span class="t">Play</span></button>`) + '</div>';
  swap($('bar'), html);
}
/* Put new content in a box only when it changed, and keep the keyboard where it was */
function swap(el, html, after) {
  if (el.html === html) return; el.html = html;
  const a = document.activeElement, had = el.contains(a), key = had && [a.dataset.do, a.dataset.v, a.id].join(), pos = had && a.selectionStart, top = el.querySelector('.panel-body')?.scrollTop;
  el.innerHTML = html; if (top) el.querySelector('.panel-body').scrollTop = top;
  if (had) { const f = [...el.querySelectorAll('button,input,textarea')].find(x => [x.dataset.do, x.dataset.v, x.id].join() === key) || after?.() || $('next'); f.focus({ preventScroll: true }); if (pos != null && f.setSelectionRange) f.setSelectionRange(pos, pos); }
}

/* ---------- Side panels ---------- */
const b = (act, v, text, kind = 'edge') => `<button type="button" class="b ${kind}" data-do="${act}" data-v="${v}">${text}</button>`;
const who = (by, at) => `<p class="who"><b>${esc(by)}</b><time>${at}</time></p>`;
const write = (id, label, send, small) => `<form class="write${small ? ' small' : ''}" data-send="${id}"><textarea id="w-${id}" rows="${small ? 1 : 3}" maxlength="140" placeholder="${label}" aria-label="${label}"></textarea><div class="acts"><button type="submit" class="b solid">${send}</button>${small ? '' : b('cancel', '', 'Cancel', '')}</div></form>`;
const PANEL = {
  add: ['Add screens', () => `<label class="search">${ic('search')}<input id="p-find" type="search" placeholder="Find a story" aria-label="Find a story" autocomplete="off"></label><p class="hint">Press a story to add it, or drag it onto the canvas.</p>`
    + stories().map(([group, comp, list]) => `<section class="group" data-t="${group} ${comp}"><h3><small>${group}</small>${comp}</h3>${list.map(st => { const id = `${comp}:${st}`, k = cardOf(id), t = tag(st);
      return `<button type="button" class="pick tagged" style="--c:${hueOf(id)}" data-do="story" data-v="${id}"><span class="tile">${ic(k ? GLYPH[k] : 'component')}</span>${st}${t ? `<i>${t}</i>` : ''}${k && on(k) ? '<em>Added</em>' : ''}</button>`; }).join('')}</section>`).join('') + '<p class="nothing" id="p-none" hidden>No story matches that name.</p>'],
  fix: ['What’s missing', () => {
    const g = gaps(), screens = g.filter(x => x.kind !== 'unused'), states = g.filter(x => x.kind === 'unused');
    if (!onCanvas().length) return '<p class="hint">Add a few screens first. Then this list shows what the journey is missing.</p>';
    if (!g.length) return `<div class="done">${ic('passed')}<b>Nothing is missing</b><p>Every screen is built and connected.</p></div>`;
    return (screens.length ? `<section class="group"><h3>Screens</h3>${screens.map(x => `<div class="item"><p><b>${CARD[x.k].name}</b> ${x.kind === 'missing' ? 'isn’t built yet.' : 'isn’t connected to anything.'}</p>${x.kind === 'missing' && s.building ? `<p class="busy">Your agent is working on this</p><ul class="log">${s.log.map(t => `<li>${t}</li>`).join('')}</ul>` : `<div class="acts">${b('show', x.k, 'Show')}</div>`}</div>`).join('')}</section>` : '')
      + (states.length ? `<section class="group"><h3>States people can end up in</h3>${states.map(x => `<div class="item"><button type="button" class="link" data-do="show" data-v="${CARD[x.k].of}">${CARD[CARD[x.k].of].name}</button><div class="state"><span>${CARD[x.k].story.split(':')[1]}<small>has a story, but isn’t in this journey</small></span>${b('extra', x.k, 'Add it')}</div></div>`).join('')}</section>` : '');
  }],
  comments: ['Comments', () => (s.draft ? `<div class="thread-card" data-on><p class="who"><b>${CARD[s.draft.k].name}</b></p>${write('new', 'What should change here?', 'Comment')}</div>` : '')
    + s.notes.filter(n => !n.done).map(thread).join('') + (!open() && !s.draft ? `<p class="hint">${s.notes.length ? 'Every comment is resolved.' : 'No comments yet.'}</p>` : '')
    + (s.draft ? '' : `<div class="ending">${b('ask', '', 'Comment on a screen')}<p class="hint">In the addon you’re signed with your name from git.</p></div>`) + s.notes.filter(n => n.done).map(thread).join('')],
  approval: ['Approval', () => {
    const st = status(), miss = gaps().filter(x => x.kind === 'missing').length, left = [miss && '1 screen isn’t built', open() && `${open()} comment${open() > 1 ? 's are' : ' is'} open`].filter(Boolean).join(' and ');
    return `<p class="hint">An approval covers the screens and connections as they are right now. If the code behind a screen changes later, it shows here as out of date.</p>`
      + (st ? `<div class="signed">${who('You', 'just now')}${st === 'yes' ? `<p class="yes-line">${ic('check')}Approved, and nothing has changed since</p>` : '<p class="warn">Out of date</p><p>The journey changed after you approved it.</p>'}<div class="acts">${b('takeback', '', 'Take back approval', '')}</div></div>` : '<p class="hint">Nobody has approved this journey yet.</p>')
      + (st === 'yes' ? '' : `<div class="ending">${left ? `<p class="warn">${left}.</p>` : ''}${b('approve', '', st ? 'Approve again' : 'Approve this journey', 'go')}<p class="hint">Signed as you. It’s saved in the journey file, next to your code.</p></div>`);
  }],
  agents: ['AI agents', () => `<p class="hint">Connect the AI agent you already use. It can draft journeys, find missing screens and work through comments. It can’t approve.</p><section class="group"><h3>Then ask it</h3>
    <div class="item"><p>Which screens are missing from this journey?</p><div class="acts">${b('try', 'fix', 'Try it')}</div></div><div class="item"><p>Build the missing screen, then put it on the canvas.</p><div class="acts">${b('try', 'build', 'Try it')}</div></div></section>`]
};
function thread(n) {
  return `<article class="thread-card" ${n.id === s.active ? 'data-on' : ''} ${n.done ? 'data-done' : ''}><button type="button" class="where" data-do="note" data-v="${n.id}"><span class="num">${n.done ? ic('check') : n.id}</span>${CARD[n.k].name}</button>${who(n.by, n.at)}<p>${esc(n.text)}</p>`
    + n.replies.map(r => `<div class="reply">${who(r.by, r.at)}<p>${esc(r.text)}</p></div>`).join('')
    + (n.done ? `<p class="hint">Resolved by You, just now</p><div class="acts">${b('reopen', n.id, 'Open again')}</div>` : write(n.id, 'Reply', 'Reply', true) + `<div class="acts">${b('resolve', n.id, 'Resolve', '')}${b('remove', n.id, 'Delete', '')}</div>`) + '</article>';
}
function side() {
  const p = PANEL[s.panel]; panel.hidden = !p;
  swap(panel, p ? `<div class="panel-in"><div class="panel-top"><h2>${p[0]}</h2><button type="button" class="b icon" data-do="panel" data-v="${s.panel}" aria-label="Close this panel">${ic('close')}</button></div><div class="panel-body">${p[1]()}</div></div>` : '', () => $('w-new') || panel.querySelector('.panel-top button'));
}
function findStory(q) {
  let any = 0;
  panel.querySelectorAll('.group').forEach(g => { let n = 0; g.querySelectorAll('.pick').forEach(p => { const is = match(q, `${g.dataset.t} ${p.dataset.v}`); p.hidden = !is; n += is; }); g.hidden = !n; any += n; });
  $('p-none').hidden = !!any;
}

/* ---------- Storybook's sidebar ---------- */
let cur = 'Screens', used = '', shut = new Set();   // cur: the row the keyboard is on. used: a part the agent is using now
const opened = new Set(['Screens', 'Components', 'Home', 'Cart']);
const match = (q, text) => q.toLowerCase().split(/\s+/).every(w => text.toLowerCase().includes(w));
function rows() {
  const q = $('find').value.trim(), out = [], is = id => q ? !shut.has(id) : opened.has(id);
  for (const [g] of TREE) {
    const comps = stories().filter(x => x[0] === g).map(([, c, list]) => [c, q ? list.filter(st => match(q, `${g} ${c} ${st}`)) : list]).filter(x => x[1].length);
    if (!comps.length) continue; out.push({ id: g, level: 1, open: is(g), text: g });
    if (is(g)) for (const [c, list] of comps) { out.push({ id: c, level: 2, open: is(c), text: c, up: g }); if (is(c)) list.forEach(st => out.push({ id: `${c}:${st}`, level: 3, text: st, up: c })); }
  }
  return out;
}
function side2() {
  const list = rows(), at = document.activeElement?.closest?.('.row'); if (!list.some(r => r.id === cur)) cur = list[0]?.id;
  const html = list.map(r => `<div class="row${r.id === used ? ' used' : ''}" role="treeitem" ${r.level > 1 ? `style="--c:${hueOf(r.id)}"` : ''} data-id="${r.id}" aria-level="${r.level}" ${r.level < 3 ? `aria-expanded="${r.open}"` : ''} aria-selected="${r.id === s.sel}" tabindex="${r.id === cur ? 0 : -1}">${r.level < 3 ? ic('right').replace('"ic"', '"ic turn"') : ''}${r.level > 1 ? `<span class="${r.level === 2 ? 'tile kind' : 'kind'}">${ic(r.level === 2 ? 'component' : 'story')}</span>` : ''}<span>${r.text}</span></div>`).join('') || '<p class="nothing"><b>No components found</b>Find components by name or path.</p>';
  if (tree.html === html) return; tree.html = html; const y = tree.scrollTop; tree.innerHTML = html; tree.scrollTop = y; if (at) rowOf(cur)?.focus({ preventScroll: true });
}
const rowOf = id => [...tree.children].find(r => r.dataset.id === id);
function toggle(id, want) { const q = $('find').value.trim(), set = q ? shut : opened, is = q ? !shut.has(id) : opened.has(id); if (want === is) return; set.has(id) ? set.delete(id) : set.add(id); side2(); }
const press = id => { cur = id; if (id.includes(':')) pick(id); else { toggle(id); rowOf(id)?.focus({ preventScroll: true }); } };
tree.addEventListener('click', e => { const r = e.target.closest('.row'); if (r && !dropped) press(r.dataset.id); });
tree.addEventListener('keydown', e => {
  const list = rows(), i = list.findIndex(r => r.id === cur), r = list[i]; if (!r || e.metaKey || e.ctrlKey || e.altKey) return;
  const to = x => { if (!x) return; cur = x.id; side2(); const el = rowOf(cur); el.focus({ preventScroll: true }); if (el.offsetTop < tree.scrollTop + 4 || el.offsetTop + el.offsetHeight > tree.scrollTop + tree.clientHeight) tree.scrollTop = el.offsetTop - tree.clientHeight / 2; };
  const keys = { ArrowDown: () => to(list[i + 1]), ArrowUp: () => to(list[i - 1]), Home: () => to(list[0]), End: () => to(list.at(-1)), Enter: () => press(r.id), ' ': () => press(r.id),
    ArrowRight: () => r.level < 3 && (r.open ? to(list[i + 1]) : toggle(r.id, true)), ArrowLeft: () => r.open ? toggle(r.id, false) : to(list.find(x => x.id === r.up)) };
  if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
});
tree.addEventListener('scroll', () => tree.scrollLeft = 0);
$('find').addEventListener('input', () => { shut = new Set(); side2(); });
$('find').addEventListener('keydown', e => { if (e.key === 'Escape' && $('find').value) { e.stopPropagation(); $('find').value = ''; side2(); } if (e.key === 'ArrowDown') { e.preventDefault(); rowOf(cur)?.focus({ preventScroll: true }); } });

/* On a phone the sidebar is a sheet */
function sheet(is) {
  if (sb.classList.contains('menu-open') === is) return;
  sb.classList.toggle('menu-open', is); $('menu').setAttribute('aria-expanded', is); for (const id of ['bar', 'view', 'panel', 'menu']) $(id).inert = is;
  (is ? $('side-close') : $('menu')).focus({ preventScroll: true });
  const top = sb.getBoundingClientRect().bottom - $('side').offsetHeight; if (is && top < 140) scrollBy({ top: top - 140, behavior: still ? 'auto' : 'smooth' });
}
$('menu').onclick = () => sheet(true); $('side-close').onclick = () => sheet(false);
sb.addEventListener('click', e => { if (e.target === sb) sheet(false); });
$('side').addEventListener('keydown', e => { if (e.key === 'Escape') sheet(false); });
matchMedia('(max-width:860px)').addEventListener('change', e => { if (!e.matches) sheet(false); });

/* A story was pressed, or dropped on the canvas */
function pick(id, dropping) {
  const k = cardOf(id); if (s.trail) stopPlay(); sheet(false);
  if (!k) { s.sel = id; render(); return toast(`${id.split(':')[0]} is one part of a screen. Pick a whole screen for the canvas.`); }
  if (s.out.has(k)) { s.sel = id; side2(); return dropping ? JC.land(k) : JC.send(k); }
  if (!on(k)) return extra(k);
  show(k);
}
function extra(k) { const l = LINK.find(x => x.to === k); s.extras.add(k); s.sel = CARD[k].story; fresh = l.id; render(); pulse(k, 'land'); reveal(node[k]); }
function show(k) { s.sel = CARD[k].story; opened.add(s.sel.split(':')[0]); render(); pulse(k, 'flash'); reveal(node[k]); }
const pulse = (k, c) => { const n = node[k]; n.classList.remove(c); void n.offsetWidth; n.classList.add(c); setTimeout(() => n.classList.remove(c), 750); };
/* Only when the thing that changed is off screen, as it can be on a phone */
function reveal(el) { const r = el.getBoundingClientRect(); if (r.top < 130 || r.bottom > innerHeight - 8) scrollTo({ top: scrollY + r.top - Math.max(140, (innerHeight - r.height) / 2), behavior: still ? 'auto' : 'smooth' }); }
/* The first press brings the whole window into view, so nothing lands below the fold */
function front() { const y = document.querySelector('.steps').getBoundingClientRect().top; if (y > 120 && canvas.getBoundingClientRect().bottom > innerHeight) scrollBy({ top: y - 68, behavior: still ? 'auto' : 'smooth' }); }
const stacked = () => innerWidth < 1180;
let dropped = false;
sb.addEventListener('pointerdown', e => {
  const r = e.target.closest('.row[aria-level="3"],.pick'); if (!r || e.pointerType !== 'mouse' || e.button) return;
  const id = r.dataset.id || r.dataset.v, x0 = e.clientX, y0 = e.clientY; let g = null, over = false;
  const move = v => {
    if (!g && Math.hypot(v.clientX - x0, v.clientY - y0) < 6) return;
    if (!g) { g = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'carry', innerHTML: `${ic('wand')}${id.replace(':', ', ')}` })); if (s.trail) stopPlay(); }
    g.style.translate = `${v.clientX}px ${v.clientY}px`; const c = canvas.getBoundingClientRect(); over = v.clientX > c.left && v.clientX < c.right && v.clientY > c.top && v.clientY < c.bottom; $('view').classList.toggle('hot', over); getSelection()?.removeAllRanges();
  };
  const up = v => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); $('view').classList.remove('hot'); if (!g) return; g.remove();
    dropped = true; setTimeout(() => dropped = false); if (over && v.type === 'pointerup') pick(id, true);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

/* ---------- Everything on screen, from the state ---------- */
function render() {
  Object.entries(node).forEach(([k, n]) => { n.classList.toggle('out', s.out.has(k)); n.hidden = !on(k) && !s.out.has(k); n.setAttribute('aria-pressed', !!s.sel && CARD[k].story === s.sel); });
  node.soldout.classList.toggle('missing', !s.built && !s.building); node.soldout.classList.toggle('building', s.building);
  node.soldout.setAttribute('aria-label', s.built ? 'Sold out: a message and a button to see similar snacks' : 'Sold out: not built yet');
  $('start').hidden = onCanvas().length > 0; port.hidden = s.linked || !on('snack') || !on('cart') || s.asking;
  canvas.classList.toggle('asking', s.asking); $('tip').hidden = !s.asking; $('tools').hidden = s.asking || !!s.trail; $('commenting').setAttribute('aria-pressed', s.asking); canvas.inert = !!s.trail;
  const html = links().filter(l => s.labels[l.id]).map(l => `<button type="button" class="pill" style="--c:${HUE[l.to]}" data-do="label" data-v="${l.id}" aria-label="${CARD[l.from].name} to ${CARD[l.to].name}: ${esc(s.labels[l.id])}">${esc(s.labels[l.id])}</button>`).join('')
    + s.notes.filter(n => !n.done).map(n => `<button type="button" class="pin" data-do="note" data-v="${n.id}" data-k="${n.k}" data-x="${n.x}" data-y="${n.y}" ${n.id === s.active ? 'data-on' : ''} aria-label="Comment ${n.id} on ${CARD[n.k].name}">${n.id}</button>`).join('')
    + (s.draft ? `<span class="pin fresh" data-k="${s.draft.k}" data-x="${s.draft.x}" data-y="${s.draft.y}"></span>` : '');
  swap(marks, html); bar(); side(); side2(); draw(); guide();
  document.querySelectorAll('[data-step]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.step === s.step)));
}

/* ---------- What to do next. This speaks for the page, not for the addon ---------- */
function guide() {
  const last = s.trail?.at(-1), way = last && links().find(l => l.from === last && s.labels[l.id]);
  const [say, label, act] = s.trail ? [way ? `Press ${s.labels[way.id]} on the screen to move on.` : !s.linked && last === 'snack' ? 'This path stops at Snack. Nothing connects it to Cart yet.' : 'That’s the whole path, as a user would walk it.', 'Back to the canvas', stopPlay]
    : s.step === 0 ? s.out.size ? ['Single screens. Nothing shows how they join up.', 'Put them on the canvas', () => { front(); JC.placeAll(); }]
      : s.linked ? ['Four screens, one journey. It’s saved as a file in your repo.', 'Next: check it', () => go(1)]
      : [hover ? 'You’re holding the line. Touch Cart with it.' : 'Press the dot on Snack to connect it to Cart.', 'Connect it for me', link]
    : s.step === 1 ? s.building ? ['Your agent is building it from parts you already have.', 'Building it', null]
      : s.built ? ['Found and fixed before anyone tested it.', 'Next: get it approved', () => go(2)] : ['A snack can sell out, but nobody has built that screen.', 'Let your agent build it', build]
    : status() === 'yes' ? ['Signed off. Everyone can see what was agreed.', 'Start again', reset]
      : s.panel === 'approval' ? ['Now you’re the client. Happy with the journey?', 'Approve it for me', approve] : ['Now you’re the client. Press any screen to comment on it.', 'Review and approve', () => { s.panel = 'approval'; s.asking = false; s.draft = null; render(); if (stacked()) reveal(panel); }];
  if ($('say').textContent !== say) $('say').textContent = say;
  $('next').textContent = label; $('next').setAttribute('aria-disabled', !act); $('next').onclick = act && (() => act());
}

/* ---------- Hold the red line: it follows the mouse until it touches Cart ---------- */
const hold = $('hold'), rope = $('rope'), knob = $('knob');
let grip = null;
const canHold = () => !s.linked && !s.out.size && !s.trail && !s.asking && !pop;
const start = () => { const n = box(node.snack); return [n.r, n.y]; };
function aim(e) {
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = box(node.cart), a = start();
  if (!grip) { grip = { x: a[0], y: a[1], vx: 0, vy: 0 }; requestAnimationFrame(swing); }
  Object.assign(grip, { tx: x, ty: y, free: false });
  if (x > c.l - 10 && x < c.r + 6 && y > c.t - 8 && y < c.b + 8) link();
}
function swing() {
  if (!grip) return;
  const a = start(); if (grip.free) { grip.tx = a[0]; grip.ty = a[1]; }
  grip.vx = (grip.vx + (grip.tx - grip.x) * .2) * .68; grip.vy = (grip.vy + (grip.ty - grip.y) * .2) * .68; grip.x += grip.vx; grip.y += grip.vy;
  const d = Math.hypot(grip.x - a[0], grip.y - a[1]); if (grip.free && d < 3) return letGo();
  hold.classList.add('on'); canvas.classList.add('holding');
  rope.setAttribute('d', `M${a}Q${(a[0] + grip.x) / 2},${(a[1] + grip.y) / 2 + Math.max(0, 90 - d * .35)} ${grip.x},${grip.y}`); knob.setAttribute('cx', grip.x); knob.setAttribute('cy', grip.y);
  requestAnimationFrame(swing);
}
function letGo() { grip = null; hold.classList.remove('on'); canvas.classList.remove('holding'); }
function link() {
  if (s.linked) return;
  letGo(); s.linked = true; fresh = 'nc'; render(); pulse('cart', 'land');
  if (!still) { const me = running; setTimeout(() => { if (me === running && s.linked && !s.trail) run(); }, 700); }   // the reward: watch it run
}
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons && canHold()) aim(e); });
canvas.addEventListener('pointerleave', e => { if (grip && e.pointerType === 'mouse') grip.free = true; });
port.addEventListener('pointerdown', e => {                                // touch, and people who press and drag
  if (!canHold()) return;
  const x0 = e.clientX, y0 = e.clientY; port.setPointerCapture(e.pointerId); port.pulled = false;
  const move = v => { if (Math.hypot(v.clientX - x0, v.clientY - y0) > 8) port.pulled = true; if (port.pulled && canHold()) aim(v); };
  const up = () => { port.removeEventListener('pointermove', move); if (grip) grip.free = true; };
  port.addEventListener('pointermove', move); port.addEventListener('pointerup', up, { once: true }); port.addEventListener('pointercancel', up, { once: true });
});
port.onclick = () => { if (port.pulled) { port.pulled = false; return; } link(); };

/* A dot travels the line, and each screen it reaches gets pressed */
let running = 0;
const token = $('token');
function stop() { running++; token.hidden = true; Object.values(node).forEach(n => n.classList.remove('live')); }
const travel = (key, me) => new Promise(done => {
  let t0; const tick = t => {
    const w = wires.querySelector(`[data-w=${key}]`); if (me !== running || !w) return done();
    t0 ??= t; const k = Math.min((t - t0) / 560, 1), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2, p = w.getPointAtLength(w.getTotalLength() * e); token.style.translate = `${p.x}px ${p.y}px`; token.hidden = false;
    k < 1 ? requestAnimationFrame(tick) : (token.hidden = true, done());
  }; requestAnimationFrame(tick);
});
async function run() {
  stop(); const me = running;
  for (const [k, key] of [['home'], ['search', 'hs'], ['snack', 'sn'], ['cart', 'nc']]) {
    if (key) await travel(key, me); if (me !== running) return;
    node[k].classList.add('live'); await wait(420); if (me !== running) return; node[k].classList.remove('live');
  }
}

/* ---------- The agent builds the missing screen ---------- */
let job = 0;
async function build() {
  if (s.building || s.built) return; stop(); const me = ++job;
  if (still) { s.built = true; answer(); return render(); }
  Object.assign(s, { building: true, log: [], panel: 'fix' }); node.soldout.style.setProperty('--cut', '100%'); render(); pulse('soldout', 'land'); reveal(node.soldout);
  for (const [text, part, cut] of [['Reading the Snack screen', 'Snack', 55], ['Using your Snack card', 'Snack card', 30], ['Adding your Button', 'Button', 0]]) {
    await wait(350); if (me !== job) return;
    s.log.push(text); used = part; node.soldout.style.setProperty('--cut', cut + '%'); side(); side2();
    await wait(520); if (me !== job) return;
  }
  used = ''; s.building = false; s.built = true; opened.add('Sold out'); answer(); render(); pulse('soldout', 'land');
}
function endBuild() { job++; s.building = false; used = ''; }
/* Tom asks when the journey is checked. Ana answers once the screen is there. */
function ask() { if (!s.notes.length) s.notes.push({ id: ++count, k: 'snack', x: 72, y: 86, by: 'Tom, client', at: '1 d ago', text: 'What happens if it’s sold out?', replies: [] }); }
function answer() { const n = s.notes.find(x => x.id === 1); if (n && !n.replies.length) n.replies.push({ by: 'Ana, designer', at: 'just now', text: 'I’ve added a screen for that, under Snack.' }); }

/* ---------- Comments ---------- */
function pin(k, x, y) { s.draft = { k, x, y }; s.asking = false; s.active = 0; s.panel = 'comments'; render(); $('w-new').focus({ preventScroll: true }); if (stacked()) reveal(panel); }
sb.addEventListener('submit', e => {
  const f = e.target.closest('[data-send]'); if (!f) return; e.preventDefault();
  const box = f.querySelector('textarea'), text = box.value.trim(); if (!text) return box.focus();
  if (f.dataset.send === 'new') { s.notes.push({ id: ++count, ...s.draft, by: 'You', at: 'just now', text, replies: [] }); s.draft = null; s.active = count; }
  else s.notes.find(n => n.id === +f.dataset.send).replies.push({ by: 'You', at: 'just now', text });
  render(); panel.querySelector('[data-on]')?.scrollIntoView?.({ block: 'nearest' });
});
sb.addEventListener('keydown', e => {
  if (e.target.matches('textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
  else if (e.key === 'Escape') { if (s.draft) act.cancel(); else if (s.asking) act.ask(); else if (s.trail) stopPlay(); }
});
Object.entries(node).forEach(([k, n]) => {
  n.addEventListener('click', e => { if (n.moved) return; const r = n.getBoundingClientRect(); if (s.asking) pin(k, (e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100); else select(k); });
  n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (s.asking) pin(k, 70, 40); else select(k); } });
});
function select(k) { s.sel = k && s.sel !== CARD[k].story ? CARD[k].story : ''; if (s.sel) opened.add(s.sel.split(':')[0]); render(); }
canvas.addEventListener('click', e => { if (e.target === canvas && s.sel) select(''); });

function approve() {
  s.approved = print(); s.panel = 'approval'; s.asking = false; s.draft = null; render(); if (still) return;
  const slam = $('slam'), win = document.querySelector('.win'); slam.hidden = false; slam.onanimationend = () => { slam.hidden = true; };
  reveal(slam); win.classList.add('thud'); setTimeout(() => win.classList.remove('thud'), 700);
}

/* ---------- Play mode: walk through the screens one at a time ---------- */
function play(at = 'home') { stop(); closePop(); endBuild(); JC.force(); Object.assign(s, { trail: [at], asking: false, draft: null, panel: s.panel === 'add' ? null : s.panel }); screen(); player.focus({ preventScroll: true }); fit(); }
/* The whole player on screen, its buttons included: the bar goes right under the guide row */
function fit() {
  const row = document.querySelector('.now'), css = getComputedStyle(row), edge = css.position === 'sticky' ? parseFloat(css.top) + row.offsetHeight : 62, y = $('bar').getBoundingClientRect().top - edge;
  if (y < 0 || player.getBoundingClientRect().bottom > innerHeight) scrollBy({ top: y, behavior: still ? 'auto' : 'smooth' });
}
function stopPlay() { if (!s.trail) return; const had = sb.contains(document.activeElement); s.trail = null; s.panel ??= s.step === 0 ? 'add' : s.step === 1 ? 'fix' : 'comments'; screen(); if (had) $('play').focus({ preventScroll: true }); }
function screen() {
  render(); player.hidden = !s.trail; if (!s.trail) { player.innerHTML = ''; return; }
  const k = s.trail.at(-1), out = links().filter(l => l.from === k), none = k === 'soldout' && !s.built;
  player.innerHTML = `<div class="play-top"><button type="button" class="b" data-do="back" ${s.trail.length < 2 ? 'disabled' : ''}>${ic('back')}Back</button><ol class="trail" aria-label="Screens so far">${s.trail.slice(small() ? -2 : -4).map((t, i, a) => `<li ${i === a.length - 1 ? 'aria-current="step"' : ''}>${CARD[t].name}</li>`).join('')}</ol><button type="button" class="b icon" data-do="stop" aria-label="Stop playing">${ic('close')}</button></div>`
    + `<div class="stage"><div class="device">${none ? '<div class="gap"><span class="tag">Not built yet</span><b>Sold out</b><p>A snack can sell out, but there’s no screen for it.</p></div>' : `<img src="${node[k].querySelector('img').getAttribute('src')}" width="468" height="832" alt="${node[k].getAttribute('aria-label')}" draggable="false">`}${out.filter(l => l.hit).map(l => `<button type="button" class="hit" data-do="exit" data-v="${l.to}" tabindex="-1" aria-hidden="true" style="left:${l.hit[0]}%;top:${l.hit[1]}%;width:${l.hit[2]}%;height:${l.hit[3]}%"></button>`).join('')}</div></div>`
    + `<div class="exits">${out.length ? `<span>${out.length > 1 ? 'Go to' : 'Next'}</span>${out.map(l => `<button type="button" class="exit" data-do="exit" data-v="${l.to}"><b>${CARD[l.to].name}</b>${s.labels[l.id] ? `<small>${esc(s.labels[l.id])}</small>` : ''}</button>`).join('')}` : `<span>This path ends here.</span>${b('again', '', 'Play again')}${b('review', '', 'Review and approve', 'go')}`}</div>`;
}
player.addEventListener('click', e => { if (e.target.closest('.device') && !e.target.closest('.hit')) { const x = player.querySelector('.exits'); x.classList.remove('nudge'); void x.offsetWidth; x.classList.add('nudge'); } });
player.addEventListener('keydown', e => { const x = player.querySelectorAll('.exit'); if (e.key === 'ArrowLeft' && s.trail.length > 1) act.back(); else if (e.key === 'ArrowRight' && x.length === 1) x[0].click(); });

/* ---------- Small pop-ups: the list of journeys, and the words on a line ---------- */
let pop = null;
function closePop(save) { if (!pop) return; const p = pop; pop = null; if (save) p.save?.(); const had = p.el.contains(document.activeElement); p.el.remove(); if (had) p.from?.isConnected ? p.from.focus({ preventScroll: true }) : $('next').focus({ preventScroll: true }); }
function openPop(from, label, html, save) {
  const el = Object.assign(document.createElement('div'), { className: 'popup', innerHTML: html }); el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label); sb.append(el); pop = { el, from, save };
  const h = sb.getBoundingClientRect(), r = from.getBoundingClientRect(); el.style.left = Math.max(8, Math.min(r.left - h.left - (save ? 90 : 0), h.width - el.offsetWidth - 8)) + 'px'; el.style.top = r.bottom - h.top + 8 + 'px';
  (el.querySelector('input') || el.querySelector('button')).focus({ preventScroll: true }); el.querySelector('input')?.select();
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); } });
}
document.addEventListener('pointerdown', e => { if (pop && !pop.el.contains(e.target) && !pop.from.contains(e.target)) closePop(true); }, true);
function relabel(id, from) {
  const l = LINK.find(x => x.id === id), was = s.labels[id], set = t => { if (t.trim()) s.labels[id] = t.trim(); closePop(); render(); marks.querySelector(`[data-v="${id}"]`)?.focus({ preventScroll: true }); };
  openPop(from, 'Edit connection', `<h3>What moves people from ${CARD[l.from].name} to ${CARD[l.to].name}?</h3><form><input maxlength="24" value="${esc(was)}" aria-label="What moves people on"></form><span class="hint">Buttons on ${CARD[l.from].name}</span><div class="chips">${[l.label, ...l.more].filter(t => t !== was).map(t => `<button type="button" class="b">${t}</button>`).join('')}</div>`,
    () => { const t = pop?.el || document.querySelector('.popup'), v = t?.querySelector('input').value.trim(); if (v && v !== was) { s.labels[id] = v; setTimeout(render); } });
  pop.el.querySelector('form').onsubmit = e => { e.preventDefault(); set(pop.el.querySelector('input').value); }; pop.el.querySelectorAll('.chips .b').forEach(c => c.onclick = () => set(c.textContent));
}
let gone; const toast = t => { $('toast').textContent = t; clearTimeout(gone); gone = setTimeout(() => $('toast').textContent = '', 5000); };

/* ---------- What each button inside the window does ---------- */
const act = {
  panel(v) { s.panel = s.panel === v ? null : v; s.draft = null; if (v !== 'comments') s.asking = false; render(); if (s.panel && stacked()) reveal(panel); },
  journeys(v, el) { if (pop) return closePop(); openPop(el, 'Journeys', `<button type="button" class="pick"><b>Order a snack</b><em>${onCanvas().length} screen${onCanvas().length === 1 ? '' : 's'}</em></button><p class="hint">Each journey is a file in your repo. This one is order-a-snack.journey.json.</p>`); pop.el.querySelector('.pick').onclick = () => closePop(); },
  play: () => play(), stop: stopPlay, back() { s.trail.pop(); screen(); player.focus({ preventScroll: true }); }, exit(v) { s.trail.push(v); screen(); player.focus({ preventScroll: true }); },
  again() { s.trail = ['home']; screen(); player.focus({ preventScroll: true }); }, review() { stopPlay(); go(2); s.panel = 'approval'; s.asking = false; render(); $('next').focus({ preventScroll: true }); },
  story(v) { if (!dropped) pick(v); }, extra, show,
  label(v, el) { if (pop) return closePop(true); letGo(); relabel(v, el); },
  note(v) { const n = s.notes.find(x => x.id === +v); if (s.trail) stopPlay(); s.active = n.id; s.draft = null; s.asking = false; s.panel = 'comments'; render(); panel.querySelector('[data-on]')?.scrollIntoView?.({ block: 'nearest' }); if (n.done) return; pulse(n.k, 'flash'); if (stacked()) reveal(panel); },
  comment() { if (!onCanvas().length) return toast('Add a screen first. Then you can comment on it.'); act.ask(); },
  ask() { if (s.trail) stopPlay(); s.asking = !s.asking; s.draft = null; letGo(); render(); if (s.asking) reveal(node.snack); },
  cancel() { s.draft = null; render(); }, resolve(v) { s.notes.find(n => n.id === +v).done = true; render(); }, reopen(v) { s.notes.find(n => n.id === +v).done = false; render(); }, remove(v) { s.notes = s.notes.filter(n => n.id !== +v); render(); },
  approve, takeback() { s.approved = ''; render(); },
  try(v) { if (v === 'fix') { s.panel = 'fix'; return render(); } if (s.built) return toast('It’s built already. Sold out is on the canvas, under Snack.'); if (s.step !== 1) go(1); build(); },
  tidy() { home(); draw(); onCanvas().forEach(k => pulse(k, 'land')); }
};
sb.addEventListener('click', e => { const x = e.target.closest('[data-do]'); if (x) act[x.dataset.do](x.dataset.v, x); });
sb.addEventListener('input', e => { if (e.target.id === 'p-find') findStory(e.target.value.trim()); });

/* ---------- The three steps ---------- */
function clear() { stop(); endBuild(); letGo(); closePop(); stopPlay(); $('slam').hidden = true; $('toast').textContent = ''; Object.assign(s, { asking: false, draft: null, sel: '', active: 0 }); }
function go(n) {
  clear(); JC.force(); Object.assign(s, { step: n, linked: n > 0, planned: n > 0, built: n > 1, approved: '', panel: ['add', 'fix', 'comments'][n], asking: n > 1 });
  if (n > 0) ask(); if (n > 1) { opened.add('Sold out'); answer(); } render();
}
function reset() { s.extras.clear(); s.notes = []; count = 0; home(); LINK.forEach(l => s.labels[l.id] = l.label || ''); go(0); }
document.querySelectorAll('[data-step]').forEach(x => x.onclick = () => { go(+x.dataset.step); front(); });

/* Drag a card with the mouse. Touch keeps scrolling the page. */
function home() { Object.values(node).forEach(n => { n.dx = n.dy = 0; n.style.removeProperty('--x'); n.style.removeProperty('--y'); }); }
home();
Object.values(node).forEach(n => n.addEventListener('pointerdown', e => {
  n.moved = false; if (e.pointerType !== 'mouse' || e.button || innerWidth < 861 || s.asking) return;
  const c = box(n), x0 = e.clientX, y0 = e.clientY, sx = x0 - n.dx, sy = y0 - n.dy, ox = n.dx, oy = n.dy, W = canvas.clientWidth, H = canvas.clientHeight;
  const move = v => {
    if (!n.moved && Math.hypot(v.clientX - x0, v.clientY - y0) < 4) return;
    if (!n.moved) stop(); n.moved = true; n.classList.add('drag');
    n.dx = Math.min(Math.max(v.clientX - sx, ox - c.l + 8), ox + W - c.r - 8); n.dy = Math.min(Math.max(v.clientY - sy, oy - c.t + 26), oy + H - c.b - 8);
    n.style.setProperty('--x', n.dx + 'px'); n.style.setProperty('--y', n.dy + 'px'); draw();
  };
  const up = () => { n.classList.remove('drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}));

/* ---------- What hero.js uses ---------- */
Object.assign(JC, { s, node, render, force() { s.out.clear(); }, placeAll() { JC.force(); render(); }, send(k) { JC.place(k); }, land(k) { JC.place(k); },
  place(k) { s.out.delete(k); fresh = k === 'home' ? 'hs' : k === 'search' && on('home') ? 'hs' : k === 'cart' ? '' : 'sn'; render(); pulse(k, 'land'); } });   // a loose screen has landed
render();
new ResizeObserver(() => { if (innerWidth < 861) home(); draw(); }).observe(canvas);
document.fonts?.ready.then(draw);
}
