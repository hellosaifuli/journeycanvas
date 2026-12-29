/* Several agents, one journey: three agents work on one canvas at the same time.
   What they do follows the real addon: draft_journey, edit_journey, take_comment and resolve_comment in src/mcp/tools.ts.
   The whole picture is drawn from one clock, so it can stop, go on, and be laid out again at any moment. */
{
const { $, still, seen } = JC, root = $('crew');

/* Our own drawings of the job each one does. Not anybody's logo. */
const draw = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const G = {
  join: draw('<rect x="3" y="12.500" width="8" height="8" rx="2.500" fill="#fff"/><rect x="13" y="3.500" width="8" height="8" rx="2.500" fill="#fff"/><path d="M7 12.500v-2a3 3 0 0 1 3-3h3"/>'),
  look: draw('<circle cx="10.500" cy="10.500" r="6.800" fill="#fff"/><path d="M15.600 15.600l5 5M7.800 10.700l2 2 3.500-4"/>'),
  talk: draw('<path d="M5.500 4h13A2.500 2.500 0 0 1 21 6.500v7a2.500 2.500 0 0 1-2.500 2.500H12l-5 4.500V16H5.500A2.500 2.500 0 0 1 3 13.500v-7A2.500 2.500 0 0 1 5.500 4z" fill="#fff"/><path d="M8 10h.1M12 10h.1M16 10h.1"/>'),
  tick: draw('<path d="M5.500 12.500l4.500 4.500 8.500-10" stroke-width="3.400"/>'),
  person: draw('<circle cx="12" cy="8" r="4.200" fill="#fff"/><path d="M4 21c.4-4.600 3.500-7 8-7s7.600 2.400 8 7z" fill="#fff"/>'),
  stop: draw('<path d="M8.500 6v12M15.500 6v12" stroke-width="3"/>'), go: draw('<path d="M8 5.500l10 6.500-10 6.500z" fill="currentColor"/>')
};

/* ---------- When things happen, in seconds ---------- */
const LINE1 = [1.3, 3], LINE2 = [4, 5.6], LINE3 = [5, 5.7], FILL = [6, 7.9], CLEAR = 14, LOOP = 14.7;
const FLAGS = { 'ok-explore': 1.8, 'ok-search': 2.9, 'ok-event': 4, take: 1.8, gap: 4.7, built: 8, done: 9, wait: 9.9 };
const AGENTS = [
  { id: 'claude', name: 'Claude Code', icon: 'join', taps: [1.25, 3.95], log: [[0, 'Reading the app’s screens'], [1.2, 'Joining Explore to Search'], [3.8, 'Joining Search to Event'], [5.8, 'Drafted the journey', 1]] },
  { id: 'codex', name: 'Codex', icon: 'look', taps: [4.65], log: [[0, 'Looking for missing screens'], [4.2, 'Adding a Sold out card'], [5.8, 'Found the missing screen', 1]] },
  { id: 'gemini', name: 'Gemini CLI', icon: 'talk', taps: [1.75, 5.95, 8.95], log: [[0, 'Reading the comments'], [1.8, 'Took the comment on Event'], [3.4, 'Reading the Event code'], [5.2, 'Building the Sold out screen'], [9, 'Replied and resolved it', 1]] }
];
/* The names the addon uses for the agents it supports (src/agents.ts), each with its picture in icons/ */
const WORKS = { 'Claude Code': 'claude-code', 'Cursor (now Grok Build)': 'cursor', 'VS Code (Copilot)': 'copilot', 'Codex CLI': 'codex', 'Gemini CLI': 'gemini-cli', 'Antigravity CLI': 'antigravity', 'Windsurf (now Devin Desktop)': 'windsurf' };

/* ---------- The page ---------- */
const card = (id, name, file) => `<div class="crew-card crew-${id}"><b>${name}<i class="crew-ok">${G.tick}</i></b><div class="crew-face">${id === 'sold' ? '<span class="crew-none"><i>?</i>No screen yet</span>' : ''}<img src="demo/${file}.webp" width="468" height="832" alt=""${id === 'sold' ? '' : ' loading="lazy"'} draggable="false"></div></div>`;   // the last one starts out clipped, and a browser won't load a clipped picture lazily
const line = n => `<g class="crew-line crew-l${n}"><path class="crew-edge"/><path class="crew-tip" d="M-4-8.500L9 0-4 8.500z"/><path class="crew-core"/></g>`;
root.innerHTML = `<div class="crew-panel">
  <div class="crew-head"><h3>Several agents, one journey</h3>${still ? '' : `<button type="button" class="crew-pause" aria-label="Pause the animation">${G.stop}</button>`}</div>
  <p class="crew-sr">In this picture, three agents work on one journey at the same time. Claude Code joins the Explore, Search and Event screens. Codex notices that a Sold out screen is missing and adds a card for it. Gemini CLI takes the comment on Event, builds the missing screen and replies. Then the journey waits for a person to approve it.</p>
  <div class="crew-stage" aria-hidden="true">
    <svg class="crew-wires">${line(1)}${line(2)}${line(3)}</svg>
    ${card('explore', 'Explore', 'explore')}${card('search', 'Search', 'search')}${card('event', 'Event', 'event')}${card('sold', 'Sold out', 'sold-out')}
    <div class="crew-lens"></div>
    <div class="crew-talk"><p class="crew-say">What if it’s sold out?</p><p class="crew-took">Taken by Gemini CLI</p><p class="crew-reply"><b>Gemini CLI</b> I added the<br>Sold out screen.</p></div>
    <span class="crew-pin"><i>1</i>${G.tick}</span>
    <p class="crew-note"><span class="tile">${G.person}</span>Waiting for a person to approve</p>
    ${AGENTS.map(a => `<div class="crew-cur crew-is-${a.id}"><svg viewBox="0 0 28 30"><path d="M4 3.500l19.500 9.300a1.400 1.400 0 0 1-.2 2.600l-7.900 2.300-3.900 7.600a1.400 1.400 0 0 1-2.600-.3L2.200 5A1.300 1.300 0 0 1 4 3.500z"/></svg><span>${a.name}</span></div>`).join('')}
  </div>
  <div class="crew-log" aria-hidden="true">${AGENTS.map(a => `<div class="crew-row crew-is-${a.id}"><span class="tile">${G[a.icon]}</span><div><b>${a.name}</b><p></p></div><i class="crew-ok">${G.tick}</i></div>`).join('')}</div>
</div>
<div class="crew-foot">
  <p>They stay out of each other’s way. An agent takes a comment before it works on it, so the others leave that one alone. Every reply is signed with the agent’s name.</p>
  <div><h4 id="crew-works">Works with</h4><ul aria-labelledby="crew-works">${Object.entries(WORKS).map(([n, file]) => `<li><img src="icons/${file}.svg" width="20" height="20" alt="">${n}</li>`).join('')}</ul></div>
</div>`;

const one = q => root.querySelector(q), stage = one('.crew-stage'), lens = one('.crew-lens'), shot = one('.crew-sold img'), soldFace = one('.crew-sold .crew-face');
const wires = [1, 2, 3].map(n => { const g = one('.crew-l' + n); return { g, edge: g.children[0], tip: g.children[1], core: g.children[2] }; });
AGENTS.forEach(a => { a.cur = one('.crew-cur.crew-is-' + a.id); a.tag = a.cur.querySelector('span'); a.row = one('.crew-row.crew-is-' + a.id); });

/* ---------- Easing ---------- */
const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const swing = k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
const soft = k => (1 - Math.cos(Math.PI * k)) / 2;
const back = k => 1 + 2.3 * (k - 1) ** 3 + 1.3 * (k - 1) ** 2;

/* ---------- Where things are. Measured again whenever the size changes ---------- */
let g = null;
function rounded(p, most) {
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], m = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(most, m / 2, n / 2);
    if (r < .5) continue;
    d += `L${b[0] + (a[0] - b[0]) / m * r},${b[1] + (a[1] - b[1]) / m * r}Q${b} ${b[0] + (c[0] - b[0]) / n * r},${b[1] + (c[1] - b[1]) / n * r}`;
  }
  return `${d}L${p.at(-1)}`;
}
/* From the side of one card into the next. When the next card is a row lower: out of the bottom and into the top */
function route(a, b) {
  if (b.l > a.r) { const y1 = a.t + a.h * .5, y2 = b.t + b.h * .5, x = (a.r + b.l) / 2 - 4; return { d: rounded([[a.r + 2, y1], [x, y1], [x, y2], [b.l - 10, y2]], 26), turn: 0 }; }
  const y = (a.b + b.t) / 2 - 4; return { d: rounded([[a.x, a.b + 2], [a.x, y], [b.x, y], [b.x, b.t - 10]], 26), turn: 90 };
}
function measure() {
  const box = id => { const n = one('.crew-card.crew-' + id), l = n.offsetLeft, t = n.offsetTop, w = n.offsetWidth, h = n.offsetHeight; return { l, t, w, h, r: l + w, b: t + h, x: l + w / 2 }; };
  const pin = one('.crew-pin'), face = soldFace;
  g = { W: stage.clientWidth, H: stage.clientHeight, explore: box('explore'), search: box('search'), event: box('event'), sold: box('sold'), pin: [pin.offsetLeft + pin.offsetWidth * .62, pin.offsetTop + pin.offsetHeight * .7] };
  g.tall = g.event.t > g.explore.b;                       // two by two, on a phone
  g.face = { t: g.sold.t + face.offsetTop, h: face.offsetHeight };
  [[g.explore, g.search], [g.search, g.event], [g.event, g.sold]].forEach(([a, b], i) => {
    const r = route(a, b), w = wires[i]; w.edge.setAttribute('d', r.d); w.core.setAttribute('d', r.d); w.turn = r.turn; w.len = w.core.getTotalLength(); w.end = w.core.getPointAtLength(w.len);
  });
  AGENTS.forEach(a => { a.wide = a.tag.offsetWidth; });
}

/* ---------- Where each cursor goes: [from, to, place, how far the path bends] ---------- */
const along = (i, [a, b]) => t => { const w = wires[i], p = w.core.getPointAtLength(w.len * soft(span(t, a, b))); return [p.x, p.y]; };
const LOOK = [[.3, 1.2, 'explore'], [1.9, 2.4, 'search'], [3, 3.5, 'event'], [4.1, 4.6, 'sold']];
const lensAt = t => { let l = g.explore.l, y = g.explore.t; for (const [a, b, id] of LOOK) { if (t < a) break; const k = back(span(t, a, b)); l += (g[id].l - l) * k; y += (g[id].t - y) * k; } return [l, y]; };
const edge = t => g.face.t + g.face.h * (1 - soft(span(t, ...FILL)));
const rest = {
  claude: () => g.tall ? [g.explore.l + g.explore.w * .3, g.explore.t + g.explore.h * .74] : [g.search.l + g.search.w * .3, g.search.b + (g.H - g.search.b) * .24],
  codex: () => g.tall ? [g.search.l + g.search.w * .3, g.search.t + g.search.h * .7] : [g.event.l + g.event.w * .34, g.event.b + (g.H - g.event.b) * .3],
  gemini: () => [g.sold.l + g.sold.w * .42, g.sold.t + g.sold.h * (g.tall ? .9 : .7)]
};
/* On a phone the comment covers the lower half of Event, so there Codex looks higher up */
const byLens = t => { const [l, y] = lensAt(t); return [l + g.explore.w * .2, y + g.explore.h * (g.tall ? .8 - .5 * span(y, g.search.t, g.event.t) : .8)]; };
const MOVES = {
  claude: [[.2, 1.2, along(0, LINE1), .1], [3.1, 3.9, along(1, LINE2), -.16], [5.9, 7, rest.claude, .16]],
  codex: [[.3, 1.2, byLens, -.12], [5, 6, rest.codex, .12]],
  gemini: [[.4, 1.6, () => g.pin, .12], [2.5, 3.4, () => [g.event.r + 16, g.event.t + g.event.h * .66], .2], [4.9, 5.8, t => [g.sold.l + g.sold.w * .66, edge(t)], -.18], [8.1, 8.8, () => g.pin, .16], [9.4, 10.3, rest.gemini, .14]]
};
function place(id, t) {
  let [x, y] = rest[id]();
  for (const [a, b, to, bend] of MOVES[id]) {
    if (t < a) break;
    const [u, v] = to(t), k = swing(span(t, a, b)), arc = Math.sin(Math.PI * k) * bend, dx = u - x, dy = v - y;
    x += dx * k - dy * arc; y += dy * k + dx * arc;
  }
  return [x, y];
}

/* ---------- One moment of the picture ---------- */
const DASH = 1, SPACE = 13;
function render(t) {
  const on = t < CLEAR, gone = 1 - span(t, CLEAR, CLEAR + .35);
  for (const k in FLAGS) stage.classList.toggle('crew-' + k, on && t >= FLAGS[k]);

  [LINE1, LINE2, LINE3].forEach(([a, b], i) => {
    const w = wires[i], k = soft(span(t, a, b)), done = w.len * k, dashed = i === 2 && t < FLAGS.built;
    let dash = `${done} 9999`;
    if (dashed) { dash = ''; for (let at = 0; at + DASH < done; at += DASH + SPACE) dash += `${DASH} ${SPACE} `; dash += '0 9999'; }
    w.g.style.opacity = k > 0 ? gone : 0;
    w.edge.style.strokeDasharray = w.core.style.strokeDasharray = dash;
    w.tip.setAttribute('transform', `translate(${w.end.x} ${w.end.y}) rotate(${w.turn}) scale(${back(span(t, b - .12, b + .25))})`);
  });

  const [lx, ly] = lensAt(t), n = lens.style;
  n.width = g.explore.w + 'px'; n.height = g.explore.h + 'px'; n.translate = `${lx}px ${ly}px`;
  lens.classList.toggle('crew-on', t > .9 && t < FLAGS.gap);

  const up = (1 - soft(span(t, ...FILL))) * 100;
  shot.style.clipPath = `inset(${on ? up : 100}% 0 0 0)`;
  soldFace.style.setProperty('--up', up + '%'); soldFace.classList.toggle('crew-fill', t > FILL[0] && t < FILL[1]);

  AGENTS.forEach((a, i) => {
    let [x, y] = place(a.id, t); x += still ? 0 : Math.sin(t * 1.7 + i * 2) * 1.6; y += still ? 0 : Math.cos(t * 1.4 + i * 3) * 1.8;
    const tap = a.taps.reduce((s, at) => s - .2 * Math.sin(Math.PI * span(t, at - .1, at + .22)), 1);
    a.cur.style.translate = `${x}px ${y}px`; a.cur.style.setProperty('--tap', tap);
    a.tag.style.translate = `${Math.min(17, g.W - x - a.wide - 8)}px ${Math.min(21, g.H - y - 38)}px`;          // the name never leaves the canvas
    const [, text, end] = on ? a.log.findLast(l => t >= l[0]) : a.log[0];
    if (a.text !== text) {
      const old = a.row.querySelector('p'), p = document.createElement('p'); p.textContent = text; if (a.text) p.className = 'crew-new';
      old.replaceWith(p); a.text = text; a.row.classList.toggle('crew-end', !!end);
    }
  });
}

/* ---------- The clock. It only runs while somebody can see it ---------- */
let t = 0, last = 0, frame = 0, started = false, inView = false, paused = false;
function tick(now) {
  t += Math.min(.05, Math.max(0, now - last) / 1000); last = now; if (t >= LOOP) t -= LOOP;
  render(t); frame = requestAnimationFrame(tick);
}
function run() {
  const go = started && inView && !paused && !document.hidden;
  if (go && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
  if (!go && frame) { cancelAnimationFrame(frame); frame = 0; }
}
if (still) t = CLEAR - .01;
const layout = () => { measure(); render(t); };
layout();
new ResizeObserver(layout).observe(stage);
document.fonts?.ready.then(layout);
if (still) stage.classList.add('crew-here');
else {
  seen(stage, () => { started = true; stage.classList.add('crew-here'); run(); }, .35);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; run(); }).observe(stage);
  document.addEventListener('visibilitychange', run);
  const btn = one('.crew-pause');
  btn.onclick = () => { paused = !paused; btn.innerHTML = paused ? G.go : G.stop; btn.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation'); run(); };
}
}
