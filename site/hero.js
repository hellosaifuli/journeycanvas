/* Hero: four loose screens lie between A and B. Throw them at the canvas and they become a journey. */
(() => {
  const { $, s, node, still, seen, render } = JC, hero = document.querySelector('.ha'), layer = $('loose'), fan = hero.querySelector('.fan'), ab = $('ab'), way = $('way');
  const order = ['home', 'search', 'snack', 'cart'], cards = {};
  const HEAD = 28;                                       // the name strip on top of a loose screen
  let on = false, idle = 0, flying = false;

  const at = el => { const h = hero.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height }; };
  function rest(k, i) {                                 // where a loose screen lies: scattered along the way from A to B
    const w = node[k].offsetWidth, h = node[k].offsetHeight + HEAD, b = at(fan), low = i % 2;
    const f = Math.min(1.25, b.h * .74 / h, b.w * .3 / w), step = (b.w - w * f) / 3;
    return { x: b.x + w * f / 2 + i * step - w / 2, y: (low ? b.y + b.h - h * f / 2 : b.y + h * f / 2) - h / 2, r: [-9, 6, -5, 9][i], f };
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
  const tidy = () => { clearTimeout(idle); ab.classList.add('joined'); };   // every screen is on the canvas: A now reaches B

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

  /* A on the left, B on the right, and the way between them */
  JC.letters($('ab-letters'), (w, h) => {
    const c = $('ab-letters').getContext('2d'), size = Math.min(h / .74, w * .4); c.font = `900 ${size}px "DM Sans",system-ui,sans-serif`;
    const a = c.measureText('A').width, b = c.measureText('B').width, pad = Math.min(w * .035, 60), y = size * .72;
    const l = pad + a * .86, r = w - pad - b * .97, mid = size * .36, k = (r - l) / 4, up = size * .2;
    const d = `M${l} ${mid + up}C${l + k} ${mid + up * 2} ${l + k * .8} ${mid - up * 1.4} ${l + k * 2} ${mid}S${r - k * .9} ${mid + up * 1.5} ${r - 22} ${mid}`;
    way.querySelectorAll('.dash,.full-line').forEach(p => p.setAttribute('d', d)); const p = way.querySelector('.full-line'); p.style.setProperty('--len', p.getTotalLength());
const len = p.getTotalLength(), e = p.getPointAtLength(len), q = p.getPointAtLength(len - 14), t = Math.atan2(e.y - q.y, e.x - q.x), wing = Math.max(12, size * .075), arm = s => `${e.x - Math.cos(t + s) * wing} ${e.y - Math.sin(t + s) * wing}`;
    way.querySelector('.tip-ab').setAttribute('d', `M${arm(.75)}L${e.x} ${e.y}L${arm(-.75)}`);
    return [{ ch: 'A', x: pad, y, size }, { ch: 'B', x: w - pad - b, y, size }];
  }, { seed: 5 });

  if (still) return void ab.classList.add('joined');        // no flights: the screens are already in place
  on = true; s.out = new Set(order); render(); order.forEach(make); lay();
  Object.assign(JC, { placeAll: all, send: fly, land: k => { drop(k); JC.place(k); }, force: () => { s.out.clear(); order.forEach(drop); } });
  const auto = () => { idle = setTimeout(() => { if (!document.hidden && $('canvas').getBoundingClientRect().top < innerHeight - 160) all(); else auto(); }, 5200); };
  auto();
  seen($('canvas'), () => { if (scrollY > 60) all(); else addEventListener('scroll', all, { once: true, passive: true }); }, .45);
})();
