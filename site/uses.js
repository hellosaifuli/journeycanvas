/* The use cases on the homepage. Each chapter has pills that choose a case, and a stage with the real addon in a frame of its own (case.html).
   A case plays by itself once, when the visitor can see it. As soon as they press something in it the addon is theirs, and it stays that way.
   The frame tells what it is doing with messages, see the end of case.js. */
{
const chapters = [...document.querySelectorAll('.use')], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AGAIN = { playing: 'Pause', paused: 'Go on', yours: 'Show me again', done: 'Show me again' };

const all = chapters.map(chapter => {
  const pills = [...chapter.querySelectorAll('[role=tab]')], stage = chapter.querySelector('.stage'), live = chapter.querySelector('.live'), said = chapter.querySelector('.said'), again = chapter.querySelector('.again');
  /* held: the visitor pressed Pause. state: what the frame says it is doing */
  let chosen = pills.find(p => p.ariaSelected === 'true') ?? pills[0], frame, ready = false, seen = false, held = calm, state = '';
  const tell = m => ready && frame.contentWindow.postMessage(m, location.origin);
  const name = () => chosen.dataset.case, label = () => { again.textContent = state ? AGAIN[state] : calm ? 'Show me' : 'Pause'; };
  const load = () => {
    if (frame) return; frame = document.createElement('iframe'); frame.src = `case.html#${name()}`; named(); live.append(frame);
  };
  const named = () => { if (frame) frame.title = `Journey Canvas in a Storybook you can use: ${chosen.textContent}`; };
  /* It goes on when somebody looks at it, and waits when nobody does */
  const go = () => { if (ready && !held && state !== 'yours' && state !== 'done') tell({ jc: seen && !document.hidden ? 'play' : 'pause' }); };
  const choose = (pill, focus) => {
    for (const p of pills) { p.ariaSelected = String(p === pill); p.tabIndex = p === pill ? 0 : -1; }
    if (focus) pill.focus(); stage.setAttribute('aria-labelledby', pill.id); said.ariaLive = 'polite';
    const other = pill !== chosen; chosen = pill; named(); held = false;
    if (!frame) return load(); if (!other && state !== 'yours' && state !== 'done') return go();
    state = ''; label(); tell({ jc: 'case', name: name() }); if (seen) tell({ jc: 'play' });
  };
  for (const p of pills) { p.tabIndex = p === chosen ? 0 : -1; p.addEventListener('click', () => choose(p)); }
  chapter.querySelector('[role=tablist]').addEventListener('keydown', e => {
    const at = pills.indexOf(e.target), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: pills.length - 1 }[e.key];
    if (at < 0 || to === undefined) return; e.preventDefault(); choose(pills[(to + pills.length) % pills.length], true);
  });
  /* The button says what it does next */
  again.addEventListener('click', () => {
    said.ariaLive = 'polite'; if (!ready) { held = !held; return; }
    held = state === 'playing'; tell({ jc: held ? 'pause' : 'play' });
  });
  /* What plays by itself isn't read out. What the visitor asked for is */
  said.ariaLive = 'off'; label();
  return { chapter, live, load, pills, choose, go, see: v => { seen = v; go(); }, hear(e) {
    if (!frame || e.source !== frame.contentWindow) return; const m = e.data ?? {};
    if (m.jc === 'ready') { ready = true; if (m.name !== name()) tell({ jc: 'case', name: name() }); go(); }
    else if (m.name !== name()) return;   // the last words of the case before this one
    else if (m.jc === 'say') said.textContent = m.text;
    else if (m.jc === 'state' && AGAIN[m.value]) { state = m.value; label(); if (state === 'playing') go(); }
  } };
});
addEventListener('message', e => { if (e.origin === location.origin) for (const c of all) c.hear(e); });
document.addEventListener('visibilitychange', () => all.forEach(c => c.go()));

/* A frame comes when its chapter is about one screen away, and plays when half of it is in view */
const of = e => all.find(c => c.live === e.target);
const soon = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { of(e).load(); soon.unobserve(e.target); } }, { rootMargin: '100% 0px' });
const look = new IntersectionObserver(list => { for (const e of list) of(e).see(e.intersectionRect.height >= Math.min(e.boundingClientRect.height, innerHeight) * .5); }, { threshold: [0, .25, .4, .5, .6, .75, 1] });
for (const c of all) { soon.observe(c.live); look.observe(c.live); }

/* Links such as #play, here or from another page, open their case */
const open = (which, smooth) => {
  for (const c of all) { const pill = c.pills.find(p => p.dataset.case === which); if (!pill) continue; c.choose(pill); c.chapter.scrollIntoView({ behavior: smooth && !calm ? 'smooth' : 'auto' }); return true; }
};
document.addEventListener('click', e => { const a = e.target.closest?.('a[data-case]'); if (a && open(a.dataset.case, true)) e.preventDefault(); });
const byAddress = () => open(location.hash.slice(1)); addEventListener('hashchange', byAddress); byAddress();
}
