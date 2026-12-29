/* Hero: four loose screens lie around the headline. Throw them at the canvas and they become a journey. */
(() => {
  const { $, s, node, still, seen, render } = JC, hero = document.querySelector('.ha'), layer = $('loose'), fan = hero.querySelector('.fan');
  const order = ['home', 'search', 'snack', 'cart'], cards = {};
  const HEAD = 28;                                       // the name strip on top of a loose screen
  let on = false, idle = 0, flying = false;

  const wide = () => innerWidth >= 1180;
  const at = el => { const h = hero.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height }; };
  function rest(k, i) {                                 // where a loose screen lies: beside the headline, or fanned out under it
    const w = node[k].offsetWidth, h = node[k].offsetHeight + HEAD, H = hero.clientWidth;
    if (wide()) {
      const gutter = (H - 720) / 2, top = 18, end = at($('demo')).y - 22, f = Math.min(1.3, gutter * .4 / w, (end - top) / h / 1.76), left = i % 2 === 0, low = i > 1;
      const cx = gutter * (low ? .64 : .4), y = low ? end - h * f : top;
      return { x: (left ? cx : H - cx) - w / 2, y: y - h * (1 - f) / 2, r: [-8, 7, 6, -6][i], f };
    }
    const b = at(fan), f = Math.min(1.1, b.h * .9 / h, H * .24 / w), gap = Math.min(w * f * .92, (H - 40 - w * f) / 3);
    return { x: H / 2 + (i - 1.5) * gap - w / 2, y: b.y + b.h / 2 - h / 2 + [6, -5, -5, 6][i], r: [-9, -3, 4, 10][i], f };
  }
  function lay() {
    if (!on) return;
    order.forEach((k, i) => {
      const c = cards[k]; if (!c || c.fly || c.held) return;
      c.style.width = node[k].offsetWidth + 'px'; c.style.height = node[k].offsetHeight + HEAD + 'px';
      if (!c.dropped) Object.assign(c, rest(k, i)); set(c);
    });
  }
  const set = c => { c.style.translate = `${c.x}px ${c.y}px`; c.style.rotate = c.r + 'deg'; c.style.scale = c.f; };

  function fly(k, delay = 0) {
    const c = cards[k]; if (!c || c.fly) return Promise.resolve();
    clearTimeout(idle); c.fly = true;
    return new Promise(done => setTimeout(() => {
      if (!cards[k]) return done();
      const t = at(node[k]), top = Math.min(c.y, t.y) - 46, w = c.offsetWidth;
      const a = c.animate([
        { translate: `${c.x}px ${c.y}px`, rotate: c.r + 'deg', scale: c.f, easing: 'cubic-bezier(.3,0,.6,1)' },
        { translate: `${c.x + (t.x - c.x) * .45}px ${top}px`, rotate: -c.r * .6 + 'deg', scale: 1.06, offset: .42, easing: 'cubic-bezier(.4,0,.5,1)' },
        { translate: `${t.x + (t.w - w) / 2}px ${t.y - HEAD}px`, rotate: '0deg', scale: 1 }
      ], { duration: 640, fill: 'forwards' });
      const land = () => { if (cards[k]) { drop(k); JC.place(k); } done(); };
      a.onfinish = land; a.oncancel = done;
    }, delay));
  }
  const drop = k => { cards[k]?.remove(); delete cards[k]; if (!Object.keys(cards).length) tidy(); };
  async function all() {
    if (flying) return; flying = true;
    await Promise.all(order.filter(k => cards[k]).map((k, i) => fly(k, i * 230)));
    flying = false;
  }
  function tidy() {                                     // the pile is used up, so its space closes
    clearTimeout(idle); const r = fan.getBoundingClientRect(), next = () => hero.getBoundingClientRect().bottom, was = next(); if (!r.height) return;
    if (r.bottom > 70) return fan.classList.add('gone');
    const root = document.documentElement; root.style.overflowAnchor = 'none'; fan.style.transition = 'none'; fan.classList.add('gone');
    scrollBy({ top: next() - was, behavior: 'instant' });   // keep what the reader is looking at where it is
    requestAnimationFrame(() => { root.style.overflowAnchor = ''; fan.style.transition = ''; });
  }

  function make(k) {
    const c = document.createElement('div'), img = node[k].querySelector('img').cloneNode();
    c.className = 'card'; c.dataset.k = k; img.alt = ''; c.innerHTML = `<b>${node[k].querySelector('.name').textContent}</b><svg viewBox="0 0 60 40" aria-hidden="true"><path d="M2 8C26 6 20 34 50 30"/><circle cx="52" cy="30" r="5"/></svg>`;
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
        $('view').classList.toggle('hot', over(v));
      };
      const up = v => {
        c.removeEventListener('pointermove', move); c.held = false; c.classList.remove('held'); $('view').classList.remove('hot');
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

  if (still) return void fan.classList.add('gone');        // no flights: the screens are already in place
  on = true; s.out = new Set(order); render(); order.forEach(make); lay();
  Object.assign(JC, { placeAll: all, send: fly, land: k => { drop(k); JC.place(k); }, force: () => { s.out.clear(); order.forEach(drop); } });
  const auto = () => { idle = setTimeout(() => { if (!document.hidden && $('canvas').getBoundingClientRect().top < innerHeight - 160) all(); else auto(); }, 5200); };
  auto();
  seen($('canvas'), () => { if (scrollY > 60) all(); else addEventListener('scroll', all, { once: true, passive: true }); }, .45);
})();
