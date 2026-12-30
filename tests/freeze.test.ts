import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_PACKED } from '../src/share/bundle';
import type { Bundle } from '../src/share/bundle';
import { lex, write } from '../src/share/css';
import { hashOf } from '../src/share/files';
import { pack, readBundle, unpack } from '../src/share/pack';
import { emptyJourney } from '../src/journey';

const css = (s: string) => write(lex(s), (u) => `[${u}]`);
const png = `data:image/png;base64,${'A'.repeat(40)}`, hash = hashOf(png);
const bundle = (): Bundle => ({
  v: 1, slug: 'buy', journey: { ...emptyJourney('Buy', 'phone'), screens: [{ id: 'a', x: 0, y: 0, story: 'cart--default' }, { id: 'b', x: 9, y: 0, missing: 'Sold out' }], approvals: [{ by: 'Ann', at: '2026-01-01T00:00:00.000Z', screens: { a: 'cart--default#1' }, links: [] }] },
  prints: { 'cart--default': '1' }, stories: { 'cart--default': { id: 'cart--default', title: 'Screens/Cart', name: 'Default' } },
  screens: { 'cart--default': `<!doctype html><img src="jc-asset:${hash}">é` }, assets: { [hash]: png },
});

describe('reading CSS', () => {
  it('finds every address, however it is spelled', () => {
    for (const s of ['url(x)', 'url( "x" )', "URL('x')", '\\75rl(x)', 'u\\000072 l(\\78)', 'src("x")', 'url("x" crossorigin(a))']) expect(css(s)).toBe('url("[x]")');
    expect(css('image-set("x" type("image/png") 1x)')).toBe('image-set(url("[x]") type("image/png") 1x)');
    expect(css('image-set(var(--a) 1x)')).toBe('image-set(/**/ 1x)');
  });
  it('leaves imports and comments out', () => {
    expect(css('/* /home/me */@import "x";@\\69mport url(y);a/*b*/{c:d}')).toBe('a/**/{c:d}');
    expect(css('a{b:c;@import "x"}')).toBe('a{b:c;}');
  });
  it('can not close a style element or spell an entity', () => {
    expect(css('a{b:"</style>&lt;"}&lt;')).not.toMatch(/<\/|&\w/);
    expect(css('@media (width<=5px) and (3px<width){}')).toBe('@media (width<=5px) and (3px< width){}');
  });
  it('reads long rows without running out of memory', () => {
    expect(css('url("a" '.repeat(100_000))).toBe('url("[a]")');
    expect(css('url("a" url(b()) c)d')).toBe('url("[a]") c)d');
    expect(css('\\61'.repeat(200_000)).length).toBe(200_000);
  });
  it('stops rules inside rules that stand for millions', () => {
    expect(css(`${'a,b{'.repeat(9)}c:d${'}'.repeat(9)}`)).toBe(`${'a,b{'.repeat(9)}c:d${'}'.repeat(9)}`);
    expect(css(`${'a,b{'.repeat(40)}c:d${'}'.repeat(40)}e{f:g}`)).toBe(`${'a,b{'.repeat(16)}a,b{}${'}'.repeat(16)}e{f:g}`);
  });
  it('keeps odd names and numbers', () => {
    expect(css('.md\\:w-1\\/2,#\\31 a,.é{margin:-.5e3px +1% U+4E00-9FFF}')).toBe('.md\\3a w-1\\2f 2,#1a,.\\e9 {margin:-.5e3px +1% U+4E00-9FFF}');
  });
});

describe('packing', () => {
  it('opens what it packed', async () => {
    const file = await pack(bundle());
    expect(file.type).toBe('application/gzip');
    expect(await unpack(file)).toEqual(bundle());
    expect(await unpack(await file.arrayBuffer())).toEqual(bundle());
  });
  it('keeps only what the journey uses, and nothing it does not know', () => {
    const more = { ...bundle(), secret: 1, prints: { 'cart--default': '1', other: '2' }, screens: { ...bundle().screens, other: 'x' } };
    Object.assign(more.stories['cart--default'], { importPath: './src/x.tsx' });
    expect(readBundle(more)).toEqual(bundle());
  });
  it('refuses a file with the wrong shape', () => {
    const bad: ((b: any) => void)[] = [(b) => { b.v = 0; }, (b) => { b.slug = '../x'; }, (b) => { b.journey = []; }, (b) => { b.journey.screens = 'x'; }, (b) => { b.screens = { 'cart--default': 1 }; }, (b) => { b.stories['cart--default'].id = 'x'; }, (b) => { b.prints = null; }, (b) => { b.assets = { zz: png }; }, (b) => { b.assets[hash] = 'data:text/html;base64,AAAA'; }, (b) => { b.assets[hash] = 'https://example.com/x.png'; }, (b) => { b.assets[hash] = `${png}" onload="x`; }];
    for (const change of bad) { const b = bundle(); change(b); expect(() => readBundle(b)).toThrow(); }
    // A name that every object has, a picture that can't be read, and more cards than a page can show.
    const nasty: ((b: any) => void)[] = [(b) => { b.slug = 'constructor'; }, (b) => { b.journey.screens[0].story = 'constructor'; }, (b) => { b.journey.screens[0].story = '__proto__'; }, (b) => { b.assets[hash] = 'data:image/png;base64,AAAAA'; }];
    for (const change of nasty) { const b = bundle(); change(b); expect(() => readBundle(b)).toThrow('damaged'); }
    const cards = Array.from({ length: 1001 }, (_, i) => ({ id: `s${i}`, x: 0, y: 0, missing: 'x' }));
    expect(() => readBundle({ ...bundle(), journey: { ...bundle().journey, screens: cards } })).toThrow('up to 1000 cards');
    expect(() => readBundle({ ...bundle(), v: 2 })).toThrow('newer version');
    const screens = Array.from({ length: 101 }, (_, i) => ({ id: `s${i}`, x: 0, y: 0, story: `s--${i}` }));
    expect(() => readBundle({ ...bundle(), journey: { ...bundle().journey, screens } })).toThrow('up to 100');
  });
  it('refuses a file that is damaged or too big', async () => {
    await expect(unpack(new Blob(['hello']))).rejects.toThrow('damaged');
    await expect(unpack(new Blob([gzipSync('{"v":1')]))).rejects.toThrow('damaged');
    await expect(unpack(new Blob([gzipSync(JSON.stringify(bundle())).subarray(0, 60)]))).rejects.toThrow('damaged');
    await expect(unpack(new ArrayBuffer(MAX_PACKED + 1))).rejects.toThrow('larger than 20 MB');
    await expect(unpack(new Blob([gzipSync(Buffer.alloc(90 * 1024 * 1024, 32))]))).rejects.toThrow('larger than 80 MB');
    await expect(pack({ ...bundle(), assets: { [hash]: 'x'.repeat(81 * 1024 * 1024) } })).rejects.toThrow('a link holds 80 MB');
  });
  it('reads a picture of 30 MB', () => { const b = bundle(); b.assets[hash] = `data:image/png;base64,${'A'.repeat(30e6)}`; expect(readBundle(b).assets[hash].length).toBeGreaterThan(30e6 - 1); });
});
