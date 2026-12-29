/* Big letters filled with snacks and canvas parts, all drawn for this site.
   JC.letters(canvas, …) packs a word with them, blooms it open, and lets the pointer play with it. */
{
const LINE = '#5a2fc2', still = JC.still;
const P = { pink: '#ff9cc7', rose: '#ff6f9f', orange: '#ff8f3d', sun: '#ffc84a', lime: '#c5d64a', green: '#3fae78', teal: '#62cfc4', blue: '#7fb2ff', lilac: '#c9b3ff', cream: '#fff6e8', red: '#f0532d', cocoa: '#b9693c' };
const dots = (n, r, s, c, o = 0) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * 6.283; return `<circle cx="${(50 + Math.cos(a) * r).toFixed(1)}" cy="${(50 + Math.sin(a) * r).toFixed(1)}" r="${s}" fill="${c}"/>`; }).join('');
const rays = (n, a, b, w, c) => Array.from({ length: n }, (_, i) => `<path d="M50 ${50 - a}V${50 - b}" stroke="${c}" stroke-width="${w}" transform="rotate(${i / n * 360} 50 50)"/>`).join('');
const wavy = (n, r, d, fill) => { let p = ''; for (let i = 0; i <= n * 8; i++) { const a = i / (n * 8) * 6.2832, q = r + Math.cos(a * n) * d; p += `${i ? 'L' : 'M'}${(50 + Math.cos(a) * q).toFixed(1)} ${(50 + Math.sin(a) * q).toFixed(1)}`; } return `<path d="${p}Z" fill="${fill}"/>`; };
const donut = (ice, dough, bits) => `<circle cx="50" cy="50" r="46" fill="${dough}"/>${wavy(9, 38, 2.6, ice)}${bits.map((c, i) => `<path d="M50 20v7" stroke="${c}" stroke-width="5" transform="rotate(${i * 360 / bits.length + 14} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="13" fill="${LINE}"/>`;
const slice = (rind, flesh) => `<circle cx="50" cy="50" r="46" fill="${rind}"/><circle cx="50" cy="50" r="37" fill="${P.cream}" stroke="none"/>${Array.from({ length: 8 }, (_, i) => `<path d="M50 45L39.500 21Q50 13 60.500 21Z" fill="${flesh}" stroke-width="2.500" transform="rotate(${i * 45} 50 50)"/>`).join('')}`;
const cookie = (c, chip) => `${wavy(11, 44, 1.8, c)}${dots(5, 26, 6, chip)}${dots(1, 0, 6, chip)}`;
const badge = (c, inside) => `${wavy(10, 42, 4, c)}${inside}`;
const ART = [
  donut(P.pink, P.sun, ['#fff', P.red, P.teal, '#fff', P.sun, P.green, P.blue]), donut(P.teal, P.orange, ['#fff', P.rose, P.sun, '#fff', P.red]), donut(P.lilac, P.sun, ['#fff', P.orange, P.lime, '#fff', P.rose, P.teal]), donut(P.cocoa, P.sun, ['#fff', P.pink, P.lime, '#fff', P.teal]),
  slice(P.orange, P.sun), slice(P.green, P.lime), slice(P.rose, P.pink),
  cookie(P.sun, P.cocoa), cookie(P.lime, P.green), cookie(P.pink, P.rose),
  /* strawberry, and cherry */
  `<path d="M50 95C22 78 8 56 14 36 20 20 38 20 50 26 62 20 80 20 86 36 92 56 78 78 50 95Z" fill="${P.red}"/><path d="M50 27C40 26 32 18 28 10 38 8 45 11 50 16 55 11 62 8 72 10 68 18 60 26 50 27Z" fill="${P.lime}"/>${[[32, 44], [50, 42], [68, 44], [40, 60], [60, 60], [50, 76]].map(([x, y]) => `<path d="M${x} ${y}v4" stroke="#fff" stroke-width="4"/>`).join('')}`,
  `<path d="M30 62C34 36 46 18 72 8M70 58C70 36 72 22 72 8" fill="none"/><path d="M72 8C52 2 40 8 34 18 50 24 64 20 72 8Z" fill="${P.lime}"/><circle cx="28" cy="72" r="21" fill="${P.rose}"/><circle cx="71" cy="74" r="21" fill="${P.red}"/><path d="M18 68q3-8 10-8M61 70q3-8 10-8" stroke="#fff" fill="none"/>`,
  /* cupcake, pretzel, ice lolly */
  `<path d="M20 52h60l-9 40H29z" fill="${P.blue}"/><path d="M38 54l3 36M50 54v36M62 54l-3 36"/><path d="M14 54c-6-14 6-22 14-22 2-14 14-20 22-20s20 6 22 20c8 0 20 8 14 22z" fill="${P.pink}"/><circle cx="50" cy="11" r="8" fill="${P.red}"/><path d="M34 40l5 4M52 28l4 5M64 42l5-3" stroke="#fff" stroke-width="5"/>`,
  `<path d="M50 74C20 60 4 38 16 24 30 10 48 28 50 46 52 28 70 10 84 24 96 38 80 60 50 74ZM50 74L24 88M50 74L76 88" fill="none" stroke-width="19"/><path d="M50 74C20 60 4 38 16 24 30 10 48 28 50 46 52 28 70 10 84 24 96 38 80 60 50 74ZM50 74L24 88M50 74L76 88" fill="none" stroke="${P.orange}" stroke-width="12"/>`,
  `<path d="M44 66h12v28H44z" fill="${P.sun}"/><rect x="24" y="5" width="52" height="66" rx="26" fill="${P.teal}"/><path d="M24 40h52v6a26 26 0 0 1-52 0z" fill="${P.rose}"/><path d="M36 26v-2q0-8 7-8" stroke="#fff" fill="none"/>`,
  /* the canvas: a screen, a missing screen, a pin, an approval, a play button, a pointer, two joined nodes */
  `<rect x="22" y="4" width="56" height="92" rx="12" fill="#fff"/><rect x="30" y="14" width="40" height="30" rx="6" fill="${P.orange}"/><path d="M32 56h36M32 67h22" /><rect x="30" y="76" width="40" height="11" rx="5.500" fill="${P.lime}" stroke-width="3"/>`,
  `<rect x="22" y="4" width="56" height="92" rx="12" fill="${P.cream}" stroke-dasharray="9 7"/><path d="M40 40c0-15 21-14 21-1 0 9-11 9-11 19M50 69v1" stroke="${P.red}" stroke-width="7" fill="none"/>`,
  `<path d="M8 92V46a42 42 0 1 1 42 42H12z" fill="${P.sun}"/><path d="M34 40h32M34 54h20"/>`,
  badge(P.green, '<path d="M31 51l13 13 25-28" stroke="#fff" stroke-width="9" fill="none"/>'), badge(P.lilac, `<path d="M41 33l28 17-28 17z" fill="${P.red}"/>`), badge(P.blue, '<path d="M34 50h32M50 34v32" stroke="#fff" stroke-width="9"/>'),
  `<path d="M16 10l68 34-29 9-12 30z" fill="${P.rose}"/>`,
  `<path d="M34 28h14q12 0 12 12v20q0 12 12 12" fill="none" stroke-width="8"/><rect x="5" y="9" width="36" height="36" rx="10" fill="${P.lime}"/><rect x="59" y="55" width="36" height="36" rx="10" fill="${P.pink}"/>`,
  `<circle cx="50" cy="50" r="45" fill="${P.sun}"/>${rays(12, 40, 25, 5, P.orange)}<circle cx="50" cy="50" r="17" fill="${P.red}"/>`,
  `${wavy(6, 38, 8, P.teal)}<circle cx="50" cy="50" r="18" fill="${P.sun}"/>${dots(6, 10, 2.500, LINE)}`
];
const url = i => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="-3 -3 106 106"><g stroke="${LINE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${ART[i]}</g></svg>`);
const pics = ART.map((_, i) => { const m = new Image(); m.src = url(i); return m; });
const ready = Promise.all([...pics.map(m => m.decode().catch(() => {})), document.fonts?.load('900 100px "DM Sans"').catch(() => {})]);
const SMALL = [4, 5, 6, 7, 8, 9, 18, 19, 20, 23, 24];   // these still read when tiny

const UP = i => i >= 10 && i <= 22;                          // these have a right way up, so they rock instead of turning

/* Repeatable random numbers, so the letters look the same on every visit */
const dice = n => () => { n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const back = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const FONT = px => `900 ${px}px "DM Sans","Avenir Next",system-ui,sans-serif`;

/* layout(w, h) returns the letters: [{ ch, x, y, size }], y being the baseline */
JC.letters = async (cv, layout, { seed = 7, drop = false, wait = false } = {}) => {
  await ready;
  const c = cv.getContext('2d'), mask = document.createElement('canvas'), m = mask.getContext('2d');
  let L = [], bits = [], W = 0, H = 0, D = 1, t0 = still ? -1e6 : 0, on = false, go = !wait, last = 0, mx = -1e4, my = -1e4;
  function pack() {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || w === W && h === H) return;
    const first = !W; W = w; H = h; D = Math.min(devicePixelRatio || 1, 2);
    for (const k of [cv, mask]) { k.width = W * D; k.height = H * D; }
    L = layout(W, H).map((l, i) => { m.font = FONT(l.size); return { ...l, i, w: m.measureText(l.ch).width, hop: 0, vy: 0, dy: 0 }; });
    bits = [];
    /* Pack each letter by itself, so it can move with its own filling */
    const G = 4, test = document.createElement('canvas'), q = test.getContext('2d', { willReadFrequently: true });
    for (const l of L) {
      const r = dice(seed * 97 + l.i * 31), S = l.size, gw = Math.ceil(l.w / G) + 2, gh = Math.ceil(S * 1.05 / G); test.width = gw; test.height = gh; q.setTransform(1 / G, 0, 0, 1 / G, 1, 0); q.font = FONT(S); q.fillText(l.ch, 0, S * .84);
      const a = q.getImageData(0, 0, gw, gh).data, ink = []; for (let k = 3; k < a.length; k += 4) if (a[k] > 110) ink.push((k - 3) / 4);
      if (!ink.length) continue;
      const mine = []; let prev = -1;
      for (const [k, tries] of [[.105, 260], [.078, 520], [.054, 1100], [.036, 1800], [.022, 2200]]) for (let n = 0; n < tries; n++) {
        const p = ink[r() * ink.length | 0], x = (p % gw - 1 + r()) * G, y = ((p / gw | 0) + r()) * G, rad = S * k * (.88 + r() * .24);
        if (rad < 3.500 || mine.some(b => (b.x - x) ** 2 + (b.y - y) ** 2 < ((b.r + rad) * .86) ** 2)) continue;
        let art; do art = k < .06 ? SMALL[r() * SMALL.length | 0] : r() * ART.length | 0; while (art === prev); prev = art;
        mine.push({ l, x, y, r: rad, art, a: UP(art) ? (r() - .5) * 1.1 : r() * 6.283, up: UP(art), s: (r() - .5) * .5, at: l.i * 110 + (S - y) / S * 520 + r() * 240, k: 0, spin: 0 });
      }
      bits.push(...mine.sort((u, v) => u.r - v.r));
    }
    if (first && still) t0 = -1e6; paint(performance.now());
  }
  function paint(now) {
    const dt = Math.min(40, now - last || 16) / 16.7; last = now; const t = go ? now - (t0 ||= now) : 0;
    c.setTransform(D, 0, 0, D, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
    m.setTransform(D, 0, 0, D, 0, 0); m.clearRect(0, 0, W, H); m.fillStyle = LINE;
    for (const l of L) {
      const p = still ? 1 : back((t - l.i * 95) / 720); l.off = drop ? (1 - p) * H * 1.15 : 0;
      l.vy += -l.dy * .09 * dt; l.vy *= .86 ** dt; l.dy += l.vy * dt;
      l.oy = l.y - l.size * .84 + l.off + l.dy; m.font = FONT(l.size); m.fillText(l.ch, l.x, l.y + l.off + l.dy);
    }
    c.drawImage(mask, 0, 0, W, H); c.globalCompositeOperation = 'source-atop';
    for (const b of bits) {
      const k = still ? 1 : back((t - b.at - (drop ? 260 : 0)) / 560); if (k <= 0) continue;
      let x = b.l.x + b.x, y = b.l.oy + b.y; const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy), near = Math.max(0, 1 - d / 150);
      b.k += (near - b.k) * .14 * dt; b.spin += (b.s * .018 + b.k * .07 * Math.sign(b.s)) * dt; if (d > 1) { x += dx / d * b.k * 9; y += dy / d * b.k * 9; }
      const r = b.r * k * (1 + b.k * .32) * 1.04, turn = b.a + (b.up ? Math.sin(b.spin * 2) * .28 : b.spin), z = Math.cos(turn) * D, n = Math.sin(turn) * D;
      c.setTransform(z, n, -n, z, x * D, y * D); c.drawImage(pics[b.art], -r, -r, r * 2, r * 2);
    }
  }
  const tick = now => { if (!on) return; paint(now); requestAnimationFrame(tick); };
  new ResizeObserver(pack).observe(cv); pack();
  if (still) return;
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) requestAnimationFrame(tick); }).observe(cv);
  if (wait) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); go = true; } }, { threshold: .3 }).observe(cv);
  const area = cv.closest('section'); let over = null;
  area.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return; const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top;
    const l = L.find(l => mx > l.x && mx < l.x + l.w && my > l.y - l.size * .75 && my < l.y + l.size * .1); if (l && l !== over && drop) l.vy -= l.size * .022; over = l;
  });
  area.addEventListener('pointerleave', () => { mx = my = -1e4; over = null; });
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left; const l = L.find(l => x > l.x && x < l.x + l.w); if (l && drop) l.vy -= l.size * .035; });
};

/* Loose snacks at the corner of a box: data-bunch="art,x,y,size,turn;…" */
document.querySelectorAll('[data-bunch]').forEach(el => {
  el.innerHTML = el.dataset.bunch.split(';').map((t, i) => { const [a, x, y, z, r] = t.split(',').map(Number); return `<img src="${url(a)}" alt="" style="left:${x}px;top:${y}px;width:${z}px;--r:${r}deg;--i:${i}">`; }).join('');
  if (!still) { el.classList.add('wait'); JC.seen(el, () => el.classList.remove('wait'), .3); }
});

/* The last big words */
const close = document.getElementById('big');
JC.letters(close, (w, h) => {
  const c = close.getContext('2d'), words = w < 700 ? ['start', 'here'] : ['start here'], out = []; c.font = FONT(100); c.letterSpacing = '0px';
  const track = -.018, wide = t => [...t].reduce((n, ch) => n + c.measureText(ch).width / 100 + track, -track), size = Math.min((w - (w < 700 ? 28 : 56)) / Math.max(...words.map(wide)), h / words.length / .9);
  words.forEach((t, k) => { let x = (w - wide(t) * size) / 2; for (const ch of t) { if (ch !== ' ') out.push({ ch, x, y: h - size * .07 - (words.length - 1 - k) * size * .86, size }); x += (c.measureText(ch).width / 100 + track) * size; } });
  return out;
}, { seed: 11, drop: true, wait: true });
}
