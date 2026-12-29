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
const img = name => `<img class="shot" src="demo/${name}.webp" width="468" height="832" alt="" loading="lazy">`;
const art = [
  /* a coded screen, with someone using it */
  `<div class="phone crop">${img('snack')}</div><svg class="ptr" viewBox="0 0 20 22"><path d="M2 2l5 17 4-6.5 7.5-1.5z" fill="#1b1a17" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
  /* two screens, and the one nobody built */
  `<div class="phone duo one">${img('search')}</div><i class="bar"></i><div class="phone duo two">${img('snack')}</div><i class="bar v"></i><div class="none pop">?</div>`,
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

/* ---------- What the demo window (demo.js) and the hero (hero.js) use ---------- */
window.JC = { $, still, icon, wait, seen, esc };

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
