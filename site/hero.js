/* Hero: four loose screens lie among five loose strands. Throw them at the canvas and it all becomes one journey.
   This runs before the demo window is there, so nobody waits for the hero. What needs the window waits for `demo`. */
(() => {
  const { $, still, seen } = JC, host = $('sb'), hero = document.querySelector('.ha'), layer = $('loose'), fan = hero.querySelector('.fan'), ab = $('ab');
  const order = ['explore', 'search', 'event', 'tickets'], cards = {};
  const HEAD = 28, NAME = { explore: 'Explore', search: 'Search', event: 'Event', tickets: 'Tickets' };   // HEAD: the name strip on top of a loose screen
  const size = () => { const w = innerWidth <= 640 ? 86 : 112; return [w, w * 812 / 375 + HEAD]; };
  let on = false, idle = 0, flying = false;
  const demo = new Promise(r => { JC.demoReady = r; });

  const at = el => { const h = hero.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height }; };
  function rest(k, i) {                                 // where a loose screen lies: scattered, high and low by turns
    const [w, h] = size(), b = at(fan), low = i % 2;
    const f = Math.min(1.25, b.h * .74 / h, b.w * .3 / w), step = (b.w - w * f) / 3;
    return { x: b.x + w * f / 2 + i * step - w / 2, y: (low ? b.y + b.h - h * f / 2 : b.y + h * f / 2) - h / 2, r: [-9, 6, -5, 9][i], f };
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
    c.className = 'card'; c.dataset.k = k; img.alt = ''; c.innerHTML = `<b>${NAME[k]}</b><svg viewBox="0 0 60 40" aria-hidden="true"><path d="M2 8C26 6 20 34 50 30"/><circle cx="52" cy="30" r="5"/></svg>`;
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

  /* Loose, the strands wander off the page and end nowhere. Joined, they run side by side past every screen and down into the demo. */
  const LOOSE = [
    [[1.5, .02], [1.05, .1], [.86, .3], [.62, .06], [.4, .22], [.2, .02], [-.04, .2]],
    [[1.5, .5], [1.1, .62], [.9, .4], [.66, .56], [.72, .84], [.98, .8], [1.04, 1.02]],
    [[.55, -.5], [.5, -.14], [.3, .16], [.52, .44], [.26, .62], [.04, .46], [.02, .78]],
    [[1.5, .84], [1.12, .9], [.8, 1.0], [.56, .74], [.36, .98], [.14, .8], [-.02, 1.02]],
    [[1.5, .26], [1.16, .3], [1.02, .52], [.78, .2], [.5, .3], [.36, .56], [.1, .3]]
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
  const line = JC.lines($('line'), w => {
    const a = at(ab), phone = innerWidth <= 900, small = a.w < 520, d = at(hero.querySelector(phone ? '.steps' : '.deck')), u = Math.max(9, Math.min(19, a.w / 36)), r = Math.max(u * 3.4, a.h * .2), n = 170;
    const top = a.y + u * 3, y2 = top + r * 2, y3 = y2 + r * 2, l = a.x + r + u * 2.6, e = a.x + a.w - r - u * 2.6, x = phone ? a.x + a.w * .5 : l, down = d.y + 30;
    const road = JC.trace(`M${w + 40} ${top}H${l}A${r} ${r} 0 0 0 ${l} ${y2}H${e}A${r} ${r} 0 0 1 ${e} ${y3}H${x + r}A${r} ${r} 0 0 0 ${x} ${y3 + r}V${Math.max(down, y3 + r + 1)}`, n);
    /* The stops along it: where each screen used to lie, and the one nobody built */
    const m = (l + e) / 2, run = k => a.x + a.w * k, spots = small ? { explore: [run(.76), top], search: [run(.27), top], event: [run(.24), y2], soldout: [run(.66), y2], tickets: [run(.72), y3] } : { explore: [e, top], search: [l - r, top + r], event: [m, y2], soldout: [e + r, y2 + r], tickets: [m, y3] };
    ab.querySelectorAll('.stop').forEach(s => { const [x, y] = spots[s.dataset.k]; s.style.left = x - a.x + 'px'; s.style.top = y - a.y + 'px'; });
    trip = { road, u, stops: ['explore', 'search', 'event', 'soldout', 'tickets'].map(k => { let best = 0, d0 = 1e9; for (let i = 0; i < road.n; i++) { const d = (road.x[i] - spots[k][0]) ** 2 + (road.y[i] - spots[k][1]) ** 2; if (d < d0) { d0 = d; best = i; } } if (k === 'soldout') best -= Math.round((u * 1.4 + (small ? 62 : 24)) / (road.len / (road.n - 1))); return { i: best, el: ab.querySelector(`[data-k=${k}]`), wait: k === 'soldout' ? 1300 : 0 }; }) };
    const from = LOOSE.map((p, i) => phone && i === 2 ? [[-.4, .5], [-.05, .34], [.2, .5], [.46, .36], [.56, .62], [.4, .84], [.2, .7]] : p).map(p => JC.trace(JC.through(p.map(([x, y]) => [a.x + x * a.w, a.y + y * a.h])), n));
    return { w: u, strokes: [{ lanes: JC.lanes(road, u), from, at: 150, for: 1500 }] };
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
