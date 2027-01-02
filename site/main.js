{
/* The bar at the top gets an edge once the page moves */
const nav = document.querySelector('.nav'), stick = () => nav.classList.toggle('stuck', scrollY > 8);
addEventListener('scroll', stick, { passive: true }); stick();
try { if (sessionStorage.getItem('journey-canvas/session')) nav.querySelector('.in').textContent = 'Account'; } catch { /* storage is off */ }   // signed in, see connect/auth.js

/* A part of the page gets .on when it comes into view, and its picture moves once */
const look = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('on'); look.unobserve(e.target); } }, { threshold: .35 });
document.querySelectorAll('.panel,.play,.start').forEach(e => look.observe(e));

/* Press the install command to copy it */
document.querySelectorAll('[data-copy]').forEach(b => { const word = b.lastElementChild; let back; b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.firstElementChild.textContent); word.textContent = 'Copied'; } catch { getSelection().selectAllChildren(b.firstElementChild); word.textContent = 'Selected'; }
  clearTimeout(back); back = setTimeout(() => { word.textContent = 'Copy'; }, 2000);
}); });

/* The film. It plays when it opens, because somebody asked for it, and stops when it closes */
const film = document.getElementById('film'), reel = film.querySelector('video');
document.querySelector('.film').addEventListener('click', () => { reel.poster = reel.dataset.poster; film.showModal(); reel.play().catch(() => {}); });
film.addEventListener('close', () => reel.pause());
film.addEventListener('click', e => { if (e.target === film) film.close(); });   // beside the film
}
