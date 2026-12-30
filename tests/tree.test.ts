import { expect, test } from 'vitest';
import type { Stories } from '../src/journey';
import { likelyScreens, nextSize, rowsOf, storyTree, usualSize } from '../src/page/tree';

const make = (...list: [title: string, ...names: string[]][]): Stories =>
  Object.fromEntries(list.flatMap(([title, ...names]) => names.map((name) => { const id = `${title}--${name}`.toLowerCase(); return [id, { id, title, name, importPath: './x.tsx' }]; }))) as Stories;
const text = (stories: Stories, find = '') => rowsOf(storyTree(stories, find), (b) => b.open).map((r) => `${'  '.repeat(r.depth)}${r.branch ? `${r.branch.kind} ${r.branch.name}` : `story ${r.story!.name}`}${r.branch && r.story ? ' +' : ''}`);

const app = make(['Screens/Cart', 'Default', 'Empty'], ['Screens/Home', 'Default'], ['Components/Forms/Input', 'Text', 'Error'], ['Components/Button', 'Primary', 'Quiet'], ['Logo', 'Default', 'Small']);

test('whole screens come first and open, the rest waits closed', () => {
  expect(text(app)).toEqual(['root Screens', 'component Cart', '  story Default', '  story Empty', 'component Home +', 'root Components', 'component Logo']);
});

test('without anything that is called a screen, the first level is open', () => {
  expect(text(make(['Components/Button', 'Primary', 'Quiet'], ['Logo', 'Default', 'Small']))).toEqual(['root Components', 'component Button', 'component Logo', '  story Default', '  story Small']);
});

test('a search opens what it finds and drops the rest', () => {
  expect(text(app, 'input err')).toEqual(['root Components', 'folder Forms', '  component Input +']);
  expect(text(app, 'nothing here')).toEqual([]);
});

test('a component can also hold other components', () => {
  expect(text(make(['Pages/Shop', 'Default', 'Busy'], ['Pages/Shop/Filter', 'Default']))).toEqual(['root Pages', 'component Shop', '  story Default', '  story Busy', '  component Filter +']);
});

test('a folder that gets its own stories later is a component', () => {
  expect(storyTree(make(['Pages/Shop/Filter', 'Default'], ['Pages/Shop', 'Default', 'Busy']))[0].branches[0].kind).toBe('component');
});

test('finds the whole screens to start with, one story of each', () => {
  const ids = (stories: Stories, size: 'phone' | 'desktop' = 'desktop') => likelyScreens(stories, size).map((s) => `${s.title}, ${s.name}`);
  expect(ids(app)).toEqual(['Screens/Cart, Default', 'Screens/Home, Default']);
  expect(ids(make(['Shop/Checkout page', 'Loading', 'Filled'], ['Shop/PageHeader', 'Default'], ['Shop/OrderScreen', 'Error']))).toEqual(['Shop/Checkout page, Filled', 'Shop/OrderScreen, Error']);
  const both = make(['Pages/Cart', 'Default - Desktop', 'Default - Mobile'], ['Pages/Home', 'Default']);
  expect(ids(both, 'phone')).toEqual(['Pages/Cart, Default - Mobile', 'Pages/Home, Default']);
  expect(ids(both)).toEqual(['Pages/Cart, Default - Desktop', 'Pages/Home, Default']);
});

test('takes the size that most screens say they are for', () => {
  expect(usualSize(app)).toBe('desktop');
  expect(usualSize(make(['Pages/Cart', 'Mobile'], ['Pages/Home', 'Mobile', 'Desktop']))).toBe('phone');
});

test('the size is the one that fits the window when no screen says its own', () => {
  expect(usualSize(app, 'phone')).toBe('phone');
  expect(usualSize(make(['Pages/Cart', 'Desktop']), 'phone')).toBe('desktop');
});

test('another journey is for the same size as the last one, or as most of them', () => {
  const all = { a: { size: 'phone' as const }, b: { size: 'phone' as const }, c: { size: 'tablet' as const } };
  expect(nextSize(all, 'c')).toBe('tablet');
  expect(nextSize(all, 'gone')).toBe('phone');
  expect(nextSize(all, 'constructor')).toBe('phone');
  expect(nextSize({})).toBe(undefined);
});
