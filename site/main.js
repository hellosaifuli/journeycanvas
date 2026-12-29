{
/* ---------- Sign-ups ----------
   Set this to the address that saves sign-ups. While it is empty the form
   checks the email and says plainly that nothing was saved. */
const SIGNUP_URL = '';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const wait = ms => new Promise(r => setTimeout(r, ms));
/* Run once, when enough of an element has scrolled into view */
const seen = (el, fn, at = .45) => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { threshold: at }); o.observe(el); };

const esc = t => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);

document.querySelectorAll('[data-signup]').forEach(form => {
  const email = form.elements.email, out = form.querySelector('.msg'), btn = form.querySelector('[type=submit]');
  const say = (text, state = '') => { out.dataset.s = state; out.textContent = text; };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
    email.setAttribute('aria-invalid', String(!ok));
    if (!ok) { say('Enter an email address like you@company.com.', 'bad'); email.focus(); return; }
    if (!SIGNUP_URL) { say('This is a preview, so your email wasn’t saved.'); return; }
    btn.disabled = true;
    try {
      const r = await fetch(SIGNUP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value.trim(), stage: form.elements.stage?.value ?? null, tester: !!form.elements.tester?.checked }) });
      if (!r.ok) throw new Error(r.status);
      say(form.elements.tester?.checked ? 'You’re on the list, and marked as a test team.' : 'You’re on the list.');
      form.reset();
    } catch { say('That didn’t save. Check your connection and try again.', 'bad'); }
    btn.disabled = false;
  });
});
document.querySelector('[data-tester]').addEventListener('click', () => { $('tester').checked = true; });

/* ---------- What changes ---------- */
const img = (name, h = 542) => `<img class="shot" src="demo/${name}.webp" width="420" height="${h}" alt="" loading="lazy">`;
const art = [
  /* a coded screen, with someone using it */
  `<div class="phone crop">${img('snack')}</div><svg class="ptr" viewBox="0 0 20 22"><path d="M2 2l5 17 4-6.5 7.5-1.5z" fill="#1b1a17" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
  /* two screens, and the one nobody built */
  `<div class="phone duo a">${img('search')}</div><i class="bar"></i><div class="phone duo b">${img('snack')}</div><i class="bar v"></i><div class="none pop">?</div>`,
  /* one screen, three pinned comments */
  `<div class="phone">${img('home')}</div>${[[-80, 58], [40, 26], [48, 104]].map(([x, y], i) => `<span class="vpin pop" style="--x:${x}px;--y:${y}px;--d:${i}">${i + 1}</span>`).join('')}`
];
$('shifts').innerHTML = [
  ['People approve a design file, then get something slightly different.', 'They approve the coded screens you’re about to ship.', ['pencil']],
  ['Someone finds the missing error screen during testing.', 'Missing error, empty and loading screens show up on the canvas.', ['alert']],
  ['Feedback is spread across email, chat and calls.', 'Every comment is pinned to the screen it’s about.', ['mail', 'comment']]
].map(([a, b, ics], i) => `<div class="shift"><div class="old"><div class="ics">${ics.map(icon).join('')}</div><p>${a}</p></div><div class="line" aria-hidden="true"></div><div class="new"><div class="pic" aria-hidden="true">${art[i]}</div><p>${b}</p></div></div>`).join('');
if (!still) document.querySelectorAll('.shift').forEach(row => { row.classList.add('wait'); seen(row, () => { row.classList.replace('wait', 'go'); }, .6); });

/* ---------- The agent loop, played card by card ---------- */
const loop = $('loop'), cards = [...loop.children];
let run = 0;
async function playLoop() {
  const me = ++run; loop.classList.add('wait'); cards.forEach(c => c.classList.remove('go')); void loop.offsetWidth;
  for (const [i, c] of cards.entries()) { c.classList.add('go'); await wait([1500, 2300, 1600, 900][i]); if (me !== run) return; }
}
if (still) $('again').hidden = true;
else {
  loop.classList.add('wait');
  if (innerWidth > 640) seen(loop, playLoop, .5);
  else cards.forEach(c => seen(c, () => c.classList.add('go'), .6));   // on a phone each card plays as it arrives
  $('again').onclick = () => { if (innerWidth <= 640) cards[0].scrollIntoView({ behavior: 'smooth', block: 'center' }); playLoop(); };
}

/* ---------- Demo ---------- */
const canvas = $('canvas'), wires = $('wires'), panel = $('panel');
const node = { home: $('n-home'), search: $('n-search'), snack: $('n-snack'), cart: $('n-cart'), soldout: $('n-soldout') };
const s = { step: 0, linked: false, added: false, approved: false, out: new Set(), notes: [] };   // out: screens still loose on the page
let fresh = '';                                   // the wire to animate on the next draw

/* Layout position plus any drag. Not getBoundingClientRect, which moves while a screen animates in. */
const box = n => { const l = n.offsetLeft + n.dx, t = n.offsetTop + n.dy, w = n.offsetWidth, h = n.offsetHeight; return { l, t, r: l + w, b: t + h, x: l + w / 2, y: t + h / 2 }; };

function ends(a, b) {                              // pick the sides that face each other
  if (b.l >= a.r) return [[a.r, a.y], [b.l, b.y], 'h', 1];
  if (b.r <= a.l) return [[a.l, a.y], [b.r, b.y], 'h', -1];
  return b.t >= a.y ? [[a.x, a.b], [b.x, b.t], 'v', 1] : [[a.x, a.t], [b.x, b.b], 'v', -1];
}
function wire(key, from, to, ghost) {
  const [p, q, dir, d] = ends(box(node[from]), box(node[to])), g = 13;
  const e = dir === 'h' ? [q[0] - g * d, q[1]] : [q[0], q[1] - g * d];
  const m = dir === 'h' ? (p[0] + e[0]) / 2 : (p[1] + e[1]) / 2;
  const path = dir === 'h' ? `M${p}C${m},${p[1]} ${m},${e[1]} ${e}` : `M${p}C${p[0]},${m} ${e[0]},${m} ${e}`;
  const tip = dir === 'h' ? `M${q[0] - 2 * d},${q[1]}l${-12 * d},-7v14z` : `M${q[0]},${q[1] - 2 * d}l-7,${-12 * d}h14z`;
  return `<path data-w="${key}" class="${ghost ? 'ghost' : ''}" d="${path}"/><path class="tip" d="${tip}"/>`;
}
const inn = (...names) => names.every(n => !s.out.has(n));
function draw() {
  wires.innerHTML = (inn('home', 'search') ? wire('hs', 'home', 'search') : '') + (inn('search', 'snack') ? wire('sn', 'search', 'snack') : '') + (s.linked ? wire('nc', 'snack', 'cart') : '') + (s.step > 0 ? wire('nx', 'snack', 'soldout', !s.added) : '');
  const w = fresh && wires.querySelector(`[data-w=${fresh}]`);
  if (w) { w.style.setProperty('--len', w.getTotalLength()); w.classList.add('draw'); }
  fresh = '';
  const [p] = ends(box(node.snack), box(node.cart)), n = box(node.snack);
  $('port').style.translate = `${p[0]}px ${p[1]}px`;
  $('pin').style.translate = `${n.r}px ${n.t}px`;
  $('guest').style.translate = `${n.r + 6}px ${n.t + 14}px`;
}

const faces = ['connect', 'find', 'approve'];
const bubble = (who, text) => `<div class="bubble"><b>${who}</b>${esc(text)}</div>`;
const views = [
  () => s.out.size ? ['Start with loose screens', '<p>These are single stories in Storybook. Nothing shows how they join up.</p>', 'Put them on the canvas', () => api.placeAll()]
    : s.linked ? ['Four screens, one journey', '<p>It’s saved as a file in your repo, so it changes along with your code.</p>', 'Next: check it', () => go(1)]
    : ['Connect the last screen', '<p>Pull the red line from Snack and touch Cart with it. In the addon, each card is a live screen from your Storybook.</p>', 'Connect it for me', () => link(true)],
  () => s.building ? ['Your agent is building it', '<ul class="lines"></ul>', '', null]
    : s.added ? ['Nothing missing now', '<p>The new screen uses your existing button and text styles. It joins the journey under Snack.</p>', 'Next: get it approved', () => go(2)]
    : ['One screen is missing', '<p>A snack can sell out, but there’s no screen for it. You see that here, before testing does.</p>', 'Let the agent build it', build],
  () => s.approved ? ['Signed off', '<span class="stamp">Approved by you</span><p>The approval belongs to this version of the journey, so everyone knows what was agreed.</p>', 'Start again', reset]
    : ['Now you’re the client', `<p>Click any screen to pin a comment.</p><div class="talk">${bubble('Tom, client', 'What happens if it’s sold out?')}${bubble('Ana, designer', 'I’ve added a screen for that, under Snack.')}${s.notes.map(n => bubble('You, on ' + n.name, n.text)).join('')}</div>`, 'Approve this journey', approve]
];
const hover = matchMedia('(hover: hover)').matches;
const hints = () => s.step === 0 ? (s.out.size ? 'Your journey goes here.' : s.linked ? 'Drag any screen. The lines follow.' : hover ? 'You’re holding the line. Touch Cart with it.' : '')
  : s.step === 1 ? (s.building ? 'It only uses parts you already have.' : s.added ? 'Found and fixed before anyone tested it.' : 'Dashed means nobody has built it.') : 'Reviewers see this in their browser. No code, no seat.';

/* focus: true when a button was pressed, false when the mouse did it, so typing elsewhere is never interrupted */
function render(focus = true, swap = focus) {
  const [title, body, label, act] = views[s.step]();
  panel.innerHTML = `${icon(faces[s.step])}<h3>${title}</h3>${body}${label ? `<button type="button" class="btn">${label}</button>` : ''}`;
  if (swap) { panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap'); }
  const b = panel.querySelector('.btn'), talk = panel.querySelector('.talk'); if (b) { b.onclick = act; if (focus) b.focus({ preventScroll: true }); }
  if (talk) talk.scrollTop = talk.scrollHeight;
  if (s.step === 2 && !s.approved && s.notes.length < 4) {                 // the same thing for people who don't use a mouse
    const m = Object.assign(document.createElement('button'), { type: 'button', className: 'more', textContent: 'Add a comment on Snack' });
    m.onclick = () => note('snack', 70, 45); talk.after(m);
  }
  document.querySelectorAll('[data-step]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.step === s.step)));
  canvas.className = `canvas step${s.step}${s.approved ? ' approved' : ''}`;
  Object.entries(node).forEach(([k, n]) => { n.classList.toggle('out', s.out.has(k)); n.querySelectorAll('.dot').forEach(d => d.remove()); });
  if (s.step === 2 && !s.approved) s.notes.forEach((n, i) => node[n.key].insertAdjacentHTML('beforeend', `<span class="dot" style="left:${n.x}%;top:${n.y}%">${i + 2}</span>`));
  node.soldout.hidden = s.step === 0;
  node.soldout.classList.toggle('missing', !s.added);
  node.soldout.classList.toggle('building', !!s.building);
  $('tree-new').hidden = !s.added;
  $('port').hidden = s.step !== 0 || s.linked || !inn('snack', 'cart');
  $('pin').hidden = s.step !== 2 || s.approved;
  $('hint').textContent = hints();
  draw();
}

/* ---- Hold the red line: it follows the mouse until it touches Cart ---- */
const hold = $('hold'), rope = $('rope'), knob = $('knob');
let grip = null;
const canHold = () => s.step === 0 && !s.linked && !s.out.size;
function aim(e) {
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = box(node.cart), a = ends(box(node.snack), c)[0];
  if (!grip) { grip = { x: a[0], y: a[1], vx: 0, vy: 0 }; requestAnimationFrame(swing); }
  Object.assign(grip, { tx: x, ty: y, free: false });
  const over = x > c.l - 10 && x < c.r + 6 && y > c.t - 8 && y < c.b + 8;
  if (over) link(false);
}
function swing() {
  if (!grip) return;
  const a = ends(box(node.snack), box(node.cart))[0];
  if (grip.free) { grip.tx = a[0]; grip.ty = a[1]; }
  grip.vx = (grip.vx + (grip.tx - grip.x) * .2) * .68; grip.vy = (grip.vy + (grip.ty - grip.y) * .2) * .68; grip.x += grip.vx; grip.y += grip.vy;
  const d = Math.hypot(grip.x - a[0], grip.y - a[1]);
  if (grip.free && d < 3) return letGo();
  hold.classList.add('on'); canvas.classList.add('holding');
  rope.setAttribute('d', `M${a}Q${(a[0] + grip.x) / 2},${(a[1] + grip.y) / 2 + Math.max(0, 110 - d * .4)} ${grip.x},${grip.y}`); knob.setAttribute('cx', grip.x); knob.setAttribute('cy', grip.y);
  requestAnimationFrame(swing);
}
function letGo() { grip = null; hold.classList.remove('on'); canvas.classList.remove('holding'); }
function link(focus) {
  if (s.linked) return;
  letGo(); s.linked = true; fresh = 'nc'; render(focus, true);
  node.cart.classList.add('land'); node.cart.onanimationend = () => node.cart.classList.remove('land');
  if (!still) { const me = playing; setTimeout(() => { if (me === playing && s.step === 0 && s.linked) play(); }, 700); }   // the reward: watch it run
}
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons && canHold()) aim(e); });
canvas.addEventListener('pointerleave', e => { if (grip && e.pointerType === 'mouse') grip.free = true; });
$('port').addEventListener('pointerdown', e => {                         // touch, and people who press and drag
  if (!canHold()) return;
  const port = $('port'), x0 = e.clientX, y0 = e.clientY; port.setPointerCapture(e.pointerId); port.pulled = false;
  const move = v => { if (Math.hypot(v.clientX - x0, v.clientY - y0) > 8) port.pulled = true; if (port.pulled && canHold()) aim(v); };
  const up = () => { port.removeEventListener('pointermove', move); if (grip) grip.free = true; };
  port.addEventListener('pointermove', move); port.addEventListener('pointerup', up, { once: true }); port.addEventListener('pointercancel', up, { once: true });
});
$('port').onclick = () => { if ($('port').pulled) { $('port').pulled = false; return; } link(false); };

/* ---- The agent builds the missing screen from parts in the list ---- */
let job = 0;
async function build() {
  const bot = $('bot'), n = node.soldout, me = ++job, parts = [['Reading the Snack screen', 'Snack card', 62], ['Writing the message', 'Filter', 30], ['Adding your button', 'Button', 0]];
  stop();
  if (still) { s.added = true; return render(); }
  s.added = s.building = true; fresh = 'nx'; n.style.setProperty('--cut', '100%'); render(false, true);
  const b = box(n), at = (x, y) => bot.style.translate = `${b.l + b.r * 0 + (b.r - b.l) * x}px ${b.t + (b.b - b.t) * y}px`;
  bot.hidden = false; bot.style.transition = 'none'; at(1.5, 1.1); void bot.offsetWidth; bot.style.transition = '';
  for (const [i, [line, part, cut]] of parts.entries()) {
    at([.45, .6, .5][i], [.36, .62, .86][i]); await wait(320); if (me !== job) return;
    const t = [...document.querySelectorAll('.tree span')].find(x => x.textContent === part); t?.classList.add('used'); setTimeout(() => t?.classList.remove('used'), 700);
    panel.querySelector('.lines')?.insertAdjacentHTML('beforeend', `<li>${line}</li>`); n.style.setProperty('--cut', cut + '%');
    await wait(480); if (me !== job) return;
  }
  bot.hidden = true; s.building = false; const mine = panel.contains(document.activeElement) || document.activeElement === document.body; render(mine, true);
}
function endBuild() { job++; s.building = false; $('bot').hidden = true; document.querySelectorAll('.used').forEach(x => x.classList.remove('used')); }

/* ---- Pin a comment. host is the box the little form sits in. ---- */
function ask(host, x, y, name, done) {
  document.querySelector('.note')?.remove();
  const f = document.createElement('form'), id = 'note-' + name.replace(/\W/g, '');
  f.className = 'note'; f.noValidate = true;
  f.innerHTML = `<label class="sr" for="${id}">Comment on ${name}</label><input id="${id}" maxlength="90" placeholder="Ask about ${name}" autocomplete="off"><div><button class="btn" type="submit">Pin it</button><button class="btn ghost" type="button">Cancel</button></div>`;
  host.append(f);
  f.style.left = Math.max(8, Math.min(x + 14, host.clientWidth - f.offsetWidth - 8)) + 'px'; f.style.top = Math.max(8, Math.min(y + 14, host.clientHeight - f.offsetHeight - 8)) + 'px';
  const input = f.querySelector('input'), close = () => f.remove(); input.focus({ preventScroll: true });
  f.onsubmit = e => { e.preventDefault(); const t = input.value.trim(); if (!t) return input.focus(); close(); done(t); };
  f.querySelector('.ghost').onclick = close; f.onkeydown = e => { if (e.key === 'Escape') close(); };
}
const names = { home: 'Home', search: 'Search', snack: 'Snack', cart: 'Cart', soldout: 'Sold out' };
function note(key, px, py) {
  if (s.step !== 2 || s.approved || s.notes.length >= 4) return;
  const b = box(node[key]);
  ask(canvas, b.l + (b.r - b.l) * px / 100, b.t + (b.b - b.t) * py / 100, names[key], text => { s.notes.push({ key, x: px, y: py, name: names[key], text }); render(true); });
}
Object.entries(node).forEach(([key, n]) => n.addEventListener('click', e => {
  if (n.moved) return; const r = n.getBoundingClientRect(); note(key, (e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
}));

function approve() {
  document.querySelector('.note')?.remove(); s.approved = true; render();
  if (still) return;
  const slam = $('slam'), win = document.querySelector('.win'); slam.hidden = false; slam.onanimationend = () => { slam.hidden = true; };
  win.classList.add('thud'); setTimeout(() => win.classList.remove('thud'), 700);
}
function clear() { stop(); endBuild(); letGo(); $('slam').hidden = true; document.querySelector('.note')?.remove(); }
function reset(focus = true) { clear(); Object.assign(s, { step: 0, linked: false, added: false, approved: false, notes: [] }); home(); render(!!focus); }
function go(n) { clear(); api.force(); s.step = n; if (n > 0) s.linked = true; if (n > 1) s.added = true; if (n < 2) s.approved = false; render(); }
document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { go(+b.dataset.step); b.focus({ preventScroll: true }); });

/* Drag with a mouse. Touch keeps scrolling the page. */
const home = () => Object.values(node).forEach(n => { n.dx = n.dy = 0; n.style.removeProperty('--x'); n.style.removeProperty('--y'); });
home();
Object.values(node).forEach(n => n.addEventListener('pointerdown', e => {
  n.moved = false;
  if (e.pointerType !== 'mouse' || e.button || innerWidth < 901 || n.classList.contains('out')) return;
  const b = box(n), x0 = e.clientX, y0 = e.clientY, sx = x0 - n.dx, sy = y0 - n.dy, ox = n.dx, oy = n.dy, W = canvas.clientWidth, H = canvas.clientHeight;
  const move = v => {
    if (!n.moved && Math.hypot(v.clientX - x0, v.clientY - y0) < 4) return;
    n.moved = true; n.classList.add('drag');
    n.dx = Math.min(Math.max(v.clientX - sx, ox - b.l + 6), ox + W - b.r - 6);
    n.dy = Math.min(Math.max(v.clientY - sy, oy - b.t + 6), oy + H - b.b - 6);
    n.style.setProperty('--x', n.dx + 'px'); n.style.setProperty('--y', n.dy + 'px'); draw();
  };
  const up = () => { n.classList.remove('drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); e.preventDefault();
}));

/* Play: a dot travels the line, and each screen it reaches gets pressed */
let playing = 0;
const token = $('token');
function stop() { playing++; token.hidden = true; Object.values(node).forEach(n => n.classList.remove('live')); $('play').classList.remove('on'); $('play').lastElementChild.textContent = 'Play'; }
function travel(key, back, me) {
  return new Promise(done => {
    let t0; const ms = 620;
    const tick = t => {
      if (me !== playing) return done();
      t0 ??= t; const k = Math.min((t - t0) / ms, 1), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2, w = wires.querySelector(`[data-w=${key}]`);
      if (!w) return done();
      const p = w.getPointAtLength(w.getTotalLength() * (back ? 1 - e : e)); token.style.translate = `${p.x}px ${p.y}px`; token.hidden = false;
      k < 1 ? requestAnimationFrame(tick) : (token.hidden = true, done());
    };
    requestAnimationFrame(tick);
  });
}
async function play() {
  if ($('play').classList.contains('on')) return stop();
  stop(); const me = playing;
  $('play').classList.add('on'); $('play').lastElementChild.textContent = 'Stop';
  const path = [['home'], ['search', 'hs'], ['snack', 'sn']];
  if (s.added && s.step > 0) path.push(['soldout', 'nx'], ['snack', 'nx', true]);
  if (s.linked) path.push(['cart', 'nc']);
  for (const [name, key, back] of path) {
    if (key && !still) await travel(key, back, me);
    if (me !== playing) return;
    node[name].classList.add('live'); await wait(still ? 750 : 420); if (me !== playing) return;
    node[name].classList.remove('live');
  }
  stop();
}
$('play').onclick = () => { api.force(); if (!s.linked && s.step === 0) render(false); play(); };

/* What the hero sections use */
const api = window.JC = { $, s, node, still, icon, wait, seen, ask, render, play, wire, esc, box,
  place(name) {                                    // a loose screen has landed
    s.out.delete(name); fresh = name === 'home' ? 'hs' : name === 'cart' ? '' : name === 'search' ? (inn('home') ? 'hs' : 'sn') : 'sn';
    const n = node[name]; render(false, !s.out.size); n.classList.add('land'); setTimeout(() => n.classList.remove('land'), 400);
  },
  placeAll() { api.force(); render(); },           // hero.js replaces this with the flight
  force() { s.out.clear(); }
};
render(false);
const watch = new ResizeObserver(() => { if (innerWidth < 901) home(); draw(); });
watch.observe(canvas);
document.fonts?.ready.then(draw);

/* ---------- The line down the page ---------- */
const thread = $('thread'), main = $('main'), form = document.querySelector('.full'), ns = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
const T = { path: ns('path'), tip: ns('path'), dots: [] };
T.path.setAttribute('class', 't'); T.tip.setAttribute('class', 'tip'); thread.append(T.path, T.tip);
function layThread() {
  if (innerWidth < 1200) return;
  const o = main.getBoundingClientRect(), at = el => { const r = el.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; };
  const win = at(document.querySelector('.win')), stops = [...document.querySelectorAll('[data-stop]')], f = at(form), x = at(stops[0]).l - 36, sx = Math.max(x, win.l + 26), sy = win.b + 10;
  const turn = at($('join')).t + 52, fx = (f.l + f.r) / 2, R = 26;
  T.path.setAttribute('d', `M${sx} ${sy}C${sx} ${sy + 44} ${x} ${sy + 26} ${x} ${sy + 74}V${turn - R}Q${x} ${turn} ${x + R} ${turn}H${fx - R}Q${fx} ${turn} ${fx} ${turn + R}V${f.t - 14}`);
  T.tip.setAttribute('d', `M${fx} ${f.t - 3}l-8-13h16z`);
  T.dots.forEach(d => d.remove());
  T.dots = stops.map(h => { const c = ns('circle'), y = at(h).t + parseFloat(getComputedStyle(h).lineHeight) / 2; c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 8); c.y = y; thread.append(c); return c; });
  Object.assign(T, { sy, turn, len: T.path.getTotalLength(), tail: fx - x + f.t - turn }); T.path.style.strokeDasharray = T.len; T.top = o.top + scrollY; pull();
}
function pull() {                                  // draw the line as far as the reader has got
  document.querySelector('.nav').classList.toggle('stuck', scrollY > 8);
  if (!T.len || innerWidth < 1200) return;
  const y = still ? 1e6 : scrollY - T.top + innerHeight * .66, head = T.len - T.tail;
  const L = scrollY < 40 && !still ? 0 : y < T.turn ? head * Math.max(0, (y - T.sy) / (T.turn - T.sy)) : head + T.tail * Math.min(1, (y - T.turn) / 260);
  T.path.style.strokeDashoffset = T.len - L; T.path.style.visibility = L ? '' : 'hidden';
  T.dots.forEach(c => c.classList.toggle('on', y > c.y && L > 0));
  const home = L >= T.len - 1; T.tip.classList.toggle('on', home); form.classList.toggle('lit', home && !still);
}
new ResizeObserver(layThread).observe(main);
document.fonts?.ready.then(layThread);
let due = 0; addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; pull(); }); }, { passive: true });

if (location.hash === '#privacy') $('privacy').open = true;
document.querySelector('a[href="#privacy"]').addEventListener('click', () => { $('privacy').open = true; });
}
