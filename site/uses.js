/* The use cases on the homepage. Each chapter has pills that choose a case, and a stage with the real addon in a frame of its own (case.html),
   or with the page that a client sees behind a link (link.html).
   A case plays by itself once, when the visitor can see it. As soon as they press something in it the addon is theirs, and it stays that way.
   For somebody who wants less motion nothing plays by itself: a case stands at its most telling moment until they ask for it.
   The frame tells what it is doing with messages, see the end of case.js. */
{
const chapters = [...document.querySelectorAll('.use')], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AGAIN = { playing: 'Pause', paused: 'Go on', yours: 'Show me again', done: 'Show me again' };

const all = chapters.map(chapter => {
  const pills = [...chapter.querySelectorAll('[role=tab]')], stage = chapter.querySelector('.stage'), live = chapter.querySelector('.live'), said = chapter.querySelector('.said'), again = chapter.querySelector('.again');
  /* held: it waits for the button. state: what the frame says it is doing, and nothing while a case is being set up */
  let chosen = pills.find(p => p.ariaSelected === 'true') ?? pills[0], frame, page, ready = false, seen = false, held = calm, moved = false, state = '';
  const tell = m => ready && frame.contentWindow.postMessage(m, location.origin);
  const name = () => chosen.dataset.case, pageOf = () => chosen.dataset.page ?? 'case', address = () => (page = pageOf()) === 'link' ? `link.html?case=${name()}` : `case.html#${name()}`, label = () => { again.textContent = calm && !moved ? 'Show me' : state ? AGAIN[state] : held ? 'Go on' : 'Pause'; };
  const load = () => {
    if (frame) return; frame = document.createElement('iframe'); frame.src = address(); named(); live.append(frame);
  };
  const named = () => { if (frame) frame.title = `${pageOf() === 'link' ? 'The page your client sees, for you to try' : 'Journey Canvas in a Storybook you can use'}: ${chosen.textContent}`; };
  /* It goes on when somebody looks at it, and waits when nobody does */
  const go = () => { if (ready && !held && state !== 'yours' && state !== 'done') tell({ jc: seen && !document.hidden ? 'play' : 'pause' }); };
  const choose = (pill, focus) => {
    for (const p of pills) { p.ariaSelected = String(p === pill); p.tabIndex = p === pill ? 0 : -1; }
    if (focus) pill.focus(); stage.setAttribute('aria-labelledby', pill.id); said.ariaLive = 'polite';
    if (pill === chosen && frame && state !== 'yours' && state !== 'done') { held &&= calm; label(); return go(); }
    chosen = pill; named(); held = calm; moved = false; state = ''; label();
    if (frame && page !== pageOf()) { ready = false; frame.contentWindow.location.replace(address()); } else { tell({ jc: 'case', name: name() }); go(); }
  };
  for (const p of pills) { p.tabIndex = p === chosen ? 0 : -1; p.addEventListener('click', () => choose(p)); }
  chapter.querySelector('[role=tablist]').addEventListener('keydown', e => {
    const at = pills.indexOf(e.target), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: pills.length - 1 }[e.key];
    if (at < 0 || to === undefined) return; e.preventDefault(); choose(pills[(to + pills.length) % pills.length], true);
  });
  /* The button says what it does next */
  again.addEventListener('click', () => {
    said.ariaLive = 'polite'; held = state ? state === 'playing' : !held; if (!held) moved = true; again.textContent = held ? 'Go on' : 'Pause'; tell({ jc: held ? 'pause' : 'play' });
  });
  /* What plays by itself isn't read out. What the visitor asked for is */
  said.ariaLive = 'off'; label();
  return { chapter, live, load, pills, choose, go, see: v => { seen = v; go(); }, hear(e) {
    if (!frame || e.source !== frame.contentWindow) return; const m = e.data ?? {};
    if (m.jc === 'ready') { ready = true; if (m.name !== name()) tell({ jc: 'case', name: name() }); go(); }
    else if (m.name !== name()) return;   // the last words of the case before this one
    else if (m.jc === 'say') said.textContent = m.text;
    else if (m.jc === 'state' && AGAIN[m.value]) { state = m.value; moved ||= state === 'playing'; label(); if (state === 'playing') go(); }
  } };
});
addEventListener('message', e => { if (e.origin === location.origin) for (const c of all) c.hear(e); });
document.addEventListener('visibilitychange', () => all.forEach(c => c.go()));

/* A frame comes when its chapter is about one screen away, and plays when half of it is in view. To set up a still one the browser has to draw it, so that one comes when it can be seen */
const of = e => all.find(c => c.live === e.target);
const soon = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { of(e).load(); soon.unobserve(e.target); } }, { rootMargin: calm ? '0px' : '100% 0px' });
const look = new IntersectionObserver(list => { for (const e of list) of(e).see(e.intersectionRect.height >= Math.min(e.boundingClientRect.height, innerHeight) * .5); }, { threshold: [0, .25, .4, .5, .6, .75, 1] });
for (const c of all) { soon.observe(c.live); look.observe(c.live); }

/* Links such as #play, here or from another page, open their case */
const open = (which, smooth, go = true) => {
  for (const c of all) { const pill = c.pills.find(p => p.dataset.case === which); if (!pill) continue; c.choose(pill); if (go) c.chapter.scrollIntoView({ behavior: smooth && !calm ? 'smooth' : 'auto' }); return true; }
};
document.addEventListener('click', e => { const a = e.target.closest?.('a[data-case]'); if (a && open(a.dataset.case, true)) e.preventDefault(); });
addEventListener('hashchange', () => open(location.hash.slice(1)));
/* After a reload, or on the way back, the browser puts the visitor where they were */
open(location.hash.slice(1), false, performance.getEntriesByType('navigation')[0]?.type === 'navigate');
}
