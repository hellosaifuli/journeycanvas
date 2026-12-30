/**
 * Reads CSS into tokens the way browsers do (css-syntax-3) and writes them back in one plain spelling.
 * Regular expressions on raw CSS are easy to fool with escapes such as \75rl(. Here every address is a token of its own.
 */

export type Kind =
  | 'space'
  /** Where a comment, or something that was left out, used to be. */
  | 'gap'
  | 'string'
  /** url(...) and src(...), with or without quotes. */
  | 'url'
  | 'word'
  /** A name and its opening bracket. */
  | 'call'
  | 'at' | 'hash' | 'number'
  /** Any other single character. */
  | 'char';
export interface Token { t: Kind; v: string }

/* Taken in pieces, because one very long name would use up the memory of the expression. */
const NAME = /(?:[-\w\u0080-\uffff]|\\(?:[0-9a-f]{1,6}[ \t\n]?|[^\n])){1,9999}/iy;
const STARTS = /--|-?(?:[a-z_\u0080-\uffff]|\\[^\n])/iy;
const NUMBER = /[+-]?(?:\d+\.\d+|\.\d+|\d+)(?:e[+-]?\d+)?/iy;
const SPACE = /[ \t\n]+/y;
const QUOTED = /[ \t\n]*["']/y;

const letter = (hex: string) => { const n = parseInt(hex, 16); return !n || n > 0x10ffff || (n >= 0xd800 && n < 0xe000) ? '\ufffd' : String.fromCodePoint(n); };
const plain = (s: string) => (s.includes('\\') ? s.replace(/\\(?:([0-9a-f]{1,6})[ \t\n]?|\n|([^\n])|$)/gi, (_, hex, other) => (hex ? letter(hex) : other ?? '')) : s);

export function lex(source: string): Token[] {
  const css = source.replace(/\r\n?|\f/g, '\n').replace(/\0/g, '\ufffd'), out: Token[] = [];
  let i = 0;
  const take = (re: RegExp) => { re.lastIndex = i; const m = re.exec(css); if (m) i = re.lastIndex; return m?.[0]; };
  const at = (re: RegExp, where: number) => { re.lastIndex = where; return re.test(css); };
  const word = () => { const parts: string[] = []; for (let p = take(NAME); p; p = take(NAME)) parts.push(p); return plain(parts.join('')); };
  /** Reads a string from its quote on. Undefined when a line ends inside it, which browsers throw away. */
  const string = (): string | undefined => {
    const quote = css[i++], from = i;
    for (; i < css.length; i++) {
      if (css[i] === quote) return plain(css.slice(from, i++));
      if (css[i] === '\n') return undefined;
      if (css[i] === '\\') i++;
    }
    i = css.length;
    return plain(css.slice(from));
  };
  /** `inner` is for what stands behind an address. There an address is a bracket like any other, or a long row of them would go too deep. */
  const next = (inner = false): Token => {
    const c = css[i];
    if (c === ' ' || c === '\n' || c === '\t') { take(SPACE); return { t: 'space', v: ' ' }; }
    if (c === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 2; return { t: 'gap', v: '' }; }
    if (c === '"' || c === "'") { const v = string(); return v === undefined ? { t: 'gap', v: '' } : { t: 'string', v }; }
    if (c === '#' && at(NAME, i + 1)) { i++; return { t: 'hash', v: word() }; }
    const n = take(NUMBER);
    if (n) return { t: 'number', v: n };
    if (css.startsWith('-->', i)) { i += 3; return { t: 'gap', v: '' }; }
    if (css.startsWith('<!--', i)) { i += 4; return { t: 'gap', v: '' }; }
    if (c === '@' && at(STARTS, i + 1)) { i++; return { t: 'at', v: word() }; }
    if (at(STARTS, i)) {
      const v = word();
      if (css[i] !== '(') return { t: 'word', v };
      i++;
      return /^(url|src)$/i.test(v) && !(inner && at(QUOTED, i)) ? address() : { t: 'call', v };
    }
    i++;
    return c === '\\' ? { t: 'gap', v: '' } : { t: 'char', v: c };
  };
  const address = (): Token => {
    take(SPACE);
    if (css[i] === '"' || css[i] === "'") {
      const v = string();
      // Anything after the address, such as crossorigin(), is left out.
      for (let deep = 1; i < css.length && deep; ) { const t = next(true); if (t.t === 'call' || (t.t === 'char' && t.v === '(')) deep++; else if (t.t === 'char' && t.v === ')') deep--; }
      return { t: 'url', v: v ?? '' };
    }
    const from = i;
    let bad = false;
    for (; i < css.length && css[i] !== ')'; i++) if (css[i] === '\\') i++; else if (css[i] === '"' || css[i] === "'" || css[i] === '(' || css[i] < ' ' && css[i] !== '\n' && css[i] !== '\t') bad = true;
    let end = i++;
    while (end > from && ' \t\n'.includes(css[end - 1]) && css[end - 2] !== '\\') end--;
    const raw = css.slice(from, end);
    return { t: 'url', v: bad || /(^|[^\\])[ \t\n]/.test(raw.replace(/\\[0-9a-f]{1,6}[ \t\n]/gi, '')) ? '' : plain(raw) };
  };
  while (i < css.length) out.push(next());
  return out;
}

/* A browser may see other letters as part of a name than we do, so everything outside ASCII is written as an escape. */
const escaped = (c: string) => `\\${c.codePointAt(0)!.toString(16)} `;
const name = (v: string) => v.replace(/^-?\d|[^-\w]/gu, (c) => (/^-\d/.test(c) ? `-${escaped(c[1])}` : escaped(c))).replace(/^-$/, '\\2d ');
/** Never holds a < or &, so it stays one string wherever HTML puts it. */
export const quote = (v: string) => `"${v.replace(/["\\<>&\u0000-\u001f\u007f]/g, escaped)}"`;

export type UrlOf = (address: string) => string;

const IMAGES = /^(-\w+-)?(image-set|image|cross-fade)$/i;
/** What may stand inside image-set(). var() and the like could bring in an address as a plain string. */
const IN_IMAGES = /^(type|calc|(-\w+-)?(repeating-)?(linear|radial|conic)-gradient|rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)$/i;

/** How many selectors a rule inside other rules may stand for. */
const MOST_SELECTORS = 100_000;

/** Writes tokens back as CSS. Every address goes through `urlOf`. @import, @charset and @namespace are left out: freeze puts imports in place itself. */
export function write(tokens: Token[], urlOf: UrlOf): string {
  const out: string[] = [];
  /** The function we are in, and whether an image-set() is around it, for every open bracket. */
  const open = [{ call: '', images: false, weight: 1 }];
  /** Commas and & since the last rule. Each stands for the whole selector around it, so 20 rules inside each other can keep a browser busy for ever. */
  let refs = 0;
  /** True where a space or a comment makes no difference. */
  const idle = () => { const last = out[out.length - 1]; return !last || last === ' ' || last === ';' || last === '{' || last === '}'; };
  const gap = () => { if (!idle() && out[out.length - 1] !== '/**/') out.push('/**/'); };
  for (let i = 0; i < tokens.length; i++) {
    const { t, v } = tokens[i];
    const { call, images, weight } = open[open.length - 1];
    if (t === 'space') { if (!idle()) out.push(' '); }
    else if (t === 'gap') gap();
    else if (t === 'string') out.push(IMAGES.test(call) ? `url(${quote(urlOf(v))})` : quote(v));
    else if (t === 'url') out.push(`url(${quote(urlOf(v))})`);
    else if (t === 'word') out.push(name(v));
    else if (t === 'hash') out.push(`#${v.replace(/[^-\w]/gu, escaped)}`);
    else if (t === 'number') out.push(v);
    else if (t === 'call') {
      if (images && !IMAGES.test(v) && !IN_IMAGES.test(v)) { i = closing(tokens, i); gap(); } else { out.push(`${name(v)}(`); open.push({ call: v, images: images || IMAGES.test(v), weight }); }
    } else if (t === 'at') {
      if (/^(import|charset|namespace)$/i.test(v)) { i = statement(tokens, i); gap(); } else out.push(`@${name(v)}`);
    } else {
      if (v === '&' || v === ',') refs++;
      const more = v === '{' ? weight * (refs + 1) : weight;
      if (weight > 1 && more > MOST_SELECTORS) { out.push('{}'); i = closing(tokens, i); refs = 0; continue; }
      if (v === '(' || v === '[' || v === '{') open.push({ call, images, weight: more });
      else if ((v === ')' || v === ']' || v === '}') && open.length > 1) open.pop();
      if (v === '{' || v === '}' || v === ';') refs = 0;
      // "</style" and "&lt;" can't be spelled this way.
      const after = tokens[i + 1];
      out.push(v);
      if (v === '<' && !(after?.t === 'char' && after.v === '=')) out.push(' ');
      else if (v === '&' && after && after.t !== 'space' && !(after.t === 'char' && after.v !== '&' && after.v !== '#')) out.push('/**/');
    }
  }
  return out.join('');
}

const OPENS = '([{', SHUTS = ')]}';
/** The place of the bracket that closes the one at `from`. */
export function closing(tokens: Token[], from: number): number {
  let deep = 0;
  for (let i = from; i < tokens.length; i++) {
    const { t, v } = tokens[i];
    if (t === 'call' || (t === 'char' && OPENS.includes(v))) deep++;
    else if (t === 'char' && SHUTS.includes(v) && !--deep) return i;
  }
  return tokens.length;
}
/** The last token of the statement at `from`: its semicolon, its block, or the end of what it stands in. */
export function statement(tokens: Token[], from: number): number {
  for (let i = from; i < tokens.length; i++) {
    const { t, v } = tokens[i];
    if (t === 'call' || (t === 'char' && (v === '(' || v === '['))) i = closing(tokens, i);
    else if (t === 'char' && v === '{') return closing(tokens, i);
    else if (t === 'char' && v === ';') return i;
    else if (t === 'char' && v === '}') return i - 1;
  }
  return tokens.length;
}
export const is = (token: Token | undefined, v: string) => token?.t === 'char' && token.v === v;
