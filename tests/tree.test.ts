import { expect, test } from 'vitest';
import type { Stories } from '../src/journey';
import { rowsOf, storyTree } from '../src/page/tree';

const make = (...list: [title: string, ...names: string[]][]): Stories =>
  Object.fromEntries(list.flatMap(([title, ...names]) => names.map((name) => { const id = `${title}--${name}`.toLowerCase(); return [id, { id, title, name, importPath: './x.tsx' }]; }))) as Stories;
const text = (stories: Stories, find = '') => rowsOf(storyTree(stories, find), (b) => b.open).map((r) => `${'  '.repeat(r.depth)}${r.branch ? `${r.branch.kind} ${r.branch.name}` : `story ${r.story!.name}`}${r.branch && r.story ? ' +' : ''}`);

const app = make(['Screens/Cart', 'Default', 'Empty'], ['Screens/Home', 'Default'], ['Components/Forms/Input', 'Text', 'Error'], ['Components/Button', 'Primary', 'Quiet'], ['Logo', 'Default', 'Small']);

test('keeps the sidebar order, opens screens and leaves components closed', () => {
  expect(text(app)).toEqual([
    'root Screens', 'component Cart', '  story Default', '  story Empty', 'component Home +',
    'root Components', 'folder Forms', 'component Button',
    'component Logo', '  story Default', '  story Small',
  ]);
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
