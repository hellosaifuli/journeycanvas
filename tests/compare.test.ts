import { describe, expect, it } from 'vitest';
import { compare } from '../share-src/compare';
import { emptyJourney } from '../src/journey';
import type { Screen } from '../src/journey';
import type { Bundle } from '../src/share/bundle';

const bundle = (screens: Screen[], html: Record<string, string>): Bundle => ({ v: 1, slug: 'a', journey: { ...emptyJourney('A', 'phone'), screens }, prints: {}, stories: {}, screens: html, assets: {} });
const at = (id: string, story: string, x = 0): Screen => ({ id, story, x, y: 0 });
const said = (a: Bundle, b: Bundle) => compare(a, b).map((p) => `${p.kind} ${(p.after ?? p.before)!.id}`);

describe('two versions', () => {
  it('puts what changed first, and what is the same last', () => {
    expect(said(bundle([at('a', 'a'), at('b', 'b', 300), at('c', 'c', 600)], { a: '1', b: '1', c: '1' }), bundle([at('a', 'a'), at('b', 'b', 300), at('d', 'd', 900)], { a: '1', b: '2', d: '1' }))).toEqual(['changed b', 'added d', 'removed c', 'same a']);
  });
  it('knows a screen by its story when its id is a new one', () => {
    expect(said(bundle([at('a', 'home')], { home: '1' }), bundle([at('z', 'home', 40)], { home: '1' }))).toEqual(['same z']);
  });
  it('sees another size, and a screen that got built', () => {
    expect(said(bundle([at('a', 'a')], { a: '1' }), bundle([{ ...at('a', 'a'), size: 'desktop' }], { a: '1' }))).toEqual(['changed a']);
    expect(said(bundle([{ id: 'a', missing: 'Cart', x: 0, y: 0 }], {}), bundle([at('a', 'cart')], { cart: '1' }))).toEqual(['changed a']);
  });
});
