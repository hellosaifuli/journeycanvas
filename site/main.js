{
const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
/* Run once, when enough of an element has scrolled into view */
const seen = (el, fn, at = .45) => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { threshold: at }); o.observe(el); };

/* ---------- What the other scripts on this page use ---------- */
window.JC = { $, still, wait, seen };

/* The bar at the top gets an edge once the page moves, and the bar of the demo a ground once the window slides under it */
const nav = document.querySelector('.nav'), bars = document.querySelectorAll('.deck, .now');
const stick = () => { nav.classList.toggle('stuck', scrollY > 8); for (const b of bars) b.classList.toggle('stuck', b.getBoundingClientRect().top <= nav.offsetHeight + 1); };
addEventListener('scroll', stick, { passive: true }); stick();

/* Press the install command to copy it */
document.querySelectorAll('[data-copy]').forEach(b => { const word = b.lastElementChild; let back; b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.firstElementChild.textContent); word.textContent = 'Copied'; } catch { getSelection().selectAllChildren(b.firstElementChild); word.textContent = 'Selected'; }
  clearTimeout(back); back = setTimeout(() => { word.textContent = 'Copy'; }, 2000);
}); });

/* Buttons further down that open the demo at a certain step */
document.querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', () => document.querySelector(`[data-step="${a.dataset.open}"]`).click()));
}
