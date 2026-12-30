/**
 * Makes a frozen screen safe to show, whoever made it. Runs in the browser.
 *
 * Nothing is taken out of the page here. A new page is written, and only what is on the lists below gets into it.
 * Reading it again gives the same page: no name on the lists can run code or load anything, whether it ends up as HTML or as SVG,
 * text and attributes hold no bare < or &, and the only raw text (styles) can't spell a closing tag or an entity.
 */
import { ASSET, MAX_OPEN } from './bundle';
import { lex, write } from './css';
import type { UrlOf } from './css';

export const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export const isHash = (v: string) => /^[a-f0-9]{8,64}$/.test(v);
export const isAsset = (v: unknown): v is string => typeof v === 'string' && /^data:(image|font)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);

/** A second lock, for the day the first one has a hole. */
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; form-action 'none'; base-uri 'none'";

const set = (words: string) => new Set(words.trim().split(/\s+/));
const HTML = set(`a abbr address area article aside audio b bdi bdo big blockquote br button canvas caption center cite code col colgroup data datalist dd del details dfn dialog dir div dl dt em
  fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main map mark menu meter nav nobr ol optgroup option output p picture pre progress q
  rp rt ruby s samp search section select slot small source span strike strong sub summary sup table tbody td textarea tfoot th thead time tr tt u ul var video wbr`);
const SVG = set(`svg g path circle ellipse line polyline polygon rect text tspan textPath defs symbol use linearGradient radialGradient stop pattern clipPath mask marker filter image foreignObject title desc a switch view
  animate animateTransform animateMotion mpath set feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR
  feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence`);
/** Their contents go too. Any other unknown element leaves its contents behind. */
const GONE = set('script noscript template iframe object embed applet param frame frameset noembed noframes xmp plaintext listing base link meta title head style math annotation-xml');
const VOID = set('area br col hr img input source wbr');

/** Attributes that hold words, numbers or colors. None of them is an address anywhere. */
const PLAIN = set(`id class title lang dir role tabindex hidden inert slot part exportparts draggable translate spellcheck contenteditable popover align valign width height alt type value checked selected disabled readonly required placeholder
  rows cols wrap multiple size min max step low high optimum maxlength label open start reversed colspan rowspan scope headers span for datetime color face bgcolor border cellpadding cellspacing nowrap noshade clear compact controls
  viewBox preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry fx fy fr dx dy d points pathLength rotate textLength lengthAdjust startOffset method spacing side transform gradientTransform patternTransform gradientUnits spreadMethod
  patternUnits patternContentUnits clipPathUnits maskUnits maskContentUnits mask-type filterUnits primitiveUnits markerUnits markerWidth markerHeight refX refY orient offset version xml:space
  in in2 result mode operator k1 k2 k3 k4 stdDeviation edgeMode tableValues slope intercept amplitude exponent scale xChannelSelector yChannelSelector order kernelMatrix divisor bias targetX targetY preserveAlpha surfaceScale
  diffuseConstant specularConstant specularExponent kernelUnitLength limitingConeAngle azimuth elevation radius baseFrequency numOctaves seed stitchTiles pointsAtX pointsAtY pointsAtZ z
  begin dur end repeatCount repeatDur additive accumulate calcMode values keyTimes keySplines keyPoints from to by path fill
  alignment-baseline baseline-shift clip-path clip-rule color-interpolation color-interpolation-filters color-rendering cursor direction display dominant-baseline fill-opacity fill-rule filter flood-color flood-opacity
  font-family font-size font-size-adjust font-stretch font-style font-variant font-weight image-rendering letter-spacing lighting-color marker-start marker-mid marker-end mask opacity overflow paint-order pointer-events
  shape-rendering stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering
  transform-origin unicode-bidi vector-effect visibility word-spacing writing-mode`);
/** Only words here, so a bracket is just a bracket. */
const WORDS = set('id class title alt value placeholder label slot part exportparts for headers datetime');
const LOADS = set('is src srcset srcdoc href action formaction target ping data background poster cite manifest codebase code archive name');
/** What an SVG animation may move. Never an address, a style or a handler. */
const MOVES = set(`x y x1 y1 x2 y2 cx cy r rx ry fx fy d points width height offset opacity fill fill-opacity stroke stroke-opacity stroke-width stroke-dasharray stroke-dashoffset transform gradientTransform patternTransform
  stop-color stop-opacity color visibility display viewBox startOffset stdDeviation baseFrequency scale rotate radius dx dy flood-color flood-opacity k1 k2 k3 k4 values slope intercept`);

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attribute = (s: string) => text(s).replace(/"/g, '&quot;');

export function clean(html: string, assets: Record<string, string>, urlOf: (hash: string) => string): string {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const known = new Map<string, string>();
  let spent = 0;
  /** The address of a picture or font in the file, or nothing. One picture used a million times would fill the memory, so there is an end to it. */
  const asset = (address: string, only?: 'image'): string | undefined => {
    const [, hash, part = ''] = /^jc-asset:([a-f0-9]{8,64})(#[\w.:%-]+)?$/.exec(address) ?? [];
    if (!hash || !Object.hasOwn(assets, hash)) return undefined;
    if (!known.has(hash)) { const url = isAsset(assets[hash]) ? urlOf(hash) : ''; known.set(hash, url.startsWith(ASSET) || url.startsWith('blob:') || isAsset(url) ? url : ''); }
    const url = known.get(hash)!;
    if (!url || (only && !assets[hash].startsWith('data:image/')) || (spent += url.length) > 2 * MAX_OPEN) return undefined;
    return url + part;
  };
  const inStyle: UrlOf = (address) => (/^#[^\s]+$/.test(address) ? address : asset(address) ?? PIXEL);
  const css = (source: string) => write(lex(source), inStyle);

  const attributes = (el: Element, svg: boolean): string => {
    const tag = el.localName, own = !svg && tag.includes('-');
    let out = '';
    for (const { name: full, value } of el.attributes) {
      const name = full === 'xlink:href' ? 'href' : full;
      if (name === 'href' && full !== name && el.hasAttribute('href')) continue;
      let v: string | undefined;
      if (/^(aria|data)-[\w.:-]+$/.test(name)) v = value;
      else if (name === 'style') v = css(value);
      else if (name === 'href') {
        if (tag === 'a' || tag === 'area') v = '#';
        else if (svg && (tag === 'image' || tag === 'feImage')) v = asset(value, 'image') ?? (tag === 'feImage' && /^#\S+$/.test(value) ? value : PIXEL);
        else if (svg && /^#\S+$/.test(value)) v = value;
      } else if (name === 'src') { if (tag === 'img' || tag === 'input') v = asset(value, 'image') ?? PIXEL; }
      else if (name === 'srcset') {
        const [, address = '', times] = /^(\S+) (\d+(?:\.\d+)?x)$/.exec(value) ?? [], url = tag === 'img' && asset(address, 'image');
        if (url) v = `${url} ${times}`;
      } else if (name === 'poster') v = asset(value, 'image');
      // Not on pictures and forms: there a name can hide the page's own functions from the code around it.
      else if (name === 'name') { if (/^(input|select|textarea|button|details|slot)$/.test(tag)) v = value; }
      else if (name === 'attributeName') { if (MOVES.has(value)) v = value; }
      else if (PLAIN.has(name)) v = !WORDS.has(name) && /[(\\]/.test(value) ? css(value) : value;
      // An element of the project's own means something only to its styles, such as <x-card big>.
      else if (own && /^[a-z][\w.:-]*$/.test(name) && !name.startsWith('on') && !LOADS.has(name) && !/[/\\]/.test(value)) v = value;
      if (v !== undefined) out += ` ${name}="${attribute(v)}"`;
    }
    return out;
  };

  const inside = (parent: Node): string => { let out = ''; for (const n of parent.childNodes) out += node(n); return out; };
  const node = (n: Node): string => {
    if (n.nodeType === 3) return text((n as Text).data);
    if (n.nodeType !== 1) return '';
    const el = n as Element, tag = el.localName, svg = el.namespaceURI === 'http://www.w3.org/2000/svg';
    if (tag === 'style') return `<style${el.hasAttribute('media') ? ` media="${attribute(el.getAttribute('media')!)}"` : ''}>${css(el.textContent ?? '')}</style>`;
    if (tag === 'template' && !svg && /^(open|closed)$/.test(el.getAttribute('shadowrootmode') ?? '')) return `<template shadowrootmode="open"${el.hasAttribute('shadowrootdelegatesfocus') ? ' shadowrootdelegatesfocus=""' : ''}>${inside((el as HTMLTemplateElement).content)}</template>`;
    if (svg) {
      if (!SVG.has(tag) || (/^(animate|set)$/.test(tag) && !MOVES.has(el.getAttribute('attributeName') ?? ''))) return '';
      return `<${tag}${attributes(el, true)}>${inside(el)}</${tag}>`;
    }
    if (GONE.has(tag) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return '';
    // Custom elements never start without a script, so they are only boxes.
    if (!HTML.has(tag) && !(/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(tag) && !/^(font-face|color-profile|missing-glyph)/.test(tag))) return inside(el);
    const start = `<${tag}${attributes(el, false)}>`;
    if (VOID.has(tag)) return start;
    // The first new line after these is eaten when a page is read.
    const first = /^(pre|textarea)$/.test(tag) && el.textContent?.startsWith('\n') ? '\n' : '';
    return `${start}${first}${inside(el)}</${tag}>`;
  };

  const styles = [...page.head.children].filter((el) => el.localName === 'style').map(node).join('');
  const { body } = page, whole = body?.localName === 'body';
  return `<!doctype html><html${attributes(page.documentElement, false)}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><title></title>${styles}</head><body${whole ? attributes(body, false) : ''}>${whole ? inside(body) : ''}</body></html>`;
}

/** Puts back what HTML can't say: how far things were scrolled, and half-ticked boxes. For the page that shows the copy, once it has loaded. */
export function restore(root: Document | ShadowRoot): void {
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.shadowRoot) restore(el.shadowRoot);
    const [x, y] = (el.getAttribute('data-jc-scroll') ?? '').split(' ').map(Number);
    if (x || y) el.scrollTo({ left: x || 0, top: y || 0, behavior: 'instant' });
    if (el.localName === 'input' && el.hasAttribute('data-jc-mixed')) (el as HTMLInputElement).indeterminate = true;
  }
}
