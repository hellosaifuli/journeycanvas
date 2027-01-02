/* Hero: four loose screens and five loose strands lie around the heading. Throw the screens at the canvas and it all becomes one journey.
   This runs before the demo window is there, so nobody waits for the hero. What needs the window waits for `demo`. */
(() => {
  const { $, still, seen } = JC, host = $('sb'), hero = document.querySelector('.ha'), layer = $('loose'), fan = hero.querySelector('.fan'), ab = $('ab');
  const order = ['explore', 'search', 'event', 'tickets'], cards = {};
  const HEAD = 28, NAME = { explore: 'Explore', search: 'Search', event: 'Event', tickets: 'Tickets' };   // HEAD: the name strip on top of a loose screen
  const size = () => { const w = innerWidth <= 640 ? 86 : 112; return [w, w * 812 / 375 + HEAD]; };
  let on = false, idle = 0, flying = false;
  const demo = new Promise(r => { JC.demoReady = r; });

  const wide = () => innerWidth >= 1100;                // room beside the words. On a smaller window everything lies under them, in .art
  const at = el => { const h = hero.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height }; };
  /* Where the words really are, because a centered heading is as wide as the page. h and a: the room left of the heading, and left of what stands under it */
  const inked = el => { const r = document.createRange(); r.selectNodeContents(el); return at(r); };
  const room = () => { const [h1, lead, acts] = ['h1', '.lead', '.acts-row'].map(s => inked(hero.querySelector(s))), d = at($('demo')); return { W: hero.clientWidth, h: h1.x - 14, a: Math.min(lead.x, acts.x) - 14, under: h1.y + h1.h, low: acts.y + acts.h, d: d.y }; };
  const TURN = [-9, 6, -6, 9], rad = Math.PI / 180;
  function rest(k, i) {                                 // where a loose screen lies
    const [w, h] = size(); if (!wide()) return band(w, h, i);
    /* Two on each side: the outer one high, beside the heading. The inner one low, where the lines are shorter */
    const r = room(), inner = i === 1 || i === 2, t = TURN[i] * rad, across = w * Math.cos(t) + h * Math.abs(Math.sin(t)), down = h * Math.cos(t) + w * Math.abs(Math.sin(t));
    const f = Math.min(1.2, (r.h - 8) / across, (r.d - 20) * .6 / down), x = inner ? Math.max(r.a - across * f / 2 - (r.a - across * f) * .22, across * f / 2) : Math.max(r.h * .46, across * f / 2 + 6), y = inner ? r.d + 10 - down * f / 2 : 14 + down * f / 2 + (i ? 16 : 0);
    return { x: (i < 2 ? x : r.W - x) - w / 2, y: y - h / 2, r: TURN[i], f };
  }
  function band(w, h, i) {                              // side by side, high and low by turns
    const b = at(fan), low = i % 2, f = Math.min(1.25, b.h * .74 / h, b.w * .3 / w), step = (b.w - w * f) / 3;
    return { x: b.x + w * f / 2 + i * step - w / 2, y: (low ? b.y + b.h - h * f / 2 : b.y + h * f / 2) - h / 2, r: TURN[i], f };
  }
  function lay() {
    if (!on) return;
    order.forEach((k, i) => {
      const c = cards[k]; if (!c || c.fly || c.held) return;
      const [w, h] = size(); c.style.width = w + 'px'; c.style.height = h + 'px';
      if (!c.dropped) Object.assign(c, rest(k, i)); set(c);
    });
  }
  const set = c => { c.style.translate = `${c.x}px ${c.y}px`; c.style.rotate = c.r + 'deg'; c.style.scale = c.f; };

  async function fly(k, delay = 0) {
    const c = cards[k]; if (!c || c.fly) return;
    clearTimeout(idle); c.fly = true; await demo; await JC.ready(); await JC.wait(delay); if (!cards[k]) return;
    const t = JC.face(k); if (!t) return drop(k);      // somebody opened another page meanwhile, so there is nowhere to land
    /* From here on the mouse has no say: not the shift that follows it, and not the hover */
    const m = new DOMMatrix(getComputedStyle(c).transform); c.x += m.e; c.y += m.f; set(c); Object.assign(c.style, { transform: 'none', animation: 'none', pointerEvents: 'none' }); c.classList.add('away');
    /* The picture has to land exactly on the screen that is waiting for it, hidden, on the canvas */
    const h = hero.getBoundingClientRect(), w = c.offsetWidth, f = t.width / w, x = t.left - h.left - (w - t.width) / 2, y = t.top - h.top + c.offsetHeight * f / 2 - HEAD * f - c.offsetHeight / 2, top = Math.min(c.y, y) - 46;
    const a = c.animate([
      { translate: `${c.x}px ${c.y}px`, rotate: c.r + 'deg', scale: c.f, easing: 'cubic-bezier(.3,0,.6,1)' },
      { translate: `${c.x + (x - c.x) * .45}px ${top}px`, rotate: -c.r * .6 + 'deg', scale: Math.max(c.f, f) * 1.05, offset: .42, easing: 'cubic-bezier(.4,0,.5,1)' },
      { translate: `${x}px ${y}px`, rotate: '0deg', scale: f }
    ], { duration: 640, fill: 'forwards' });
    await a.finished.catch(() => {}); drop(k);
  }
  const loose = () => Object.keys(cards);
  const drop = k => { if (!cards[k]) return; cards[k].remove(); delete cards[k]; JC.hide(loose()); JC.guide(); if (!loose().length) tidy(); };
  async function all() {
    if (flying) return; flying = true;
    try { await Promise.all(order.filter(k => cards[k]).map((k, i) => fly(k, i * 230))); } finally { flying = false; }
  }
  const tidy = () => { clearTimeout(idle); ab.classList.add('joined'); line.join(); if (!still) setTimeout(() => near.observe(ab), 1900); };   // every screen is on the canvas: the strands become one line

  function make(k) {
    const c = document.createElement('div'), img = Object.assign(new Image(375, 812), { src: `demo/app/${k}.webp`, draggable: false });
    c.className = 'card'; c.dataset.k = k; img.alt = ''; c.innerHTML = `<b>${NAME[k]}</b>`;
    c.append(img); layer.append(c); cards[k] = c;
    c.addEventListener('pointerdown', e => {
      if (e.button || c.fly) return; clearTimeout(idle);
      if (e.pointerType === 'touch') return;             // touch: a tap sends it, a swipe still scrolls the page
      e.preventDefault(); c.setPointerCapture(e.pointerId); c.held = true;
      const sx = e.clientX - c.x, sy = e.clientY - c.y, x0 = e.clientX, y0 = e.clientY; let far = false, lx = x0;
      const win = hero.querySelector('.win'), over = v => { const r = win.getBoundingClientRect(); return v.clientX > r.left && v.clientX < r.right && v.clientY > r.top - 20; };
      const move = v => {
        far ||= Math.hypot(v.clientX - x0, v.clientY - y0) > 5; if (!far) return;
        c.classList.add('held'); c.x = v.clientX - sx; c.y = v.clientY - sy; c.r = Math.max(-14, Math.min(14, (v.clientX - lx) * 1.4)); lx = v.clientX; set(c);
        host.classList.toggle('hot', over(v));
      };
      const up = v => {
        c.removeEventListener('pointermove', move); c.held = false; c.classList.remove('held'); host.classList.remove('hot');
        if (!far || over(v)) return void fly(k);
        c.dropped = true; c.r = 4; set(c);
      };
      c.addEventListener('pointermove', move); c.addEventListener('pointerup', up, { once: true }); c.addEventListener('pointercancel', up, { once: true });
    });
    c.addEventListener('click', e => { if (e.pointerType === 'touch') fly(k); });
  }
  hero.addEventListener('pointermove', e => {           // they shift a little with the mouse, nearest most
    if (!on || e.pointerType !== 'mouse' || !Object.keys(cards).length) return;
    layer.style.setProperty('--px', (e.clientX / innerWidth - .5).toFixed(3)); layer.style.setProperty('--py', (e.clientY / innerHeight - .5).toFixed(3));
  });
  new ResizeObserver(lay).observe(hero); document.fonts?.ready.then(lay);

  /* Loose, the strands wander down one side of the words, under them and up the other side, and two of them end nowhere. They never cross the words.
     Joined, they come in from the left, run side by side past every screen, and go down into the demo. */
  const around = ({ W, h, a, low, d }) => {             // x: l and r count from the left and the right edge, in shares of the room beside the heading. y: a share of the height, and b is the room under the buttons
    const l = k => h * k, r = k => W - h * k, y = k => d * k, b = k => low + (d - low) * k;
    return [
      [[-40, y(.2)], [l(.34), y(.08)], [l(.86), y(.26)], [l(.5), y(.56)], [a * .8, y(.84)], [W * .36, b(.72)], [W * .5, b(.42)], [W * .62, b(.6)], [W - a * .86, y(.72)], [r(.86), y(.46)], [r(.3), y(.3)], [W + 40, y(.42)]],
      [[l(.62), -30], [l(.9), y(.14)], [l(.3), y(.36)], [l(.24), y(.7)], [a * .7, y(.97)], [W * .4, b(.5)], [W * .47, b(.72)], [W * .6, b(.5)], [W - a * .7, y(.94)], [r(.3), y(.7)], [W + 40, y(.6)]],
      [[-40, y(.62)], [l(.5), y(.74)], [a * .9, y(.72)], [W * .36, b(.5)], [W * .54, b(.78)], [W - a * .96, y(.9)], [r(.72), y(.66)], [r(.16), y(.56)], [r(.2), y(.16)], [r(.7), -30]],
      [[-40, y(.94)], [l(.7), y(.88)], [a * .98, y(.98)], [W * .44, b(.62)], [W * .6, b(.46)], [W - a * .8, y(.98)], [r(.5), y(.84)], [W + 40, y(.9)]],
      [[-40, y(.34)], [l(.6), y(.5)], [a * .7, y(.92)], [W * .4, b(.7)], [W * .55, b(.5)], [W * .64, b(.8)], [W - a * .7, y(.8)], [r(.98), y(.6)], [r(.5), y(.42)], [r(.88), y(.14)], [r(.36), y(.05)], [W + 40, y(.16)]]
    ];
  };
  const PART = [[0, 1], [0, .53], [0, 1], [0, 1], [.46, 1]];   // how much of each shows while it's loose
  /* Points shared out the way they are on the road: as many beside the heading on the left, under the words, and on the right. So every strand keeps to its own side on its way to the line, and doesn't sweep over the words */
  const share = (p, road, [i, j], { W, h }) => {
    const t = JC.trace(JC.through(p), 700), n = road.n, x = new Float32Array(n), y = new Float32Array(n); let a = 0, b; while (t.x[a] < h) a++; b = a; while (t.x[b] < W - h) b++;
    for (let q = 0; q < n; q++) { const f = q <= i ? a * q / i : q <= j ? a + (b - a) * (q - i) / (j - i) : b + (t.n - 1 - b) * (q - j) / (n - 1 - j), g = Math.min(t.n - 2, Math.floor(f)), k = f - g; x[q] = t.x[g] + (t.x[g + 1] - t.x[g]) * k; y[q] = t.y[g] + (t.y[g + 1] - t.y[g]) * k; }
    return { x, y, n };
  };
  /* On a smaller window the same happens in .art, and these are shares of it */
  const under = phone => [
    [[1.5, .08], [1.05, .15], [.86, .34], [.62, .12], [.4, .27], [.2, .09], [-.1, .26]],
    [[1.5, .5], [1.1, .62], [.9, .4], [.66, .56], [.72, .84], [.98, .8], [1.1, .98]],
    phone ? [[-.4, .5], [-.05, .34], [.2, .5], [.46, .36], [.56, .62], [.4, .84], [.2, .7]] : [[-.1, .6], [.1, .42], [.3, .3], [.5, .46], [.34, .7], [.14, .62], [.06, .86]],
    [[1.5, .84], [1.12, .9], [.8, .96], [.56, .74], [.36, .94], [.14, .8], [-.1, .96]],
    [[1.5, .28], [1.16, .32], [1.02, .52], [.78, .24], [.5, .33], [.36, .56], [.1, .33]]
  ];
  /* Then somebody takes the journey: a yellow dot rides the line, and gets stuck where a screen is missing. Two laps, counted while the line is in view */
  let trip = null, lap = -1, passed = 0, t = 0, last = 0, raf = 0;
  const dot = document.createElement('div'); dot.style.cssText = 'position:absolute;left:0;top:0;border:solid #0d3b33;border-radius:50%;background:#ffc933;pointer-events:none';
  const near = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) { last = performance.now(); raf = requestAnimationFrame(ride); } });
  function ride(now) {
    t += Math.max(0, Math.min(50, now - last)); last = now;
    const { road, stops, u } = trip, step = road.len / (road.n - 1), speed = Math.max(.26, road.len / 6200), total = road.len / speed + 1300 + 2600, n = Math.floor(t / total); if (n !== lap) { lap = n; passed = 0; }
    if (lap > 1) { near.disconnect(); return dot.remove(); }
    raf = requestAnimationFrame(ride); let left = t - n * total, i = 0;
    for (const s of stops) { const need = (s.i - i) * step / speed; if (left < need) break; left -= need; i = s.i; const k = stops.indexOf(s); if (passed === k) { passed++; s.el.animate(s.wait ? [{ rotate: '0deg' }, { rotate: '-7deg' }, { rotate: '6deg' }, { rotate: '-5deg' }, { rotate: '3deg' }, { rotate: '0deg' }] : [{ scale: 1 }, { scale: 1.14 }, { scale: 1 }], { duration: s.wait ? 650 : 380, easing: 'ease-out' }); } if (left < s.wait) { left = 0; break; } left -= s.wait; }
    const f = Math.min(road.n - 1, i + left * speed / step), a = Math.floor(f), b = Math.min(road.n - 1, a + 1), x = road.x[a] + (road.x[b] - road.x[a]) * (f - a), y = road.y[a] + (road.y[b] - road.y[a]) * (f - a);
    const r = u * 1.4; if (!dot.parentNode) $('line').after(dot); dot.hidden = f >= road.n - 1;
    dot.style.width = dot.style.height = r * 2 + 'px'; dot.style.borderWidth = u * .5 + 'px'; dot.style.translate = `${x - r}px ${y - r}px`;
  }
  const line = JC.lines($('line'), W => {
    const a = at(ab), n = 170, small = a.w < 520, d = at(hero.querySelector(innerWidth <= 900 ? '.steps' : '.deck')), down = d.y + 30, rm = room();
    let u, road, spots, turns;                               // u: how thick one strand is. spots: the stops along the line, where each screen belongs, and the one nobody built
    if (wide()) {
      u = Math.max(10, Math.min(14, W / 110)); const r = u * 6, x = Math.max(r + 4, rm.h * .46), y0 = Math.max(u * 4, rm.under * .5), y = (rm.low + rm.d) / 2, e = W - Math.max(rm.h * .7, 150), l = x + r + 70, m = (e - r - 84 - l) / 4;
      road = `M-40 ${y0}H${x - r}A${r} ${r} 0 0 1 ${x} ${y0 + r}V${y - r}A${r} ${r} 0 0 0 ${x + r} ${y}H${e - r}A${r} ${r} 0 0 1 ${e} ${y + r}V${Math.max(down, y + r + 1)}`;
      turns = [x + r, e - r]; spots = { explore: [l, y], search: [l + m, y], event: [l + m * 2, y], soldout: [l + m * 3, y], tickets: [l + m * 4, y] };
    } else if (!small) {                                // two rows, and the missing screen in the bend
      u = Math.max(9, Math.min(13, W / 68)); const r = a.h * .25, y1 = a.y + u * 4.4, y2 = y1 + r * 2, e = W - a.x - r - 70, x = W / 2, q = r * .8;
      road = `M-40 ${y1}H${e}A${r} ${r} 0 0 1 ${e} ${y2}H${x + q}A${q} ${q} 0 0 0 ${x} ${y2 + q}V${Math.max(down, y2 + q + 1)}`;
      spots = { explore: [W * .16, y1], search: [W * .4, y1], event: [W * .64, y1], soldout: [e + r, y1 + r], tickets: [(e + x + q) / 2, y2] };
    } else {                                            // a phone: three short rows
      u = 8; const r = a.h * .17, y1 = a.y + u * 5, y2 = y1 + r * 2, y3 = y2 + r * 2, l = a.x + r + u * 2.6, e = a.x + a.w - r - u * 2.6, x = W / 2, run = k => a.x + a.w * k;
      road = `M${W + 40} ${y1}H${l}A${r} ${r} 0 0 0 ${l} ${y2}H${e}A${r} ${r} 0 0 1 ${e} ${y3}H${x + r}A${r} ${r} 0 0 0 ${x} ${y3 + r}V${Math.max(down, y3 + r + 1)}`;
      spots = { explore: [run(.76), y1], search: [run(.3), y1], event: [run(.26), y2], soldout: [run(.68), y2], tickets: [run(.74), y3] };
    }
    road = JC.trace(road, n);
    ab.querySelectorAll('.stop').forEach(s => { const [x, y] = spots[s.dataset.k]; s.style.left = x - a.x + 'px'; s.style.top = y - a.y + 'px'; });
    trip = { road, u, stops: ['explore', 'search', 'event', 'soldout', 'tickets'].map(k => {
      const el = ab.querySelector(`[data-k=${k}]`); let best = 0, d0 = 1e9; for (let i = 0; i < road.n; i++) { const d = (road.x[i] - spots[k][0]) ** 2 + (road.y[i] - spots[k][1]) ** 2; if (d < d0) { d0 = d; best = i; } }
      if (k === 'soldout') best -= Math.round((u * 1.4 + 4 + (wide() || small ? el.offsetWidth : el.offsetHeight) / 2) / (road.len / (road.n - 1)));   // the rider gets stuck just before it
      return { i: best, el, wait: k === 'soldout' ? 1300 : 0 };
    }) };
    const turn = k => { let i = 0; while (road.x[i] < turns[k]) i++; return i; };
    const from = wide() ? around(rm).map(p => share(p, road, [turn(0), turn(1)], rm)) : under(small).map(p => JC.trace(JC.through(p.map(([x, y]) => [a.x + x * a.w, a.y + y * a.h])), n));
    return { w: u, strokes: [{ lanes: JC.lanes(road, u), from, part: wide() ? PART : null, at: 150, for: 1500, bare: true }] };
  }, { area: hero });

  if (still) return void tidy();        // no flights: the screens are already in place
  on = true; order.forEach(make); lay();
  Object.assign(JC, { placeAll: all, loose: () => loose().length > 0, dropLoose: () => order.forEach(drop) });
  $('next').onclick = () => demo.then(() => $('next').click());   // pressed too early: demo.js has its own press by then
  demo.then(() => {
    JC.follow(() => { if (!host.classList.contains('flying')) order.filter(k => cards[k] && JC.card(k)).forEach(drop); });   // somebody added this one from the sidebar
    /* By themselves they only fly to a canvas that shows, not while somebody reads a story */
    const auto = () => { idle = setTimeout(() => { if (!document.hidden && JC.here()) all(); else auto(); }, 4200); }, go = () => JC.here() && all();
    auto();
    for (const type of ['pointerdown', 'keydown']) host.addEventListener(type, e => { if (e.isTrusted) clearTimeout(idle); }, true);   // somebody is at work in the window, so nothing moves by itself
    seen(host, () => { if (scrollY > 60) go(); else addEventListener('scroll', go, { once: true, passive: true }); }, .4);
  });
})();
