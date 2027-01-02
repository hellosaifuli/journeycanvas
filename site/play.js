/* The screen that can be pressed. It walks from Explore to Event by itself once, when somebody can see it, and then it's their turn.
   The first thing they press is theirs. For somebody who wants less motion it stands at Event and waits. */
{
const part = document.getElementById('press'), glass = part.querySelector('.glass'), spots = part.querySelector('.spots'), ring = part.querySelector('.ring'), hand = part.querySelector('.device>.hand'), end = part.querySelector('.end'), said = part.querySelector('[role=status]');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, ms));
const PATH = ['explore', 'search', 'event', 'tickets'], NAME = { explore: 'Explore', search: 'Search', event: 'Event', tickets: 'Tickets' };
/* The buttons on each picture: their words, where they lead, and left, top, width and height on a screen of 375 by 812. The first one leads on */
const SPOTS = {
  explore: [['Search', 'search', 75, 729, 75, 56]],
  search: [['Jazz Night', 'event', 20, 200, 335, 288], ['Explore', 'explore', 150, 729, 75, 56]],
  event: [['Purchase Ticket', 'tickets', 20, 728, 335, 44], ['Back', 'search', 6, 48, 44, 38]],
  tickets: [['Checkout', 'end', 20, 728, 335, 44], ['Close', 'event', 336, 48, 34, 34]]
};
const ALT = { explore: 'Explore: kinds of events, and what’s coming up', search: 'Search: a list of events, with Harbour Jazz Night first', event: 'Event: Harbour Jazz Night, with a Purchase Ticket button', tickets: 'Tickets: two tickets picked, with a Checkout button' };
const picture = k => glass.querySelector(`[data-k=${k}]`), pc = (v, of) => `${v / of * 100}%`;
let at = 'event', mine = true, turn = 0;              // mine: nobody has pressed anything yet

const aim = ([, , x, y, w, h]) => { Object.assign(ring.style, { left: pc(x, 375), top: pc(y, 812), width: pc(w, 375), height: pc(h, 812) }); Object.assign(hand.style, { left: pc(x + w * .62, 375), top: pc(y + h * .55, 812) }); };
function show(k, { by = '', focus } = {}) {
  const was = at, on = PATH.indexOf(k) >= PATH.indexOf(was), now = picture(k), old = picture(was), had = spots.contains(document.activeElement) || end.contains(document.activeElement);
  at = k; end.hidden = true; turn++;
  for (const p of PATH) { const i = picture(p); i.hidden = p !== k && p !== was; i.alt = p === k ? ALT[k] : ''; i.style.zIndex = on === (p === k) ? 2 : 1; }
  if (k !== was && !calm) {
    const far = { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }, me = turn;
    (on ? now : old).animate(on ? [{ translate: '100%' }, { translate: '0' }] : [{ translate: '0' }, { translate: '100%' }], far); (on ? old : now).animate(on ? [{ translate: '0' }, { translate: '-24%' }] : [{ translate: '-24%' }, { translate: '0' }], far).finished.then(() => { if (me === turn) old.hidden = true; }, () => {});
  } else if (k !== was) old.hidden = true;
  part.querySelectorAll('.thumbs button').forEach(b => { if (b.dataset.at === k) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  spots.replaceChildren(...SPOTS[k].map(([words, to, x, y, w, h]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = words; Object.assign(b.style, { left: pc(x, 375), top: pc(y, 812), width: pc(w, 375), height: pc(h, 812) }); b.addEventListener('click', () => { take(); to === 'end' ? finish() : show(to, { by: words, focus: true }); }); return b; }));
  aim(SPOTS[k][0]); part.dataset.state = 'path';
  if (focus && had) spots.firstChild.focus({ preventScroll: true });
  if (by) said.textContent = `${NAME[k]}. Press ${SPOTS[k][0][0]}.`;
}
function finish() { end.hidden = false; part.dataset.state = 'end'; said.textContent = 'That’s the whole path.'; end.querySelector('.btn').focus({ preventScroll: true }); }
/* From here on it's the visitor's */
function take() { mine = false; part.dataset.hands = 'theirs'; }
/* A press beside the button that leads on: the ring says where it is */
glass.addEventListener('click', e => { if (e.target.closest('button,a,.end')) return; take(); ring.classList.remove('here'); void ring.offsetWidth; ring.classList.add('here'); });
part.querySelectorAll('.thumbs button').forEach(b => b.addEventListener('click', () => { take(); show(b.dataset.at, { by: 'thumb' }); }));
part.querySelector('.restart').addEventListener('click', () => { show('explore', { by: 'again', focus: true }); spots.firstChild.focus({ preventScroll: true }); });
/* A screen at the top of the page leads here, to the same screen */
document.querySelectorAll('.scene .shot').forEach(a => a.addEventListener('click', () => { take(); show(a.dataset.at, { by: 'top' }); }));

/* The walk. It stops as soon as somebody presses something */
async function walk() {
  for (const k of ['explore', 'search']) {
    await wait(1100); if (!mine || at !== k) return; part.dataset.hands = 'down'; await wait(170); if (!mine || at !== k) return; part.dataset.hands = 'up'; show(SPOTS[k][0][1]);
  }
}
if (calm) show('event');
else {
  show('explore'); picture('event').hidden = true; part.dataset.hands = 'up';
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); walk(); } }, { threshold: .6 }); o.observe(part.querySelector('.glass'));
}
}
