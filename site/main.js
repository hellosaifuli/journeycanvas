{
const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const wait = ms => new Promise(r => setTimeout(r, ms));
/* Run once, when enough of an element has scrolled into view */
const seen = (el, fn, at = .45) => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { threshold: at }); o.observe(el); };

const esc = t => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);

/* ---------- What changes ---------- */
const img = name => `<img class="shot" src="demo/${name}.webp" width="468" height="832" alt="" loading="lazy">`;
const art = [
  /* a coded screen, with someone using it */
  `<div class="phone crop">${img('event')}</div><svg class="ptr" viewBox="0 0 20 22"><path d="M2 2l5 17 4-6.5 7.5-1.5z" fill="#0d3b33" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
  /* two screens, and the one nobody built */
  `<div class="phone duo one">${img('search')}</div><i class="bar"></i><div class="phone duo two">${img('event')}</div><i class="bar v"></i><div class="none pop">?</div>`,
  /* one screen, three pinned comments */
  `<div class="phone">${img('explore')}</div>${[[-80, 58], [40, 26], [48, 104]].map(([x, y], i) => `<span class="vpin pop" style="--x:${x}px;--y:${y}px;--d:${i}">${i + 1}</span>`).join('')}`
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

/* The bar at the top gets a ground once the page moves */
const nav = document.querySelector('.nav'), stick = () => nav.classList.toggle('stuck', scrollY > 8);
addEventListener('scroll', stick, { passive: true }); stick();

/* Buttons further down that open the demo at a certain step */
document.querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', () => document.querySelector(`[data-step="${a.dataset.open}"]`).click()));
}
