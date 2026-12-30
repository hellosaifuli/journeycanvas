/** Makes a picture of a live page that is still HTML: same look, no scripts. The project's code stays behind. */
import { attributesOf, clean, kids, kind, parentOf, spaceOf, tagOf } from './clean';
import { lex, write } from './css';
import { Basket, Files, blank } from './files';
import { STATES, idleFonts, stylesOf } from './styles';

export interface Frozen { html: string; assets: Record<string, string> }

/** Not live.matches(): a form can have a field with that name. */
const matches = (el: Element, selector: string) => Element.prototype.matches.call(el, selector);
const SVG = 'http://www.w3.org/2000/svg';
const DROP = 'script, noscript, template, base, meta, link, title, vite-error-overlay, .sb-preparing-story, .sb-preparing-docs, .sb-nopreview, .sb-errordisplay, #storybook-docs, #storybook-highlights-root, [data-vite-dev-id]';
/** Tools leave the place of a component in its source on the element. */
const TOOL = /^data-(v-inspector|sentry|inspector|locator|insp|tsd-source|react-source|source-?(loc|file|line|path)|component-?(path|file|line)|loc$|file)/;
const PATH = /(^|[\s"'(=])(file:\/\/|\/@fs\/|webpack:|[a-z]:\\|\/(users|home|root|private|var|workspace|usr|mnt|opt)\/)|\.([cm]?[jt]sx?|vue|svelte|astro|mdx|s?css|less)(:\d+)*($|["')\s?])/i;
/** What means the same on every element, also on one of the project's own. */
const USUAL = /^(id|class|style|slot|part|exportparts|dir|lang|hidden|role|tabindex|title|inert|popover|contenteditable|aria-.*)$/;
/** A <p> can't hold these when a page is read, though a script can put them there. */
const BLOCKS = 'address, article, aside, blockquote, details, dialog, div, dl, fieldset, figure, footer, form, h1, h2, h3, h4, h5, h6, header, hr, main, nav, ol, p, pre, section, table, ul';
const LOOK = `display position float margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left border-top border-right border-bottom border-left border-radius box-shadow box-sizing
  background-color background-image background-size background-position background-repeat color font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration text-transform white-space cursor opacity
  flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content gap grid-column grid-row overflow-x overflow-y`.split(/\s+/);
/** What the browser itself does for an open dialog. :where() lets any style of the project win. */
const TOP = ':where([data-jc-modal]){display:block;position:fixed;inset-block:0;max-width:calc(100% - 6px - 2em);max-height:calc(100% - 6px - 2em);overflow:auto}:where([data-jc-popover]){display:block}';

export async function freeze(doc: Document, files = new Files()): Promise<Frozen> {
  const win = doc.defaultView!, page = doc.URL.replace(/#.*$/, '');
  const out = document.implementation.createHTMLDocument(''), basket = new Basket(files), later: Promise<unknown>[] = [];
  const idle = idleFonts(doc);
  let rules = '', top = false;

  const full = (address: string) => { try { return new URL(address, doc.baseURI).href; } catch { return ''; } };
  const inStyle = (address: string) => (address.startsWith('#') ? address : full(address).startsWith(`${page}#`) ? full(address).slice(page.length) : basket.ref(address && full(address)));
  const css = (source: string) => write(lex(source), inStyle);
  const force = (el: Element, styles: Record<string, string>) => { const { style } = el as HTMLElement; for (const [k, v] of Object.entries(styles)) style.setProperty(k, v, 'important'); };

  /** A drawing kept in another file, such as sprite.svg#cart. The piece it needs comes along, with everything that piece refers to. */
  const sprites = new Map<string, string>();
  const sprite = (address: string, home: ParentNode & Node): string => {
    const key = `${address} ${homes.indexOf(home)}`, had = sprites.get(key);
    if (had) return `#${had}`;
    const id = `jc-sprite-${sprites.size}`, [file, part] = address.split('#');
    sprites.set(key, id);
    later.push(files.text(file).then((source) => {
      const tree = source && new DOMParser().parseFromString(source, 'image/svg+xml'), box = out.createElementNS(SVG, 'svg'), done = new Map<string, string>();
      if (!tree) return;
      const bring = (name: string): string => {
        const known = done.get(name);
        if (known) return known;
        const mine = done.size ? `${id}-${done.size}` : id, piece = tree.getElementById(name);
        done.set(name, mine);
        if (!piece) return mine;
        const copy = out.importNode(piece, true);
        for (const el of [copy, ...copy.querySelectorAll('*')]) {
          if (el !== copy && el.id) { const inner = done.get(el.id) ?? `${id}-${done.size}`; done.set(el.id, inner); el.id = inner; }
        }
        for (const el of [copy, ...copy.querySelectorAll('*')]) for (const { name: n, value } of [...el.attributes]) {
          if (/^(xlink:)?href$/.test(n) && value.startsWith('#')) el.setAttribute(n, `#${bring(value.slice(1))}`);
          else if (value.includes('url(')) el.setAttribute(n, write(lex(value), (u) => (u.startsWith('#') ? `#${bring(u.slice(1))}` : '')));
        }
        copy.id = mine;
        box.append(copy);
        return mine;
      };
      bring(decodeURIComponent(part));
      box.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
      box.setAttribute('aria-hidden', 'true');
      home.append(box);
    }));
    return `#${id}`;
  };

  const picture = (live: HTMLImageElement, copy: Element) => {
    copy.removeAttribute('srcset'); copy.removeAttribute('sizes');
    const address = live.currentSrc || (live.getAttribute('src') ? live.src : '');
    if (!address) return;
    const { naturalWidth: w, naturalHeight: h } = live, ref = basket.ref(address, [w, h]);
    copy.setAttribute('src', ref);
    if (!w || !(live.srcset || live.closest('picture'))) return;
    // A picture made for a sharp screen counts as smaller than it is. srcset says by how much.
    later.push((async () => {
      const data = await basket.data(address), raw = new Image();
      if (!data) return;
      raw.src = data;
      await raw.decode().catch(() => {});
      const times = raw.naturalWidth / w;
      if (Math.abs(times - 1) > 0.01) copy.setAttribute('srcset', `${ref} ${+times.toFixed(4)}x`);
    })());
  };
  const drawn = (draw: () => string) => { try { const data = draw(); return data.length > 10 ? data : undefined; } catch { return undefined; /* it holds a picture from another address */ } };

  /** Same look on another tag, for elements that would fall apart when the copy is read. */
  const swap = (live: Element, tag: string): HTMLElement => {
    const copy = out.createElement(tag), look = win.getComputedStyle(live);
    for (const { name, value } of attributesOf(live)) try { copy.setAttribute(name, value); } catch { /* a name that only a script can write */ }
    for (const p of LOOK) copy.style.setProperty(p, look.getPropertyValue(p));
    return copy;
  };

  /** What a film shows right now, as a picture. A <video> would get buttons of its own where scripts are off. */
  const film = (v: HTMLVideoElement): Element => {
    const { videoWidth: w, videoHeight: h } = v, look = win.getComputedStyle(v), copy = swap(v, 'img');
    for (const { name } of [...copy.attributes]) if (!/^(id|class|style|aria-.*)$/.test(name)) copy.removeAttribute(name);
    const data = w && v.readyState > 1 && drawn(() => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(v, 0, 0); return c.toDataURL('image/jpeg', 0.85); });
    copy.setAttribute('src', v.poster && (!data || (v.paused && !v.currentTime)) ? basket.ref(v.poster) : basket.add(data || blank(w || 300, h || 150)));
    copy.setAttribute('alt', '');
    force(copy, { width: look.width, height: look.height, 'object-fit': look.objectFit, 'object-position': look.objectPosition });
    return copy;
  };

  const element = (live: Element, home: ParentNode & Node): Element => {
    const tag = tagOf(live), html = spaceOf(live) !== SVG, parent = parentOf(live);
    let copy: Element;
    if (html && /^(iframe|object|embed)$/.test(tag)) {
      const look = win.getComputedStyle(live);
      copy = swap(live, 'div');
      if (look.display === 'inline') (copy as HTMLElement).style.display = 'inline-block';
      force(copy, { width: look.width, height: look.height, 'box-sizing': look.boxSizing });
      return copy;
    }
    if (html && tag === 'video') return film(live as HTMLVideoElement);
    if (html && ((tag === 'p' && live.querySelector(BLOCKS)) || (tag === 'form' && parent?.closest('form')))) copy = swap(live, 'div');
    else if (html && /^(a|button)$/.test(tag) && parent?.closest(tag)) { copy = swap(live, 'span'); copy.setAttribute('role', live.getAttribute('role') ?? (tag === 'a' ? 'link' : 'button')); } else copy = out.importNode(live, false);

    for (const { name, value } of [...attributesOf(copy)]) {
      if (name.startsWith('on') || (name.startsWith('data-') && (TOOL.test(name) || PATH.test(value)))) copy.removeAttribute(name);
      else if (name === 'style' || (!html && value.includes('url('))) copy.setAttribute(name, css(value));
    }
    for (const [state, mark] of Object.entries(STATES)) try { if (matches(live, `:${state}`) !== (state === 'defined')) copy.setAttribute(mark, ''); } catch { /* unknown to this browser */ }
    if (live.scrollTop || live.scrollLeft) copy.setAttribute('data-jc-scroll', `${Math.round(live.scrollLeft)} ${Math.round(live.scrollTop)}`);
    moves(live, copy);
    if (!html) {
      const link = live.getAttribute('href') ?? live.getAttribute('xlink:href');
      if (link && /^(use|image|feImage)$/.test(tag)) {
        copy.removeAttribute('xlink:href');
        const address = full(link), local = link.startsWith('#') ? link : address.startsWith(`${page}#`) ? address.slice(page.length) : undefined;
        copy.setAttribute('href', local ?? (tag === 'use' ? (address.includes('#') ? sprite(address, home) : '#') : basket.ref(address)));
      }
      return copy;
    }

    if (tag === 'img') picture(live as HTMLImageElement, copy);
    else if (tag === 'source') for (const { name } of [...copy.attributes]) copy.removeAttribute(name);
    else if (tag === 'canvas') {
      // Where scripts are off, a canvas has no size of its own.
      const box = win.getComputedStyle(live);
      force(copy, { width: box.width, height: box.height, ...(box.display === 'inline' ? { display: 'inline-block' } : {}) });
      const c = live as HTMLCanvasElement, data = c.width && c.height && drawn(() => c.toDataURL());
      if (data) {
        // Kept as a canvas, so that styles for canvas still find it.
        const had = win.getComputedStyle(live).backgroundImage, look = (p: string, first: string) => (had === 'none' ? first : `${first}, ${win.getComputedStyle(live).getPropertyValue(p)}`);
        force(copy, { 'background-image': `url("${basket.add(data)}")${had === 'none' ? '' : `, ${css(had)}`}`, 'background-size': look('background-size', '100% 100%'), 'background-origin': look('background-origin', 'content-box'), 'background-position': look('background-position', '0 0'), 'background-repeat': look('background-repeat', 'no-repeat'), 'background-clip': look('background-clip', 'content-box') });
      }
    } else if (tag === 'input') {
      const i = live as HTMLInputElement;
      if (i.type === 'image') copy.setAttribute('src', basket.ref(i.src));
      else if (/^(checkbox|radio)$/.test(i.type)) copy.toggleAttribute('checked', i.checked);
      else if (/^(hidden|file)$/.test(i.type)) copy.removeAttribute('value');
      // Dots look the same whatever is behind them.
      else if (i.value || copy.hasAttribute('value')) copy.setAttribute('value', i.type === 'password' ? 'x'.repeat(i.value.length) : i.value);
    } else if (tag === 'option') copy.toggleAttribute('selected', (live as HTMLOptionElement).selected);
    else if (copy.hasAttribute('data-jc-modal') || copy.hasAttribute('data-jc-popover')) {
      top = true;
      force(copy, { 'z-index': '2147483647' });
    }
    return copy;
  };

  /** An animation that ends is shown at its end. One that goes on for ever, such as a spinner, keeps going. */
  let marked = 0;
  const moves = (live: Element, copy: Element) => {
    for (const part of ['', '::before', '::after']) {
      const look = win.getComputedStyle(live, part || null);
      if (look.animationName === 'none' || !look.animationName || (part && look.content === 'none')) continue;
      const list = (v: string) => v.split(','), times = list(look.animationIterationCount), names = list(look.animationName);
      if (times.every((t) => t.trim() === 'infinite') || look.animationPlayState.includes('paused') || !/^(auto(,\s*)?)*$/.test(look.getPropertyValue('animation-timeline'))) continue;
      const pick = (v: string) => names.map((_, i) => (times[i % times.length].trim() === 'infinite' ? list(v)[i % list(v).length].trim() : '0s')).join(', ');
      const styles = { 'animation-duration': pick(look.animationDuration), 'animation-delay': pick(look.animationDelay) };
      if (!part) force(copy, styles);
      else { const n = `${marked++}`; copy.setAttribute(`data-jc-end${part.slice(1)}`, n); rules += `[data-jc-end${part.slice(1)}="${n}"]${part}{animation-duration:${styles['animation-duration']}!important;animation-delay:${styles['animation-delay']}!important}`; }
    }
    // Animations started by a script have no styles behind them, so what they show now is written down.
    for (const a of Element.prototype.getAnimations.call(live)) {
      const effect = a.effect as KeyframeEffect | null;
      if ('animationName' in a || 'transitionProperty' in a || effect?.pseudoElement || !effect?.getKeyframes) continue;
      const look = win.getComputedStyle(live);
      for (const p of new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))) {
        if (/^(offset|computedOffset|easing|composite)$/.test(p)) continue;
        const name = p === 'cssFloat' ? 'float' : p === 'cssOffset' ? 'offset' : p.startsWith('--') ? p : p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
        force(copy, { [name]: css(look.getPropertyValue(name)) });
      }
    }
  };

  /** Every page or shadow root, with the place in the copy for each of its style elements. */
  const homes: Node[] = [];
  const scopes: { live: Document | ShadowRoot; copy: ParentNode & Node; places: Map<Node, Element> }[] = [];
  const children = (from: Node, into: Node, scope: (typeof scopes)[number]) => { for (const n of kids(from)) node(n, into, scope); };
  const node = (n: Node, into: Node, scope: (typeof scopes)[number]) => {
    const type = kind(n);
    if (type === 3) { into.appendChild(out.createTextNode((n as Text).data)); return; }
    if (type !== 1) return;
    const live = n as Element, tag = tagOf(live);
    if (tag === 'style' || (tag === 'link' && /\bstylesheet\b/i.test((live as HTMLLinkElement).rel))) {
      // It keeps its place, because :nth-child() counts it.
      const place = out.createElement('style');
      into.appendChild(place);
      scope.places.set(live, place);
      return;
    }
    if (matches(live, DROP)) return;
    const copy = element(live, scope.copy);
    if (copy.hasAttribute('data-jc-modal')) {
      const look = win.getComputedStyle(live, '::backdrop'), back = out.createElement('div');
      back.style.cssText = `position:fixed;inset:0;z-index:2147483647;background-color:${look.backgroundColor};backdrop-filter:${look.backdropFilter || 'none'};opacity:${look.opacity}`;
      into.appendChild(back);
    }
    into.appendChild(copy);
    if (live.shadowRoot) {
      const holder = out.createElement('template');
      holder.setAttribute('shadowrootmode', 'open');
      if (live.shadowRoot.delegatesFocus) holder.setAttribute('shadowrootdelegatesfocus', '');
      copy.appendChild(holder);
      open(live.shadowRoot, holder.content);
    }
    if (/^(iframe|object|embed|audio|video|canvas)$/.test(tag)) return;
    if (tag === 'textarea') copy.textContent = (live as HTMLTextAreaElement).value;
    else children(live, copy, scope);
    // The first new line after these is eaten when a page is read.
    if (/^(textarea|pre)$/.test(tag) && copy.textContent?.startsWith('\n')) copy.prepend('\n');
  };
  const open = (live: ShadowRoot, copy: ParentNode & Node) => {
    const scope = { live, copy, places: new Map<Node, Element>() };
    scopes.push(scope); homes.push(copy);
    children(live, copy, scope);
  };

  /** Components keep all kinds of things in data- attributes, such as ids and tokens. Only those that a style looks at stay. */
  const tidy = () => {
    const named = new Set<string>(), all = [out.documentElement, out.body, ...scopes.flatMap((s) => [...s.copy.querySelectorAll('*')])];
    const read = (source: string) => { for (const t of lex(source)) if (t.t === 'word') named.add(t.v.toLowerCase()); };
    for (const el of [...out.head.children, ...all]) { if (tagOf(el) === 'style') read(el.textContent ?? ''); const own = el.getAttribute('style'); if (own && /attr\(/i.test(own)) read(own); }
    for (const el of all) for (const { name } of [...attributesOf(el)]) {
      if (name.startsWith('data-') ? !name.startsWith('data-jc-') && !named.has(name) : tagOf(el).includes('-') && !USUAL.test(name) && !named.has(name)) el.removeAttribute(name);
    }
  };

  const roots = element(doc.documentElement, out.body), main = { live: doc, copy: out.body as ParentNode & Node, places: new Map<Node, Element>() };
  scopes.push(main); homes.push(out.body);
  const body = element(doc.body, out.body);
  for (const [copy, target] of [[roots, out.documentElement], [body, out.body]] as const) for (const { name, value } of copy.attributes) target.setAttribute(name, value);
  children(doc.body, out.body, main);

  // Pictures and sprites that are still coming change nothing about which styles are needed, but sprites do add elements.
  await Promise.all(later);
  const scheme = doc.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;
  await Promise.all(scopes.map(async ({ live, copy, places }) => {
    const whole = live.nodeType === 9;
    for (const { owner, media, css: text } of await stylesOf(live, whole ? out : copy, files, idle, (u) => basket.ref(u))) {
      if (!text) continue;
      let place = whole ? undefined : owner && places.get(owner);
      if (!place) { place = out.createElement('style'); (whole ? out.head : copy).append(place); }
      if (media) place.setAttribute('media', media);
      place.textContent = text;
    }
  }));
  const first = out.createElement('style'), last = out.createElement('style');
  first.textContent = (scheme && /^[\w\s-]+$/.test(scheme) ? `:root{color-scheme:${scheme}}` : '') + (top ? TOP : '');
  last.textContent = rules;
  if (first.textContent) out.head.prepend(first);
  if (rules) out.head.append(last);

  tidy();
  const done = await basket.finish(out.documentElement.outerHTML);
  // The same list that guards the shared page decides what is in the copy, so nothing leaves that would not be shown.
  const html = clean(done.html, done.assets, (hash) => `jc-asset:${hash}`);
  return { html, assets: Object.fromEntries(Object.entries(done.assets).filter(([hash]) => html.includes(hash))) };
}
