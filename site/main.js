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
/* Three versions of one screen: the same picture, title, text and button each time, in another order */
const PART = { pic: h => `<rect width="54" height="${h}" rx="5" fill="#3d8bff"/><circle cx="38" cy="${h * .4}" r="${h * .2}" fill="#ffc933"/>`, title: () => '<rect width="38" height="6" rx="3" fill="#0d3b33"/>', text: () => '<path d="M2 2h50M2 10h34" stroke="#bfd6cd" stroke-width="4" stroke-linecap="round"/>', go: () => '<rect width="54" height="15" rx="5" fill="#1fae74"/>' };
const version = (parts, i) => `<svg class="ver pop" style="--n:${i - 1};--d:${i}" viewBox="0 0 72 136"><rect x="1.5" y="1.5" width="69" height="133" rx="11" fill="#fff" stroke="#0d3b33" stroke-width="3"/>${parts.map(([p, y, h]) => `<g transform="translate(9 ${y})">${PART[p](h)}</g>`).join('')}</svg>`;
const art = [
  [[['pic', 10, 48], ['title', 67], ['text', 82], ['go', 111]], [['title', 13], ['text', 28], ['go', 49], ['pic', 73, 53]], [['title', 13], ['pic', 27, 58], ['go', 93], ['text', 116]]].map(version).join(''),
  /* two screens, and the one nobody built */
  `<div class="phone duo one">${img('search')}</div><i class="bar"></i><div class="phone duo two">${img('event')}</div><i class="bar v"></i><div class="none pop">?</div>`,
  /* the coded screen, with a comment on it and a yes */
  `<div class="phone crop">${img('event')}</div><span class="vpin pop" style="--x:42px;--y:44px;--d:0">1</span><span class="stamp pop" style="--d:2">Approved</span>`
];
$('shifts').innerHTML = [
  ['You drew the prototype in Figma, by hand.', 'AI makes many versions, from your design system’s components.', ['pencil']],
  ['Clients and stakeholders clicked through a preview.', 'People play the coded screens, and see which ones are missing.', ['mail']],
  ['The design was approved. Then it was built again in code.', 'People comment on and approve the screens you’re about to ship.', ['replay']]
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
