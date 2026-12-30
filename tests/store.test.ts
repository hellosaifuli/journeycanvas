import { spawn } from 'node:child_process';
import { chmodSync, existsSync, lutimesSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'tsup';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EVERY, emptyJourney, makeApproval, printJourney } from '../src/journey';
import type { Screen, Stories } from '../src/journey';
import { AGENT_NOTES, AGENT_SEEN, SERVER_NOTE } from '../src/protocol';
import {
  changeJourney, cleanAddress, createJourney, ensureProject, fingerprint, fingerprints, journeysDir, listJourneys, loadJourney, patchJourney, readAgentNotes, readOnline, readProject, readServerNote, removeJourney, removeServerNote,
  restoreJourney, trace, writeAgentNote, writeOnline, writeServerNote,
} from '../src/store';

const top = realpathSync(mkdtempSync(join(tmpdir(), 'journey-store-')));
afterAll(() => rmSync(top, { recursive: true, force: true }));
let project: string, dir: string, count = 0;
beforeEach(() => { project = join(top, `p${count++}`); dir = journeysDir(join(project, '.storybook')); mkdirSync(dir, { recursive: true }); });

const put = (path: string, text: string | Buffer, base = project) => { const file = join(base, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
const screen = (id: string, x = 0): Screen => ({ id, x, y: 0, story: `${id}--default` });
const canLink = process.platform !== 'win32';

describe('journeys on disk', () => {
  it('creates, reads, patches and removes a journey', () => {
    const { slug, journey } = createJourney(dir, 'Order a snack', 'phone', { screens: { a: screen('a') } });
    expect(slug).toBe('order-a-snack');
    expect(loadJourney(dir, slug)).toEqual(journey);
    expect(readFileSync(join(dir, 'order-a-snack.journey.json'), 'utf8')).toBe(printJourney(journey));
    expect(patchJourney(dir, slug, { name: 'Snack', screens: { b: screen('b') } }).screens).toHaveLength(2);
    expect(listJourneys(dir)).toMatchObject({ journeys: { 'order-a-snack': { name: 'Snack' } }, broken: {} });
    const last = loadJourney(dir, slug);
    expect(removeJourney(dir, slug)).toEqual(last);
    expect(() => loadJourney(dir, slug)).toThrow(/no journey "order-a-snack"/);
    expect(restoreJourney(dir, slug, last)).toEqual(loadJourney(dir, slug));
    expect(readdirSync(dir)).toEqual(['order-a-snack.journey.json']);
  });
  it('makes the folder when it is not there', () => {
    const far = join(project, 'design', 'flows');
    expect(listJourneys(far)).toEqual({ journeys: {}, broken: {} });
    expect(() => patchJourney(far, 'a', {})).toThrow(/no journey "a"/);
    expect(() => removeJourney(far, 'a')).toThrow(/no journey "a"/);
    createJourney(far, 'A');
    expect(Object.keys(listJourneys(far).journeys)).toEqual(['a']);
  });
  it('never overwrites a journey with a new one', () => {
    const slugs = ['Order a snack', 'order a snack!', 'Order: a snack'].map((name) => createJourney(dir, name).slug);
    expect(slugs).toEqual(['order-a-snack', 'order-a-snack-2', 'order-a-snack-3']);
    put('.storybook/journeys/pay.journey.json', 'not json');
    expect(createJourney(dir, 'Pay').slug).toBe('pay-2');
    expect(readFileSync(join(dir, 'pay.journey.json'), 'utf8')).toBe('not json');
    expect(() => restoreJourney(dir, 'pay', emptyJourney('Pay'))).toThrow(/new journey "pay"/);
  });
  it('reports a broken file with the reason, and leaves it alone', () => {
    put('.storybook/journeys/bad.journey.json', '{ oops');
    put('.storybook/journeys/merge.journey.json', '{\n<<<<<<< HEAD\n"name": "a"\n=======\n"name": "b"\n>>>>>>> b\n}');
    put('.storybook/journeys/Big Name.journey.json', printJourney(emptyJourney('Big')));
    put('.storybook/journeys/notes.txt', 'hi');
    mkdirSync(join(dir, 'folder.journey.json'));
    createJourney(dir, 'Good');
    const { journeys, broken } = listJourneys(dir);
    expect(Object.keys(journeys)).toEqual(['good']);
    expect(Object.keys(broken).sort()).toEqual(['Big Name', 'bad', 'folder', 'merge']);
    expect(broken.bad).toMatch(/isn't valid JSON/);
    expect(broken.merge).toMatch(/merge conflict/);
    expect(broken['Big Name']).toMatch(/Rename this file to "big-name.journey.json"/);
    expect(() => patchJourney(dir, 'bad', { name: 'x' })).toThrow(/"bad.journey.json" can't be opened/);
    expect(() => removeJourney(dir, 'bad')).toThrow(/can't be opened/);
    expect(readFileSync(join(dir, 'bad.journey.json'), 'utf8')).toBe('{ oops');
    expect(readdirSync(dir).filter((f) => f.startsWith('.'))).toEqual([]);
  });
  it('reads a file saved by Notepad, with a byte order mark and \\r\\n', () => {
    put('.storybook/journeys/win.journey.json', '\uFEFF' + printJourney(emptyJourney('Win')).replaceAll('\n', '\r\n'));
    expect(loadJourney(dir, 'win').name).toBe('Win');
  });
  it('does not write when nothing changed', () => {
    const file = put('.storybook/journeys/a.journey.json', JSON.stringify(emptyJourney('A'), null, 8));
    utimesSync(file, 1000, 1000);
    patchJourney(dir, 'a', { name: 'A', screens: { nope: null } });
    expect(statSync(file).mtimeMs).toBe(1_000_000);
    patchJourney(dir, 'a', { name: 'B' });
    expect(statSync(file).mtimeMs).toBeGreaterThan(1_000_000);
  });
  it('changes approvals only through a whole journey', () => {
    const { slug } = createJourney(dir, 'A', 'phone', { screens: { a: screen('a') } });
    changeJourney(dir, slug, (j) => ({ ...j, approvals: [makeApproval(j, {}, 'Kim')] }));
    const approvals = loadJourney(dir, slug).approvals;
    expect(approvals).toHaveLength(1);
    patchJourney(dir, slug, { version: 1, name: 'B', screens: {}, links: {}, comments: {}, approvals: [] } as object);
    expect(changeJourney(dir, slug, () => ({ name: 'C' }))).toMatchObject({ name: 'C', approvals });
    expect(loadJourney(dir, slug).approvals).toEqual(approvals);
    for (const bad of [undefined, null, 'x', []]) expect(() => patchJourney(dir, slug, bad as object)).toThrow(/nothing was saved/);
  });
  it.each(['../secret', '..', '/etc/passwd', 'C:\\x', 'a/../../secret', '', 'A', undefined as unknown as string, { toString: () => 'a' } as unknown as string])('refuses %j as an id', (slug) => {
    const secret = put('.storybook/secret.journey.json', printJourney(emptyJourney('Secret')));
    for (const act of [() => loadJourney(dir, slug), () => patchJourney(dir, slug, { name: 'x' }), () => removeJourney(dir, slug), () => restoreJourney(dir, slug, emptyJourney('x'))]) expect(act).toThrow(/isn't a journey id/);
    expect(readFileSync(secret, 'utf8')).toContain('Secret');
    expect(readdirSync(dir)).toEqual([]);
  });
  it.runIf(canLink)('does not follow a link out of the folder', () => {
    const secret = put('outside/secret.json', printJourney(emptyJourney('Secret')));
    symlinkSync(secret, join(dir, 'leak.journey.json'));
    symlinkSync(join(project, 'outside', 'new.json'), join(dir, 'dangling.journey.json'));
    expect(listJourneys(dir).journeys).toEqual({});
    expect(listJourneys(dir).broken.leak).toMatch(/is a link/);
    for (const act of [() => loadJourney(dir, 'leak'), () => patchJourney(dir, 'leak', { name: 'x' }), () => removeJourney(dir, 'leak')]) expect(act).toThrow(/is a link/);
    expect(createJourney(dir, 'Dangling').slug).toBe('dangling-2');
    // A lock that is really a link must not become a way out either. Only the link itself goes.
    createJourney(dir, 'A');
    symlinkSync(secret, join(dir, '.a.lock'));
    lutimesSync(join(dir, '.a.lock'), 1000, 1000);
    expect(patchJourney(dir, 'a', { name: 'B' }).name).toBe('B');
    expect(readFileSync(secret, 'utf8')).toBe(printJourney(emptyJourney('Secret')));
    expect(existsSync(join(project, 'outside', 'new.json'))).toBe(false);
  });
  it('clears a lock that a crashed program left behind', () => {
    createJourney(dir, 'A');
    const lock = put('.storybook/journeys/.a.lock', '{ half');
    utimesSync(lock, Date.now() / 1000 - 60, Date.now() / 1000 - 60);
    const start = Date.now();
    expect(patchJourney(dir, 'a', { name: 'B' }).name).toBe('B');
    expect(Date.now() - start).toBeLessThan(1000);
    expect(readdirSync(dir)).toEqual(['a.journey.json']);
  });
  it.runIf(canLink && process.getuid?.() !== 0)('gives the lock back when the folder is read-only', () => {
    createJourney(dir, 'A');
    chmodSync(dir, 0o500);
    try { expect(() => patchJourney(dir, 'a', { name: 'B' })).toThrow(/EACCES/); } finally { chmodSync(dir, 0o700); }
  });
});

describe('several programs at once', () => {
  let store: string;
  beforeAll(async () => {
    await build({ entry: ['src/store.ts'], outDir: join(top, 'built'), format: 'esm', target: 'node20', config: false, silent: true, dts: false, clean: false, outExtension: () => ({ js: '.mjs' }) });
    store = pathToFileURL(join(top, 'built', 'store.mjs')).href;
  }, 60_000);

  const run = (code: string) => new Promise<void>((done, fail) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', `import * as store from ${JSON.stringify(store)}; const dir = ${JSON.stringify(dir)}; ${code}`], { stdio: ['ignore', 'inherit', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('exit', (exit) => (exit ? fail(new Error(err)) : done()));
  });

  it('loses no edit when eight programs patch one file, and nobody reads half a file', async () => {
    createJourney(dir, 'Busy', 'phone');
    const writers = Array.from({ length: 8 }, (_, w) => run(`
      for (let i = 0; i < 40; i++) store.patchJourney(dir, 'busy', { screens: { ['w${w}-' + i]: { id: '', x: i, y: ${w}, story: 's' } } });
    `));
    const reader = run('for (const end = Date.now() + 1500; Date.now() < end;) store.loadJourney(dir, "busy");');
    await Promise.all([...writers, reader]);
    expect(loadJourney(dir, 'busy').screens).toHaveLength(320);
    expect(readdirSync(dir)).toEqual(['busy.journey.json']);
  }, 60_000);

  it('goes on after a program is killed while it holds the lock', async () => {
    createJourney(dir, 'Busy', 'phone');
    const writer = (w: number) => run(`for (let i = 0; i < 20; i++) store.patchJourney(dir, 'busy', { screens: { ['w${w}-' + i]: { id: '', x: i, y: 0, story: 's' } } });`);
    await run('store.changeJourney(dir, "busy", () => process.kill(process.pid, "SIGKILL"));').catch(() => {});
    expect(readdirSync(dir)).toContain('.busy.lock');
    await Promise.all([1, 2, 3, 4].map(writer));
    expect(loadJourney(dir, 'busy').screens).toHaveLength(80);
    expect(readdirSync(dir)).toEqual(['busy.journey.json']);
  }, 60_000);

  it('gives every program its own slug for the same name', async () => {
    await Promise.all(Array.from({ length: 6 }, () => run('for (let i = 0; i < 5; i++) store.createJourney(dir, "Same", "phone");')));
    expect(Object.keys(listJourneys(dir).journeys)).toHaveLength(30);
  }, 60_000);
});

describe('fingerprints of what is around every story', () => {
  const story: Stories = { a: { id: 'a', title: 'A', name: 'A', importPath: './src/A.stories.tsx' } };
  const print = () => fingerprints(project, story, join(project, '.storybook'));
  beforeEach(() => { put('src/A.stories.tsx', 'import "../.storybook/preview";'); });
  it('has none without a preview file', () => expect(Object.keys(print())).toEqual(['a']));
  it('follows the preview file and the HTML beside it, apart from the stories', () => {
    put('.storybook/preview.tsx', 'import "../src/theme";'); put('src/theme.ts', 'red');
    const before = print();
    expect(before[EVERY]).toMatch(/^[0-9a-f]{12}$/);
    put('src/theme.ts', 'green!');
    const theme = print();
    put('.storybook/preview-head.html', '<link>');
    const head = print();
    expect(new Set([before, theme, head].map((p) => p[EVERY])).size).toBe(3);
    expect(new Set([before, theme, head].map((p) => p.a)).size).toBe(1);
  });
});

describe('fingerprints', () => {
  const app = (base = project) => {
    put('src/Cart.stories.tsx', 'import { Cart } from "./Cart";\nexport default { component: Cart };\n', base);
    put('src/Cart.tsx', 'import React from "react";\nimport { Row } from "./row";\nimport "./cart.css";\nimport photo from "./photo.png";\nexport * from "../lib/money.js";\nconst Late = () => import(/* chunk */ "./Late");\nconst old = require("./old");\nexport const Cart = () => null;\n', base);
    put('src/row/index.ts', 'import { Cart } from "../Cart";\nexport const Row = 1;\n', base);
    put('src/cart.css', '@import "./base.css";\n.a { background: url(./bg.svg#x) }\n', base);
    put('src/base.css', '.b { background: url("data:image/png;base64,aa") }', base);
    put('src/bg.svg', '<svg/>', base);
    put('src/photo.png', Buffer.from([137, 80, 78, 71, 13, 10, 0, 255]), base);
    put('src/Late.jsx', 'export default 1', base);
    put('src/old.cjs', 'module.exports = 1', base);
    put('lib/money.ts', 'export const money = 1', base);
    put('src/other.ts', 'export const other = 1', base);
    put('node_modules/react/index.js', 'module.exports = {}', base);
    return base;
  };
  const story = './src/Cart.stories.tsx';
  const print = () => fingerprint(project, story);
  const names = (stories = { a: { id: 'a', title: 'A', name: 'A', importPath: story } }) => trace(project, stories).files.map((f) => f.slice(project.length + 1).replaceAll('\\', '/')).sort();

  it('follows every kind of import, and stays in the project', () => {
    app();
    expect(names()).toEqual(['lib/money.ts', 'src/Cart.stories.tsx', 'src/Cart.tsx', 'src/Late.jsx', 'src/base.css', 'src/bg.svg', 'src/cart.css', 'src/old.cjs', 'src/photo.png', 'src/row/index.ts']);
    expect(print()).toMatch(/^[0-9a-f]{12}$/);
  });
  it.each(['src/Cart.stories.tsx', 'src/Cart.tsx', 'src/row/index.ts', 'src/base.css', 'src/bg.svg', 'src/photo.png', 'src/Late.jsx', 'src/old.cjs', 'lib/money.ts'])('changes when %s changes', (path) => {
    app();
    const before = print();
    expect(print()).toBe(before);
    writeFileSync(join(project, path), Buffer.concat([readFileSync(join(project, path)), Buffer.from(' ')]));
    expect(print()).not.toBe(before);
  });
  it('notices an edit of the same length', () => {
    app();
    const before = print();
    put('lib/money.ts', 'export const money = 2');
    expect(print()).not.toBe(before);
  });
  it('ignores what the story does not import', () => {
    app();
    const before = print();
    put('src/other.ts', 'export const other = 2');
    put('node_modules/react/index.js', 'changed');
    expect(print()).toBe(before);
  });
  it('is the same in another folder, with \\r\\n, and when files were made in another order', () => {
    app();
    const twin = join(top, `other place ${count}`);
    put('src/other.ts', '', twin);
    put('lib/money.ts', 'export const money = 1', twin);
    app(twin);
    for (const path of ['src/Cart.tsx', 'src/cart.css', 'src/row/index.ts']) writeFileSync(join(twin, path), readFileSync(join(twin, path), 'utf8').replaceAll('\n', '\r\n'));
    expect(fingerprint(twin, story)).toBe(print());
  });
  it('tells two files apart that swap their contents', () => {
    put('src/Cart.stories.tsx', 'import "./a"; import "./b";');
    put('src/a.ts', '1'); put('src/b.ts', '2');
    const before = print();
    put('src/a.ts', '2'); put('src/b.ts', '1');
    expect(print()).not.toBe(before);
  });
  it('gives the stories in one file the same print, and leaves out the ones without a file', () => {
    app();
    const at = (id: string, importPath?: string) => ({ id, title: 'A', name: 'A', importPath });
    const prints = fingerprints(project, { a: at('a', story), b: at('b', story), c: at('c', './gone.tsx'), d: at('d'), e: at('e', '../outside.ts'), f: at('f', 'virtual:/x') });
    expect(prints).toEqual({ a: print(), b: print() });
    expect(fingerprint(project, './gone.tsx')).toBe('');
  });
  it('never reads outside the project, not even through a link or an alias', () => {
    const outside = put(`outside-${count}.ts`, 'secret', top);
    put('src/Cart.stories.tsx', `import "../../outside-${count}"; import "./link"; import "@out/outside-${count}"; import "@nm/react";`);
    put('node_modules/react/index.js', 'x');
    put('tsconfig.json', '{ "compilerOptions": { "paths": { "@out/*": ["../*"], "@nm/*": ["./node_modules/*"] } } }');
    if (canLink) symlinkSync(outside, join(project, 'src', 'link.ts'));
    expect(names()).toEqual(['src/Cart.stories.tsx']);
  });

  describe('aliases', () => {
    const useAlias = (name = '@/ui/Button') => { put('src/Cart.stories.tsx', `import { Button } from "${name}";`); put('src/ui/Button.tsx', 'export const Button = 1'); };
    const both = ['src/Cart.stories.tsx', 'src/ui/Button.tsx'];
    it.each<[string, Record<string, string>, string?]>([
      ['a Next.js tsconfig, with comments and trailing commas', { 'tsconfig.json': '{\n  // see https://nextjs.org\n  "compilerOptions": {\n    /* "paths": {} */\n    "paths": { "@/*": ["./src/*",], },\n  },\n}\n' }],
      ['a baseUrl', { 'tsconfig.json': '{ "compilerOptions": { "baseUrl": "./src", "paths": { "@/*": ["*"] } } }' }],
      ['only a baseUrl', { 'tsconfig.json': '{ "compilerOptions": { "baseUrl": "src" } }' }, 'ui/Button'],
      ['jsconfig.json', { 'jsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["src/*"] } } }' }],
      ['a file that it extends', { 'tsconfig.json': '{ "extends": "./config/base" }', 'config/base.json': '{ "compilerOptions": { "paths": { "@/*": ["../src/*"] } } }' }],
      ['a list of files that it extends', { 'tsconfig.json': '{ "extends": ["@tsconfig/node20", "./config/base.json"] }', 'config/base.json': '{ "extends": "../tsconfig.json", "compilerOptions": { "paths": { "@/*": ["../src/*"] } } }' }],
      ['the project that Vite refers to', { 'tsconfig.json': '{ "files": [], "references": [{ "path": "./tsconfig.node.json" }, { "path": "./tsconfig.app.json" }] }', 'tsconfig.node.json': '{}', 'tsconfig.app.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }' }],
      ['the most specific pattern, then the next target', { 'tsconfig.json': '{ "compilerOptions": { "paths": { "*": ["./nope/*"], "@/*": ["./nope/*"], "@/ui/*": ["./gone/*", "./src/ui/*"] } } }' }],
      ['an exact name', { 'tsconfig.json': '{ "compilerOptions": { "paths": { "button": ["./src/ui/Button.tsx"] } } }' }, 'button'],
      ['a pattern with an ending, and configDir', { 'tsconfig.json': '{ "compilerOptions": { "paths": { "#/*.js": ["${configDir}/src/*.tsx"] } } }' }, '#/ui/Button.js'],
      ['the nearest config', { 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./nope/*"] } } }', 'src/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }' }],
      ['"imports" in package.json', { 'package.json': '{ "imports": { "#ui/*": "./src/ui/*.tsx" } }' }, '#ui/Button'],
      ['the file that "imports" keeps for Storybook', { 'package.json': '{ "imports": { "#button": { "storybook": "./src/ui/Button.tsx", "default": "./src/real.tsx" } } }', 'src/real.tsx': 'x' }, '#button'],
      ['the first file in "imports" that is for a browser', { 'package.json': '{ "imports": { "#button": { "types": "./src/b.d.ts", "node": "./src/real.tsx", "default": "./src/ui/Button.tsx" } } }', 'src/b.d.ts': 'x', 'src/real.tsx': 'x' }, '#button'],
      ['"imports" of the nearest package only', { 'package.json': '{ "imports": { "#ui/*": "./gone/*.tsx" } }', 'src/package.json': '{ "imports": { "#ui/*": ["./ui/*.tsx"] } }' }, '#ui/Button'],
    ])('follows %s', (_, files, name) => {
      useAlias(name);
      for (const [path, text] of Object.entries(files)) put(path, text);
      expect(names()).toEqual(both);
    });
    it('goes on without aliases when the config is broken', () => { useAlias(); put('tsconfig.json', '{ nope'); expect(names()).toEqual(['src/Cart.stories.tsx']); });
    it('leaves out the preview file of Storybook, which some stories import', () => {
      useAlias('#storybook/preview'); put('package.json', '{ "imports": { "#storybook/preview": "./.storybook/preview.tsx" } }'); put('.storybook/preview.tsx', 'x');
      expect(names()).toEqual(['src/Cart.stories.tsx']);
    });
    it('takes the most exact name in "imports" first, and puts the star in twice', () => {
      useAlias('#ui/Row.js'); put('src/any.tsx', 'x'); put('src/Row/Row.tsx', 'x');
      put('package.json', '{ "imports": { "#ui/*": "./src/any.tsx", "#ui/*.js": "./src/*/*.tsx" } }');
      expect(names()).toEqual(['src/Cart.stories.tsx', 'src/Row/Row.tsx']);
    });
    it('goes on when package.json is broken, or names another package', () => {
      useAlias('#react');
      for (const text of ['{ nope', '[]', '{ "imports": null }', '{ "imports": { "#react": "react", "#*": null } }']) { put('package.json', text); expect(names()).toEqual(['src/Cart.stories.tsx']); }
    });
  });

  it('stays quick with a file full of comments after an import', () => {
    put('src/Cart.stories.tsx', `import ${'/**/ '.repeat(20_000)}`);
    put('src/a.ts', 'x');
    const start = Date.now();
    expect(names()).toEqual(['src/Cart.stories.tsx']);
    put('src/Cart.stories.tsx', `import /* one * two **/ /***/ "./a";`);
    expect(names()).toEqual(['src/Cart.stories.tsx', 'src/a.ts']);
    expect(Date.now() - start).toBeLessThan(2000);
  });
  it('stays quick with hundreds of stories', () => {
    const stories = Object.fromEntries(Array.from({ length: 400 }, (_, i) => {
      put(`src/C${i}.stories.tsx`, `import { C } from "./C${i}";`);
      put(`src/C${i}.tsx`, `${Array.from({ length: 8 }, (_, k) => `import "./shared${(i + k) % 60}";`).join('\n')}\n${'// x\n'.repeat(200)}`);
      return [`c${i}`, { id: `c${i}`, title: `C${i}`, name: 'Default', importPath: `./src/C${i}.stories.tsx` }];
    }));
    for (let i = 0; i < 60; i++) put(`src/shared${i}.tsx`, i ? `import "./shared${i - 1}";` : '');
    fingerprints(project, stories);
    const start = performance.now();
    expect(Object.keys(fingerprints(project, stories))).toHaveLength(400);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('the note with the address', () => {
  it('is written, read and removed', () => {
    expect(readServerNote(project)).toBeUndefined();
    writeServerNote(project, { url: 'http://127.0.0.1:6006', pid: process.pid, dir: '.storybook/journeys' });
    expect(readServerNote(project)).toEqual({ url: 'http://127.0.0.1:6006', pid: process.pid, dir: '.storybook/journeys' });
    removeServerNote(project, process.pid + 1);
    expect(readServerNote(project)).toBeDefined();
    removeServerNote(project, process.pid);
    expect(existsSync(join(project, SERVER_NOTE))).toBe(false);
  });
  it('does not count when its server is gone, or when it makes no sense', async () => {
    const child = spawn(process.execPath, ['-e', '']);
    await new Promise((done) => child.on('exit', done));
    writeServerNote(project, { url: 'http://127.0.0.1:6006', pid: child.pid! });
    expect(readServerNote(project)).toBeUndefined();
    for (const text of ['', '{', 'null', '{"url":1,"pid":1}', `{"url":"http://x","pid":"${process.pid}"}`, '{"url":"http://x","pid":0}']) { put(SERVER_NOTE, text); expect(readServerNote(project)).toBeUndefined(); }
  });
});

describe('what the agents are doing', () => {
  it('is written, read, and gone after two minutes', () => {
    writeAgentNote(project, { name: 'Codex', slug: 'checkout', screen: 'cart' });
    expect(readAgentNotes(project)).toEqual([{ id: String(process.pid), name: 'Codex', slug: 'checkout', screen: 'cart', comment: undefined, at: expect.any(Number) }]);
    expect(readAgentNotes(project, Date.now() + AGENT_SEEN + 1000)).toEqual([]);
    expect(readdirSync(join(project, AGENT_NOTES))).toEqual([]);
  });

  it('leaves out an agent that stopped, and notes that make no sense', () => {
    put(`${AGENT_NOTES}/999999999.json`, JSON.stringify({ name: 'Gone', slug: 'a', at: Date.now() }));
    put(`${AGENT_NOTES}/${process.pid}.json`, '{ half');
    put(`${AGENT_NOTES}/readme.txt`, 'mine');
    expect(readAgentNotes(project)).toEqual([]);
    expect(existsSync(join(project, AGENT_NOTES, 'readme.txt'))).toBe(true);
    expect(readAgentNotes(join(project, 'nowhere'))).toEqual([]);
  });
});

describe('where the team\'s Storybook is online', () => {
  it('takes any page of it, with or without https', () => {
    expect(cleanAddress(' ui.example.com ')).toBe('https://ui.example.com/');
    expect(cleanAddress('https://ui.example.com/web/?path=/story/a--b#x')).toBe('https://ui.example.com/web/');
    expect(cleanAddress('https://ui.example.com/web/index.html?path=/docs/a')).toBe('https://ui.example.com/web/');
    expect(cleanAddress('http://192.168.1.5:6006')).toBe('http://192.168.1.5:6006/');
    expect(cleanAddress('')).toBe('');
    for (const bad of ['not an address', 'javascript://alert(1)', 'ftp://example.com', 'https://kim:secret@example.com', 'storybook']) expect(() => cleanAddress(bad), bad).toThrow(/isn't a web address/);
  });

  it('is kept next to the journeys, and is no journey itself', () => {
    expect(readOnline(dir)).toBeUndefined();
    expect(writeOnline(dir, 'ui.example.com')).toBe('https://ui.example.com/');
    expect(readOnline(dir)).toBe('https://ui.example.com/');
    expect(listJourneys(dir)).toEqual({ journeys: {}, broken: {} });
    put('.storybook/journeys/settings.json', '{"online":"https://ui.example.com/","later":1}');
    expect(writeOnline(dir, '')).toBeUndefined();
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toBe('{\n  "later": 1\n}\n');
    put('.storybook/journeys/settings.json', 'broken');
    expect(readOnline(dir)).toBeUndefined();
    // It can hold a merge conflict, so it stays as it is until somebody fixes it.
    for (const text of ['', 'ui.example.com']) expect(() => writeOnline(dir, text)).toThrow(/can't be read/);
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toBe('broken');
  });

  it('gives the project one id, and keeps it beside the address', () => {
    expect(readProject(dir)).toBeUndefined();
    const id = ensureProject(dir), saved = () => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    expect(id).toMatch(/^[\w-]{16,40}$/);
    expect(ensureProject(dir)).toBe(id);
    writeOnline(dir, 'ui.example.com');
    expect(saved()).toEqual({ project: id, online: 'https://ui.example.com/' });
    writeOnline(dir, '');
    expect(saved()).toEqual({ project: id });
    put('.storybook/journeys/settings.json', '{"online":"https://ui.example.com/","later":1,"project":"no"}');
    expect(readProject(dir)).toBeUndefined();
    const next = ensureProject(dir);
    expect(next).not.toBe(id);
    expect(saved()).toEqual({ online: 'https://ui.example.com/', later: 1, project: next });
    put('.storybook/journeys/settings.json', '<<<<<<< HEAD');
    expect(readProject(dir)).toBeUndefined();
    expect(() => ensureProject(dir)).toThrow(/can't be read/);
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toBe('<<<<<<< HEAD');
  });

  it('refuses an address that only works here, and one that is too long', () => {
    for (const own of ['localhost:6006', 'http://127.0.0.1:6006/', 'http://[::1]:6006', '0.0.0.0:6006']) expect(() => writeOnline(dir, own)).toThrow(/your own computer/);
    expect(() => writeOnline(dir, `ui.example.com/${'x'.repeat(3000)}`)).toThrow(/too long/);
  });
});
