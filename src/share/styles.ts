/** Turns the styles that work in a live page into plain text that looks the same without it. */
import { closing, is, lex, statement, write } from './css';
import type { Token, UrlOf } from './css';
import type { Files } from './files';

/** States that only a script can bring about. The copy marks the elements, and the styles look for the mark. */
export const STATES: Record<string, string> = { modal: 'data-jc-modal', 'popover-open': 'data-jc-popover', indeterminate: 'data-jc-mixed', defined: 'data-jc-raw' };

type Scope = Document | ShadowRoot;
const word = (v: string): Token => ({ t: 'word', v }), char = (v: string): Token => ({ t: 'char', v });

/** The text of a sheet with its imports put in place and every address in full. */
async function whole(source: string, base: string, page: string, files: Files, seen: string[] = []): Promise<string> {
  const full: UrlOf = (address) => {
    if (!address || address.startsWith('#') || /^(data|blob):/i.test(address)) return address;
    try { const url = new URL(address, base).href; return url.startsWith(`${page}#`) ? url.slice(page.length) : url; } catch { return ''; }
  };
  const tokens = lex(source), top: (string | Promise<string>)[] = [];
  let i = 0;
  while (i < tokens.length) {
    const { t, v } = tokens[i];
    if (t === 'space' || t === 'gap') { i++; continue; }
    if (t !== 'at' || !/^(import|layer|charset)$/i.test(v)) break;
    const end = statement(tokens, i);
    if (!is(tokens[end], ';') && end < tokens.length) break;
    if (/^layer$/i.test(v)) top.push(write(tokens.slice(i, end + 1), full));
    else if (/^import$/i.test(v)) top.push(imported(tokens.slice(i + 1, end), full, page, files, seen));
    i = end + 1;
  }
  return (await Promise.all(top)).join('\n') + write(tokens.slice(i), full);
}

async function imported(tokens: Token[], full: UrlOf, page: string, files: Files, seen: string[]): Promise<string> {
  let i = tokens.findIndex((t) => t.t === 'url' || t.t === 'string');
  const url = i < 0 ? '' : full(tokens[i].v);
  if (!url || seen.includes(url) || seen.length > 8) return '';
  const source = await files.text(url);
  if (!source) return '';
  let css = await whole(source, url, page, files, [...seen, url]);
  const skip = () => { do i++; while (tokens[i]?.t === 'space' || tokens[i]?.t === 'gap'); };
  const wrap: string[] = [];
  skip();
  if (/^layer$/i.test(tokens[i]?.v ?? '')) {
    if (tokens[i].t === 'call') { const end = closing(tokens, i); wrap.push(`@layer ${write(tokens.slice(i + 1, end), full)}`); i = end; } else wrap.push('@layer');
    skip();
  }
  if (tokens[i]?.t === 'call' && /^supports$/i.test(tokens[i].v)) { const end = closing(tokens, i), test = write(tokens.slice(i + 1, end), full); wrap.push(`@supports ${/^\s*(\(|not\b|selector)/i.test(test) ? test : `(${test})`}`); i = end; skip(); }
  const media = write(tokens.slice(i), full).trim();
  if (media) wrap.push(`@media ${media}`);
  for (const w of wrap.reverse()) css = `${w}{${css}\n}`;
  return css;
}

/** The text a sheet was made from, if it still says the same as the sheet. A script may have added rules since. */
async function textOf(sheet: CSSStyleSheet, files: Files): Promise<string> {
  let rules: string[] | undefined;
  const known = new Map<string, string>();
  const say = (list: CSSRuleList) => [...list].map((r) => r.cssText).filter((t) => !t.startsWith('@import'));
  try { rules = say(sheet.cssRules); } catch { /* from another address: we have to fetch it */ }
  const owner = sheet.ownerNode as Element | null;
  const source = owner?.localName === 'style' ? owner.textContent ?? '' : sheet.href ? await files.text(sheet.href) : undefined;
  if (!rules) return source ?? '';
  if (source) {
    // The source is better: browsers forget part of "padding: var(--a); padding-top: 0" when they write a rule out.
    const copy = new CSSStyleSheet();
    copy.replaceSync(source);
    if (say(copy.cssRules).join('\n') === rules.join('\n')) return source;
    // A script changed some rules. The others can still be taken from the source, one by one.
    const tokens = lex(source);
    for (let i = 0; i < tokens.length; ) {
      const end = Math.max(i, statement(tokens, i)), rule = write(tokens.slice(i, end + 1), (u) => u);
      copy.replaceSync(rule);
      if (copy.cssRules.length === 1) known.set(copy.cssRules[0].cssText, rule);
      i = end + 1;
    }
  }
  return [...sheet.cssRules].map((r) => known.get(r.cssText) ?? r.cssText).join('\n');
}

const weight = (w: string) => ({ normal: '400', bold: '700', '': '400' })[w] ?? w;
const faceKey = (family: string, w: string, style: string, range: string) => [family.replace(/^["']|["']$/g, '').toLowerCase(), weight(w), style || 'normal', (range || 'U+0-10FFFF').replace(/\s/g, '').toUpperCase()].join('|');

/** Fonts the screen has not used. A web font often comes in a dozen parts, one for each alphabet. */
export function idleFonts(doc: Document): Set<string> {
  const idle = new Set<string>(), used = new Set<string>();
  for (const f of doc.fonts) (f.status === 'unloaded' ? idle : used).add(faceKey(f.family, f.weight, f.style, f.unicodeRange));
  return new Set([...idle].filter((k) => !used.has(k)));
}

/** One font rule with one file in it, or nothing if the screen doesn't use it. */
function face(rule: Token[], idle: Set<string>): Token[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(write(rule, (u) => u));
  const style = (sheet.cssRules[0] as CSSFontFaceRule | undefined)?.style as CSSStyleDeclaration | undefined, read = (p: string) => style?.getPropertyValue(p) ?? '';
  if (!style || idle.has(faceKey(read('font-family'), read('font-weight'), read('font-style'), read('unicode-range')))) return [];
  const sources: Token[][] = [[]];
  let deep = 0;
  for (const t of lex(read('src'))) {
    if (t.t === 'call' || is(t, '(')) deep++; else if (is(t, ')')) deep--;
    if (!deep && is(t, ',')) sources.push([]); else sources[sources.length - 1].push(t);
  }
  const rank = (s: Token[]) => { const says = s.map((t) => t.v).join(' '); return /woff2/i.test(says) ? 0 : /woff/i.test(says) ? 1 : /embedded-opentype|\.eot|svg/i.test(says) ? 3 : 2; };
  const files = sources.filter((s) => s.some((t) => t.t === 'url')), best = files.reduce<Token[] | undefined>((a, b) => (a && rank(a) <= rank(b) ? a : b), undefined);
  const src = sources.filter((s) => s === best || !files.includes(s)).map((s) => write(s, (u) => u).trim()).join(',');
  return lex(`@font-face{${Array.from(style).filter((p) => p !== 'src').map((p) => `${p}:${read(p)};`).join('')}src:${src}}`);
}

/** A selector without its states and parts, or undefined if we can't tell what it needs. It matches at least everything the real one does. */
function bare(selector: Token[]): string | undefined {
  const out: Token[] = [], edge = (t?: Token) => !t || t.t === 'space' || t.t === 'gap' || (t.t === 'char' && ',>+~('.includes(t.v));
  for (let i = 0; i < selector.length; ) {
    if (is(selector[i], '&')) return undefined;
    if (!is(selector[i], ':')) { out.push(selector[i++]); continue; }
    while (is(selector[i], ':')) {
      while (is(selector[i], ':')) i++;
      const t = selector[i];
      if (!t || (t.t !== 'word' && t.t !== 'call') || /^host/i.test(t.v)) return undefined;
      i = (t.t === 'call' ? closing(selector, i) : i) + 1;
    }
    if (edge(out[out.length - 1]) && edge(selector[i])) out.push(char('*'));
  }
  return write(out, (u) => u);
}

/** Leaves out rules for things that are not on this screen. That keeps copies small, and the rest of the project's styles at home. */
function prune(tokens: Token[], matches: (selector: Token[]) => boolean, idle: Set<string>): Token[] {
  const out: Token[] = [];
  const add = (more: Token[]) => { for (const t of more) out.push(t); };
  for (let i = 0; i < tokens.length; ) {
    if (tokens[i].t === 'space' || tokens[i].t === 'gap') { i++; continue; }
    if (tokens[i].t !== 'at') {
      let open = i;
      while (open < tokens.length && !is(tokens[open], '{')) open = tokens[open].t === 'call' || is(tokens[open], '(') || is(tokens[open], '[') ? closing(tokens, open) + 1 : open + 1;
      if (open >= tokens.length) break;
      const end = closing(tokens, open);
      if (matches(tokens.slice(i, open))) { add(tokens.slice(i, end)); out.push(char('}')); }
      i = end + 1;
      continue;
    }
    const name = tokens[i].v.toLowerCase(), end = Math.max(i, statement(tokens, i)), rule = tokens.slice(i, end + 1), open = rule.findIndex((t) => is(t, '{'));
    i = end + 1;
    if (name === 'font-face') add(face(rule, idle));
    else if (open >= 0 && /^(media|supports|container|layer|starting-style)$/.test(name)) {
      const inner = prune(rule.slice(open + 1, is(rule[rule.length - 1], '}') ? -1 : undefined), matches, idle);
      // An empty layer still counts: it sets which layer wins.
      if (inner.length || name === 'layer') { add(rule.slice(0, open + 1)); add(inner); out.push(char('}')); }
    } else add(rule);
  }
  return out;
}

/** Writes :modal as [data-jc-modal] and so on, which weigh the same. Only in selectors, not in values. */
function marks(tokens: Token[]): Token[] {
  const out: Token[] = [];
  let from = 0;
  for (const t of tokens) {
    if (is(t, '{')) {
      const selector = out.splice(from);
      for (let i = 0; i < selector.length; i++) {
        const mark = is(selector[i], ':') && !is(selector[i - 1], ':') && selector[i + 1]?.t === 'word' && Object.hasOwn(STATES, selector[i + 1].v) ? STATES[selector[i + 1].v] : undefined;
        if (!mark) { out.push(selector[i]); continue; }
        const tag = [char('['), word(mark), char(']')];
        out.push(...(selector[i + 1].v === 'defined' ? [char(':'), { t: 'call', v: 'not' } as Token, ...tag, char(')')] : tag));
        i++;
      }
    }
    out.push(t);
    if (is(t, '{') || is(t, '}') || is(t, ';')) from = out.length;
  }
  return out;
}

export interface Kept { owner: Node | null; media: string; css: string }

/** All styles of a page or shadow root, in the order they count. `copy` is the frozen tree, to see which rules it needs. */
export async function stylesOf(live: Scope, copy: ParentNode, files: Files, idle: Set<string>, ref: UrlOf): Promise<Kept[]> {
  const doc = live.nodeType === 9 ? (live as Document) : live.ownerDocument!, page = doc.URL.replace(/#.*$/, '');
  const known = new Map<string, boolean>();
  const matches = (selector: Token[]) => {
    const s = bare(selector);
    if (s === undefined) return true;
    if (!known.has(s)) { let hit = true; try { hit = !!copy.querySelector(s); } catch { /* newer than this browser, or never valid */ } known.set(s, hit); }
    return known.get(s)!;
  };
  const sheets = [...live.styleSheets, ...live.adoptedStyleSheets].filter((s) => !s.disabled);
  return Promise.all(sheets.map(async (sheet) => {
    const text = await whole(await textOf(sheet, files), sheet.href ?? doc.baseURI, page, files, sheet.href ? [sheet.href] : []);
    return { owner: sheet.ownerNode, media: sheet.media.mediaText, css: write(marks(prune(lex(text), matches, idle)), (u) => (u.startsWith('#') ? u : ref(u))) };
  }));
}
