/* The line: five coloured strands, one for each kind of screen.
   Loose in the hero, joined once the screens are on the canvas, and writing the last words of the page.
   Strands can be plucked with the pointer, like strings. */
{
const { still } = JC;
const COLOURS = JC.COLOURS = ['#ff6fae', '#ffc933', '#3d8bff', '#ff7a2b', '#1fae74'];
const smooth = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); }, out = k => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const pen = document.createElementNS('http://www.w3.org/2000/svg', 'path');

/* n points spread evenly along a path */
JC.trace = (d, n) => { pen.setAttribute('d', d); const len = pen.getTotalLength(), x = new Float32Array(n), y = new Float32Array(n); for (let i = 0; i < n; i++) { const p = pen.getPointAtLength(len * i / (n - 1)); x[i] = p.x; y[i] = p.y; } return { x, y, n, len }; };
const lengthOf = d => { pen.setAttribute('d', d); return pen.getTotalLength(); };
/* A smooth line through a few points */
JC.through = p => p.reduce((d, q, i) => { if (!i) return `M${q}`; const a = p[i - 2] || p[i - 1], b = p[i - 1], c = p[i + 1] || q, k = 5.2; return d + `C${b[0] + (q[0] - a[0]) / k} ${b[1] + (q[1] - a[1]) / k} ${q[0] - (c[0] - b[0]) / k} ${q[1] - (c[1] - b[1]) / k} ${q}`; }, '');
/* Five lanes side by side along one path */
JC.lanes = (t, w) => [0, 1, 2, 3, 4].map(k => {
  const x = new Float32Array(t.n), y = new Float32Array(t.n), o = (k - 2) * w;
  for (let i = 0; i < t.n; i++) { const a = Math.max(0, i - 1), b = Math.min(t.n - 1, i + 1), dx = t.x[b] - t.x[a], dy = t.y[b] - t.y[a], l = Math.hypot(dx, dy) || 1; x[i] = t.x[i] - dy / l * o; y[i] = t.y[i] + dx / l * o; }
  return { x, y, n: t.n };
});

/* build(w, h) returns { w: strand width, strokes: [{ lanes, from, part, at, for, group, bare }] }. Where a line crosses itself, the part on top gets an edge in the colour of the ground; bare leaves that out. part: how much of each loose strand shows, as [from, to] */
JC.lines = (cv, build, { wait = false, area = cv.parentElement, colours = COLOURS, round = false, after = null } = {}) => {
  const c = cv.getContext('2d'); let S = [], T = 10, W = 0, H = 0, D = 1, t0 = 0, go = !wait || still, on = false, raf = 0, last = 0, px = -1e4, py = -1e4, joinAt = 0, busy = true, turn = {};
  const ground = () => { let e = cv; while (e && /rgba\(.*, 0\)|transparent/.test(getComputedStyle(e).backgroundColor)) e = e.parentElement; return e ? getComputedStyle(e).backgroundColor : '#fff'; };
  let paper = '#fff';
  function size(force) {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h || !force && w === W && h === H) return;
    const again = W > 0 && t0; W = w; H = h; D = Math.min(devicePixelRatio || 1, 2); cv.width = W * D; cv.height = H * D; paper = ground();
    const b = build(W, H); T = b.w; S = b.strokes; for (const s of S) { s.v = s.lanes.map(l => new Float32Array(l.n)); s.o = s.lanes.map(l => new Float32Array(l.n)); if (again) s.at = -1e5; }
    kick();
  }
  const kick = () => { busy = true; if (!raf && (on || still || !last)) raf = requestAnimationFrame(frame); };
  function path(l, o, from, m, to, start = 0) {         // one strand, from one share of its length up to another
    const n = l.n, a0 = start * (n - 1), end = Math.min(n - 1, to * (n - 1)), X = i => m < 1 ? from.x[i] + (l.x[i] - from.x[i]) * m : l.x[i], Y = i => m < 1 ? from.y[i] + (l.y[i] - from.y[i]) * m : l.y[i];
    const spot = i => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X(b) - X(a), dy = Y(b) - Y(a), q = Math.hypot(dx, dy) || 1; return [X(i) - dy / q * o[i], Y(i) + dx / q * o[i]]; };
    const share = f => { const a = Math.floor(f), p = spot(a); if (a === f) return p; const q = spot(a + 1), k = f - a; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
    /* Curves from the middle of one piece to the middle of the next, so a bend with few points in it is still round */
    let i = Math.floor(a0) + 1, p = i < end ? spot(i) : share(end); c.beginPath(); c.moveTo(...share(a0));
    while (i < end) { const q = ++i < end ? spot(i) : share(end); if (i < end) c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); else c.quadraticCurveTo(...p, ...q); p = q; }
    c.lineTo(...p);
  }
  function frame(now) {
    raf = 0; const dt = Math.min(2, (now - last) / 16.7 || 1); last = now; if (go) t0 ||= now;
    const t = still ? 1e6 : t0 ? now - t0 : -1; let live = false;
    c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, W, H); c.lineJoin = 'round';
    for (const s of S) {
      const from = s.from && !still, m = k => !from ? 1 : joinAt ? smooth((now - joinAt - k * 70) / 1500) : 0, p = k => out((t - s.at - k * 55) / s.for);
      if (p(4) < 1 || from && joinAt && m(4) < 1) live = true;
      s.lanes.forEach((l, k) => {
        const o = s.o[k], v = s.v[k]; let e = 0;
        for (let i = 0; i < l.n; i++) { const f = 0.24 * ((o[i - 1] ?? 0) + (o[i + 1] ?? 0) - 2 * o[i]) - .035 * o[i]; v[i] = (v[i] + f * dt) * .955 ** dt; }
        for (let i = 0; i < l.n; i++) { o[i] += v[i] * dt; const a = Math.abs(o[i]) + Math.abs(v[i]); if (a > e) e = a; }
        if (e > .06) live = true; else { o.fill(0); v.fill(0); }
      });
      const loose = from && m(0) < 1; c.lineCap = loose || round ? 'round' : 'butt';
      if (!loose && !s.bare) { const q = p(4); if (q > 0) { path(s.lanes[2], s.o[2], s.from?.[2], 1, q); c.strokeStyle = paper; c.lineWidth = T * 5 + T * .9; c.lineCap = 'butt'; c.stroke(); } }
      s.lanes.forEach((l, k) => {
        const q = p(k); if (q <= 0) return; const mk = m(k), col = colours[(k + (turn[s.group] || 0)) % 5], [a, b] = s.part?.[k] ?? [0, 1], a1 = a * (1 - mk), b1 = b + (1 - b) * mk; path(l, s.o[k], s.from?.[k], mk, a1 + (b1 - a1) * q, a1);
        if (loose) { c.strokeStyle = paper; c.lineWidth = T * 1.55; c.stroke(); }
        c.strokeStyle = col; c.lineWidth = T + (loose ? 0 : .7); c.stroke();
      });
    }
    if (after && !still && joinAt && now - joinAt > 1900) { after(c, now - joinAt - 1900, T); live = true; }
    busy = live; if (live && on) raf = requestAnimationFrame(frame);
  }
  const begin = () => { new ResizeObserver(() => size()).observe(cv); size(); };
  /* Measuring the letters takes a while, so a line further down waits until it is nearly in view */
  if (wait && !still) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); begin(); } }, { rootMargin: '100% 0px' }).observe(cv); else begin();
  const api = { join() { if (!joinAt) { joinAt = still ? 1 : performance.now(); kick(); } }, redo: () => size(true), get done() { return !busy; } };
  if (still) return api;
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) kick(); }).observe(cv);
  if (wait) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); go = true; kick(); } }, { threshold: .4 }).observe(cv);
  const near = (x, y, r) => { let best, d0 = r * r; for (const s of S) { const l = s.lanes[2]; for (let i = 0; i < l.n; i += 2) { const d = (l.x[i] - x) ** 2 + (l.y[i] - y) ** 2; if (d < d0) { d0 = d; best = s; } } } return best; };
  area.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, mx = x - px, my = y - py; px = x; py = y;
    if (Math.abs(mx) + Math.abs(my) > 300) return; const R = Math.max(58, T * 4); let hit = false;
    for (const s of S) s.lanes.forEach((l, k) => { const src = s.from && !joinAt ? s.from[k] : l, v = s.v[k];
      for (let i = 1; i < l.n - 1; i++) { const dx = src.x[i] - x, dy = src.y[i] - y, d = dx * dx + dy * dy; if (d > R * R) continue;
        const ax = src.x[i + 1] - src.x[i - 1], ay = src.y[i + 1] - src.y[i - 1], q = Math.hypot(ax, ay) || 1, push = (-ay * mx + ax * my) / q; v[i] += Math.max(-14, Math.min(14, push)) * .15 * (1 - Math.sqrt(d) / R); hit = true; } });
    if (hit) kick();
  });
  area.addEventListener('pointerdown', e => {            // press a letter: it is drawn again, with its colours moved along
    const r = cv.getBoundingClientRect(), s = near(e.clientX - r.left, e.clientY - r.top, T * 5); if (!s || s.group == null || !t0) return;
    turn[s.group] = (turn[s.group] || 0) + 1; const mine = S.filter(q => q.group === s.group), first = Math.min(...mine.map(q => q.was ??= q.at)); mine.forEach(q => { q.at = performance.now() - t0 + (q.was - first) * .5; }); kick();
  });
  return api;
};

/* ---------- Behind the stages: the same line, each time another way round the window ---------- */
const ROUND = {                                         // w, h: the stage. l, r: the middle of the room left and right of the window, t, b: above its bar and under it. q: how round a corner is
  explore: ({ w, h, l, r, t, b, q, small }) => small ? `M-20 ${t}H${w * .58}a${q} ${q} 0 0 1 ${q} ${q}V${b - q}a${q} ${q} 0 0 0 ${q} ${q}H${w + 20}` : `M-30 ${h * .7}H${w * .5}V${h * .46}H${r - q}A${q} ${q} 0 0 0 ${r} ${h * .46 - q}V${t + q}A${q} ${q} 0 0 0 ${r - q} ${t}H${w * .58}a${q} ${q} 0 0 0 ${-q} ${q}v${q}`,
  show: ({ w, h, l, r, t, b, q, small }) => small ? `M-20 ${b}H${w * .24}a${q} ${q} 0 0 0 ${q} ${-q}V${t + q}a${q} ${q} 0 0 1 ${q} ${-q}H${w + 20}` : `M${l} ${h + 30}V${h * .36 + q}a${q} ${q} 0 0 1 ${q} ${-q}H${r - q}a${q} ${q} 0 0 0 ${q} ${-q}V-30`,
  finish: ({ w, h, r, t, b, q, small }) => small ? `M-20 ${b}H${w * .62}a${q} ${q} 0 0 0 ${q} ${-q}V${t + q}a${q} ${q} 0 0 0 ${-q} ${-q}H-20` : `M-30 ${b}H${r - q}a${q} ${q} 0 0 0 ${q} ${-q}V${h * .34 + q}a${q} ${q} 0 0 0 ${-q} ${-q}h${-q}`,
  client: ({ w, h, l, t, b, q, small }) => small ? `M-20 ${t}H${w * .38}a${q} ${q} 0 0 1 ${q} ${q}V${b - q}a${q} ${q} 0 0 0 ${q} ${q}H${w + 20}` : `M${w * .42} -30V${t - q > 0 ? t - q : 0}a${q} ${q} 0 0 1 ${-q} ${q}H${l + q}a${q} ${q} 0 0 0 ${-q} ${q}V${h * .6 - q}a${q} ${q} 0 0 0 ${q} ${q}H${w + 30}`
};
document.querySelectorAll('.stage').forEach(stage => {
  const live = stage.querySelector('.live'), top = stage.querySelector('.tell');
  JC.lines(stage.querySelector('.strands'), (w, h) => {
    const small = w < 620, l = live.offsetLeft / 2, r = w - l, t = top.offsetTop / 2, b = (h + live.offsetTop + live.offsetHeight) / 2, u = small ? 5.5 : Math.max(6.5, Math.min(8, w / 150)), d = ROUND[stage.id.slice(6)]({ w, h, l, r, t, b, small, q: small ? 34 : Math.max(52, u * 8) });
    return { w: u, strokes: [{ lanes: JC.lanes(JC.trace(d, 220), u), at: 0, for: 1900, bare: true }] };
  }, { wait: true });
});

/* ---------- The last words, each letter one or two strokes. Units are one line thick; 0 is the middle of the bottom curve ---------- */
const LETTER = {
  S: [3.65, 'M{in},0H1.9A1.25 1.25 0 0 0 1.9-2.5H1.75A1.25 1.25 0 0 1 1.75-5H3.4'],
  t: [2.9, 'M1.3-5V-1.2A1.2 1.2 0 0 0 2.5 0H{out}', 'M0-3.2H2.9'],
  a: [4.2, 'M3.7-1.6A1.6 1.6 0 0 0 .5-1.6A1.6 1.6 0 0 0 3.7-1.6', 'M3.7-3.7V.5'],
  r: [2.6, 'M.5 .5V-1.9A1.3 1.3 0 0 1 1.8-3.2H2.6'],
  h: [4.2, 'M.5 .5V-1.6A1.6 1.6 0 0 1 3.7-1.6V.5', 'M.5 .5V-6'],
  e: [4.2, 'M.6-1.6H3.6', 'M3.7-1.1V-1.6A1.6 1.6 0 0 0 .5-1.6A1.6 1.6 0 0 0 2.1 0H{out}']
};
const GAP = { St: .35, ta: .3, ar: .55, rt: .2, he: .5, er: .55, re: .2 };
const wide = t => [...t].reduce((n, ch, i) => n + LETTER[ch][0] + (GAP[ch + t[i + 1]] ?? 0), 0);
const big = document.getElementById('big');
JC.closing = JC.lines(big, (w, h) => {
  const rows = w <= 900 ? ['Start', 'here'] : ['Start here'], pad = w <= 900 ? 20 : Math.max(34, w * .045), space = 1.7;
  const len = r => r.split(' ').reduce((n, t, i) => n + wide(t) + (i ? space : 0), 0), u = Math.min((w - pad * 2) / Math.max(...rows.map(len)), h / (rows.length * 7.3 - .2)), strokes = []; let at = 0;
  rows.forEach((row, ri) => {
    let x = (w - len(row) * u) / 2, prev = ''; const y = h - u * .6 - (rows.length - 1 - ri) * u * 7.3, all = [...row];
    all.forEach((ch, i) => {
      if (ch === ' ') { x += space * u; return; }
      const [wd, ...ds] = LETTER[ch], first = i === 0 || all[i - 1] === ' ' && 0, lastOne = i === all.length - 1;
      ds.forEach((d, j) => {
        const dd = d.replace('{in}', first ? -x / u - .5 : .2).replace('{out}', lastOne ? (w - x) / u + .5 : ch === 'e' ? 3.6 : 2.9), l = lengthOf(dd), t = JC.trace(dd, Math.max(12, Math.round(l * 7)));
        for (let k = 0; k < t.n; k++) { t.x[k] = x + t.x[k] * u; t.y[k] = y + t.y[k] * u; }
        strokes.push({ lanes: JC.lanes(t, u / 5), at: at + j * 160, for: 500 + l * 42, group: strokes.length && j ? strokes.at(-1).group : ri * 20 + i });
      });
      x += (wd + (GAP[ch + all[i + 1]] ?? 0)) * u; at += 210;
    });
  });
  return { w: u / 5, strokes };
}, { wait: true, area: big.closest('section') });
}
