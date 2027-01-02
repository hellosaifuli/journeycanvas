/* The real addon over the whole window. A link to #versions, #comment and so on opens it at that use case, and #demo opens all of it, in a Storybook (try.html).
   A use case is a frame: the addon with a storyboard (case.html), or the page that a client sees behind a link (link.html). It plays by itself, and as soon as somebody presses something in it, it's theirs.
   For somebody who wants less motion nothing plays by itself: a case stands at its most telling moment until they ask for it. The frame tells what it is doing with messages, see the end of case.js. */
{
const GROUPS = [
  { from: '.ask', tint: '#d5e6ff', cases: { versions: 'Compare versions', draft: 'Let AI draft it', sizes: 'Check every size' } },
  { from: '.gap', tint: '#ffe7a3', cases: { missing: 'Find what’s missing', plan: 'Plan a missing screen' } },
  { from: '.spot', tint: '#ffd0e4', cases: { comment: 'Comment on the spot', fix: 'Hand over a comment', approve: 'Approve it', play: 'Walk the path' } },
  { from: '.yes', tint: '#c4ecd9', cases: { send: 'Send a link', yes: 'Get a clear yes', answer: 'Answer comments', history: 'Compare versions' } }
];
const LINKS = ['yes', 'history'];                     // these two play on the page behind a link
const AGAIN = { playing: 'Pause', paused: 'Go on', yours: 'Show me again', done: 'Show me again' };
const box = document.getElementById('stage'), title = document.getElementById('stage-h'), pills = box.querySelector('.pills'), said = box.querySelector('.said'), soon = box.querySelector('.offer'), again = box.querySelector('.again'), live = document.getElementById('live'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ready: the frame listens. held: it waits for the button. state: what the frame says it is doing, and nothing while a case is being set up */
let frame, name, page, ready, held, moved, state, came = false;
const tell = m => ready && frame.contentWindow.postMessage(m, location.origin), label = () => { again.textContent = calm && !moved ? 'Show me' : state ? AGAIN[state] : held ? 'Go on' : 'Pause'; };
const go = () => { if (ready && !held && state !== 'yours' && state !== 'done') tell({ jc: document.hidden ? 'pause' : 'play' }); };
const groupOf = k => GROUPS.find(g => Object.hasOwn(g.cases, k)), known = k => /^demo(-[a-z]+)?$/.test(k) || !!groupOf(k);
const put = src => { ready = false; if (frame) return frame.contentWindow.location.replace(src); frame = document.createElement('iframe'); frame.src = src; live.replaceChildren(frame); };

function play(k) {
  const g = groupOf(k), to = g ? LINKS.includes(k) ? 'link' : 'case' : 'demo', same = page === to;
  name = k; page = to; held = calm; moved = false; state = ''; box.dataset.page = to; label();
  if (!g) { title.textContent = 'The whole addon'; put(`try.html${k === 'demo' ? '' : `#${k.slice(5)}`}`); frame.title = 'Journey Canvas in a Storybook you can use'; return; }
  for (const p of pills.children) { p.ariaSelected = String(p.dataset.case === k); p.tabIndex = p.dataset.case === k ? 0 : -1; }
  if (same && ready) { tell({ jc: 'case', name: k }); go(); } else put(to === 'link' ? `link.html?case=${k}` : `case.html#${k}`);
  soon.hidden = !document.querySelector(g.from).dataset.soon?.split(' ').includes(k); live.setAttribute('aria-labelledby', `tab-${k}`); frame.title = `${to === 'link' ? 'The page your client sees, for you to try' : 'Journey Canvas in a Storybook you can use'}: ${g.cases[k]}`;
}
/* Opens at a case, or goes to it when the window is open already. The panel that was pressed grows until it fills the window */
function open(k) {
  const g = groupOf(k), from = document.querySelector(g?.from ?? '.play'), fresh = !box.open;
  box.style.setProperty('--tint', g?.tint ?? '#f1f6f3'); said.ariaLive = fresh ? 'off' : 'polite';
  if (pills.dataset.of !== (g?.from ?? '')) {
    pills.dataset.of = g?.from ?? ''; if (g) { title.textContent = from.querySelector('h3').textContent; pills.ariaLabel = title.textContent; } said.textContent = '';
    pills.replaceChildren(...Object.entries(g?.cases ?? {}).map(([c, words]) => { const b = document.createElement('button'); Object.assign(b, { type: 'button', role: 'tab', id: `tab-${c}`, textContent: words }); b.dataset.case = c; b.setAttribute('aria-controls', 'live'); b.addEventListener('click', () => pick(c)); return b; }));
  }
  if (fresh) {
    box.showModal(); box.focus(); const r = from.getBoundingClientRect(), edge = v => Math.max(0, Math.round(v));
    if (!calm && r.bottom > 0 && r.top < innerHeight) { box.animate([{ clipPath: `inset(${edge(r.top)}px ${edge(innerWidth - r.right)}px ${edge(innerHeight - r.bottom)}px ${edge(r.left)}px round 40px)` }, { clipPath: 'inset(0 round 0)' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' }); for (const e of box.children) e.animate([{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], 620); }
  }
  play(k);
}
/* Another case in the same window takes the place of this one, so one step back closes the window */
function pick(c) { said.ariaLive = 'polite'; if (c === name && state !== 'yours' && state !== 'done') { held &&= calm; label(); return go(); } history.replaceState(history.state, '', `#${c}`); play(c); }
pills.addEventListener('keydown', e => {
  const all = [...pills.children], at = all.indexOf(e.target), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
  if (at < 0 || to === undefined) return; e.preventDefault(); const b = all[(to + all.length) % all.length]; b.focus(); pick(b.dataset.case);
});
/* The button says what it does next */
again.addEventListener('click', () => { said.ariaLive = 'polite'; held = state ? state === 'playing' : !held; if (!held) moved = true; again.textContent = held ? 'Go on' : 'Pause'; tell({ jc: held ? 'pause' : 'play' }); });
addEventListener('message', e => {
  if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return; const m = e.data ?? {};
  if (m.jc === 'ready') { ready = true; if (m.name !== name) tell({ jc: 'case', name }); go(); }
  else if (m.name !== name) return;                   // the last words of the case before this one
  else if (m.jc === 'say') said.textContent = m.text;
  else if (m.jc === 'state' && AGAIN[m.value]) { state = m.value; moved ||= state === 'playing'; label(); if (state === 'playing') go(); }
});
document.addEventListener('visibilitychange', go);

/* The address says what is open, so the back button closes it, and a link can lead right to it */
const close = () => { if (box.open) box.close(); };
box.querySelector('.shut').addEventListener('click', close);
box.addEventListener('close', () => {
  live.replaceChildren(); frame = page = undefined; ready = false;
  if (known(location.hash.slice(1))) came ? history.back() : history.replaceState(null, '', location.pathname + location.search); came = false;
});
const follow = () => { const k = location.hash.slice(1); if (known(k)) open(k); else close(); };
document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="#"]'); if (a && known(a.hash.slice(1)) && !e.metaKey && !e.ctrlKey && !e.shiftKey) came = true; });
addEventListener('hashchange', follow);
follow();

/* The addon is a big file. It comes ahead of time once somebody is near the panels, unless they save data */
const near = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; near.disconnect(); if (!navigator.connection?.saveData) document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', as: 'script', href: 'addon.js' })); });
near.observe(document.getElementById('does'));
}
