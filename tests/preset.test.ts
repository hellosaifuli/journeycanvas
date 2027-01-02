import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'tsup';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY, approvalStatus, printJourney } from '../src/journey';
import type { Screen } from '../src/journey';
import { experimental_serverChannel, managerEntries, staticDirs } from '../src/preset';
import { EVENT, STATIC_FILE } from '../src/protocol';
import type { JourneyMessage, Snapshot } from '../src/protocol';
import { createJourney, fingerprint, listJourneys, loadJourney, patchJourney, readServerNote, writeAgentNote } from '../src/store';

const top = realpathSync(mkdtempSync(join(tmpdir(), 'journey-preset-')));
afterAll(() => rmSync(top, { recursive: true, force: true }));
// Every server in this file cleans up when the process ends.
process.setMaxListeners(0);

let project: string, dir: string, count = 0;
let index: Record<string, object> | Error;
const put = (path: string, text: string) => { const file = join(project, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
const story = (id: string, file: string) => ({ type: 'story', id, title: file, name: 'Default', importPath: `./src/${file}.stories.tsx`, tags: [] });
const screen = (id: string, storyId = 'cart--default'): Screen => ({ id, x: 0, y: 0, story: storyId });

beforeEach(() => {
  project = join(top, `p${count++}`);
  dir = join(project, '.storybook', 'journeys');
  put('.storybook/main.ts', '');
  put('src/Cart.stories.tsx', 'import { Cart } from "./parts/Cart";');
  put('src/parts/Cart.tsx', 'export const Cart = 1;');
  put('src/Home.stories.tsx', 'home');
  execFileSync('git', ['init', '-q'], { cwd: project });
  execFileSync('git', ['config', 'user.name', '  Kim Lee '], { cwd: project });
  execFileSync('git', ['config', 'user.email', 'kim@example.com'], { cwd: project });
  index = { 'cart--default': story('cart--default', 'Cart'), 'home--default': story('home--default', 'Home'), 'cart--docs': { ...story('cart--docs', 'Cart'), type: 'docs' } };
  vi.spyOn(process, 'cwd').mockReturnValue(project);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const options = (more: object = {}) => ({
  configDir: join(project, '.storybook'),
  configType: 'DEVELOPMENT',
  localAddress: 'http://127.0.0.1:6111/?path=/onboarding',
  presets: { apply: async (name: string) => (name === 'storyIndexGenerator' ? { getIndex: async () => { if (index instanceof Error) throw index; return { v: 5, entries: index }; } } : undefined) },
  ...more,
});

/** A server with one page that notes everything it is sent. */
async function start(more: object = {}) {
  const channel = new EventEmitter();
  const sent: { event: string; message: any }[] = [];
  for (const event of [EVENT.STATE, EVENT.JOURNEY, EVENT.PRINTS, EVENT.ERROR, EVENT.ONLINE, EVENT.PROJECT, EVENT.POINTERS, EVENT.AGENTS]) channel.on(event, (message) => sent.push({ event, message }));
  expect(await experimental_serverChannel(channel, options(more))).toBe(channel);
  const until = async <T>(find: () => T | undefined, ms = 5000): Promise<T> => {
    for (const end = Date.now() + ms; ; ) {
      const got = find();
      if (got !== undefined) return got;
      if (Date.now() > end) throw new Error(`Nothing came. Sent so far: ${JSON.stringify(sent)}`);
      await sleep(10);
    }
  };
  const next = <T>(event: string, match: (message: any) => boolean = () => true, ms?: number) => until<T>(() => sent.find((s) => s.event === event && match(s.message))?.message, ms);
  let asks = 0;
  return {
    channel, sent, next,
    journeys: () => sent.filter((s) => s.event === EVENT.JOURNEY).map((s) => s.message as JourneyMessage),
    load: () => { sent.length = 0; channel.emit(EVENT.LOAD); return next<Snapshot>(EVENT.STATE); },
    /** Sends a message and waits for its answer, a journey or an error. */
    ask: async (event: string, message: object) => {
      const ask = `ask-${asks++}`;
      channel.emit(event, { ask, ...message });
      return until<JourneyMessage & { message?: string }>(() => sent.find((s) => [EVENT.JOURNEY, EVENT.ERROR, EVENT.ONLINE, EVENT.PROJECT].includes(s.event as any) && s.message.ask === ask)?.message);
    },
  };
}
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Long enough for the watcher and for the check that runs every three seconds. */
const settle = () => sleep(400);

describe('messages', () => {
  it('answers LOAD with everything a page needs', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    put('.storybook/journeys/bad.journey.json', '{');
    const page = await start();
    const state = await page.load();
    expect(state).toEqual({ journeys: { order: loadJourney(dir, 'order') }, broken: { bad: expect.stringMatching(/valid JSON/) }, prints: { 'cart--default': fingerprint(project, './src/Cart.stories.tsx') }, user: 'Kim Lee' });
    expect(JSON.stringify(page.sent)).not.toContain('kim@example.com');
  });
  it('signs as You when git has no name', async () => {
    execFileSync('git', ['config', '--unset', 'user.name'], { cwd: project });
    vi.stubEnv('GIT_CONFIG_GLOBAL', join(project, 'none'));
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
    expect((await (await start()).load()).user).toBe('You');
  });
  it('creates, patches, removes and restores', async () => {
    const page = await start();
    const created = await page.ask(EVENT.CREATE, { name: 'Order a snack', size: 'phone' });
    expect(created).toMatchObject({ slug: 'order-a-snack', journey: { name: 'Order a snack', size: 'phone' } });
    expect((await page.ask(EVENT.CREATE, { name: 'Order a snack', size: 'phone' })).slug).toBe('order-a-snack-2');
    const patched = await page.ask(EVENT.PATCH, { slug: 'order-a-snack', patch: { screens: { a: screen('a') } } });
    expect(patched.journey).toEqual(loadJourney(dir, 'order-a-snack'));
    expect(await page.ask(EVENT.REMOVE, { slug: 'order-a-snack' })).toMatchObject({ slug: 'order-a-snack', journey: null });
    expect(existsSync(join(dir, 'order-a-snack.journey.json'))).toBe(false);
    expect((await page.ask(EVENT.RESTORE, { slug: 'order-a-snack' })).journey).toEqual(patched.journey);
    expect(loadJourney(dir, 'order-a-snack')).toEqual(patched.journey);
    expect((await page.ask(EVENT.RESTORE, { slug: 'order-a-snack' })).message).toMatch(/not removed since Storybook started/);
  });
  it('answers a patch that changes nothing', async () => {
    createJourney(dir, 'Order');
    expect((await (await start()).ask(EVENT.PATCH, { slug: 'order', patch: {} })).journey).toEqual(loadJourney(dir, 'order'));
  });
  it('keeps the time of a comment that Storybook 10 delivers as a Date', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const at = '2026-03-04T05:06:07.089Z';
    const comment = { id: 'c', screen: 'a', x: 0, y: 0, text: 'Hi', by: 'Sam', at: new Date(at), done: { by: 'Sam', at: new Date(at) }, replies: [{ text: 'Yes', by: 'Ana', at: new Date(at) }] };
    await (await start()).ask(EVENT.PATCH, { slug: 'order', patch: { comments: { c: comment } } });
    expect(loadJourney(dir, 'order').comments[0]).toMatchObject({ at, done: { at }, replies: [{ at }] });
  });
  it('saves an edit that is sent twice only once, because a reloaded page sends it again', async () => {
    createJourney(dir, 'Order', 'phone');
    const page = await start(), send = () => page.channel.emit(EVENT.PATCH, { ask: 'one', slug: 'order', patch: { name: 'Mine' } });
    send();
    await page.ask(EVENT.PATCH, { slug: 'order', patch: { name: 'Theirs' } });
    send();
    await sleep(20);
    expect(page.journeys().map((m) => [m.ask, m.journey?.name])).toEqual([['one', 'Mine'], ['ask-0', 'Theirs'], ['one', 'Theirs']]);
  });

  it('explains what went wrong, with the id of the question', async () => {
    put('.storybook/journeys/bad.journey.json', '{');
    const page = await start();
    expect((await page.ask(EVENT.PATCH, { slug: 'gone', patch: {} })).message).toMatch(/no journey "gone"/);
    expect((await page.ask(EVENT.PATCH, { slug: 'bad', patch: { name: 'x' } })).message).toMatch(/"bad.journey.json" can't be opened/);
    expect((await page.ask(EVENT.PATCH, { slug: '../../secret', patch: {} })).message).toMatch(/isn't a journey id/);
    expect((await page.ask(EVENT.PATCH, { slug: 'bad' })).message).toMatch(/nothing was saved/);
    expect(readFileSync(join(dir, 'bad.journey.json'), 'utf8')).toBe('{');
    const loop: { self?: object } = {};
    loop.self = loop;
    for (const event of [EVENT.PATCH, EVENT.CREATE, EVENT.REMOVE, EVENT.RESTORE, EVENT.APPROVE, EVENT.WITHDRAW]) for (const junk of [undefined, null, 'x', 4, [], () => {}, loop]) page.channel.emit(event, junk);
    await settle();
    expect(page.sent.filter((s) => s.event === EVENT.ERROR).length).toBeGreaterThan(20);
  });
  it.runIf(process.platform !== 'win32' && process.getuid?.() !== 0)('says which folder can\'t be written to', async () => {
    createJourney(dir, 'Order');
    const page = await start();
    chmodSync(dir, 0o500);
    try { expect((await page.ask(EVENT.PATCH, { slug: 'order', patch: { name: 'x' } })).message).toMatch(/isn't allowed to change files in "\.storybook.journeys"/); } finally { chmodSync(dir, 0o700); }
  });
});

describe('comments from a client link', () => {
  it('are fitted to the file, so an agent’s work on them stays', async () => {
    const c = { id: 'aaaaaaaaaaaaaaa1', screen: 'a', x: 0, y: 0, text: 'Bigger', by: 'Ana', client: true, at: '2027-01-01T10:00:00.000Z', link: true }, taken = { by: 'Cursor', at: '2027-01-01T10:05:00.000Z' };
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') }, comments: { [c.id]: c } });
    const page = await start(), more = { text: 'And red', by: 'Ana', client: true, at: '2027-01-01T10:06:00.000Z' }, answer = { text: 'Which?', by: 'Cursor', agent: true, at: '2027-01-01T10:05:30.000Z' };
    patchJourney(dir, 'order', { comments: { [c.id]: { ...c, taken, replies: [answer] } } });
    const said = await page.ask(EVENT.PATCH, { slug: 'order', was: { comments: { [c.id]: c } }, patch: { comments: { [c.id]: { ...c, replies: [more] } } } });
    expect(said.journey!.comments).toEqual([{ ...c, taken, replies: [answer, more] }]);
    expect(loadJourney(dir, 'order').comments).toEqual(said.journey!.comments);
  });
});

describe('approving', () => {
  const approve = async (by?: unknown) => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a'), b: screen('b', 'home--default') }, links: { l: { id: 'l', from: 'a', to: 'b' } } });
    const page = await start();
    await page.load();
    return { page, journey: (await page.ask(EVENT.APPROVE, { slug: 'order', by })).journey! };
  };
  it('notes the code behind every screen', async () => {
    const { journey } = await approve('Sam');
    expect(journey.approvals).toMatchObject([{ by: 'Sam', links: ['a>b>'], screens: { a: `cart--default#${fingerprint(project, './src/Cart.stories.tsx')}`, b: `home--default#${fingerprint(project, './src/Home.stories.tsx')}` } }]);
    expect(loadJourney(dir, 'order')).toEqual(journey);
  });
  it('keeps one approval for each person, the newest', async () => {
    const { page } = await approve('Sam');
    await page.ask(EVENT.APPROVE, { slug: 'order', by: 'Ana' });
    await page.ask(EVENT.PATCH, { slug: 'order', patch: { screens: { b: null } } });
    const { journey } = await page.ask(EVENT.APPROVE, { slug: 'order', by: ' Sam\n' });
    expect(journey!.approvals.map((a) => [a.by, Object.keys(a.screens).length])).toEqual([['Ana', 2], ['Sam', 1]]);
    expect((await page.ask(EVENT.WITHDRAW, { slug: 'order', by: 'Sam' })).journey!.approvals.map((a) => a.by)).toEqual(['Ana']);
    expect((await page.ask(EVENT.WITHDRAW, { slug: 'order', by: 'Nobody' })).journey!.approvals).toHaveLength(1);
  });
  it.each([[undefined, 'Kim Lee'], ['   ', 'Kim Lee'], [{ name: 'x' }, 'Kim Lee'], ['x'.repeat(300), 'x'.repeat(120)]])('cleans the name %j', async (by, name) => {
    const { page, journey } = await approve(by);
    expect(journey.approvals.map((a) => a.by)).toEqual([name]);
    expect((await page.ask(EVENT.WITHDRAW, { slug: 'order', by })).journey!.approvals).toEqual([]);
  });
  it('can\'t be done with a patch', async () => {
    const { page, journey } = await approve('Sam');
    const fake = { by: 'Boss', at: '', screens: {}, links: [] };
    const after = await page.ask(EVENT.PATCH, { slug: 'order', patch: { ...journey, version: 1, screens: {}, links: {}, comments: {}, name: 'New', approvals: [fake] } });
    expect(after.journey).toMatchObject({ name: 'New', approvals: journey.approvals });
    expect(loadJourney(dir, 'order').approvals).toEqual(journey.approvals);
  });
  it('sends new prints before the approval that uses them', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const page = await start();
    await page.load();
    put('src/parts/Cart.tsx', 'export const Cart = 2;');
    page.sent.length = 0;
    const { journey } = await page.ask(EVENT.APPROVE, { slug: 'order', by: 'Sam' });
    expect(page.sent.map((s) => s.event)).toEqual([EVENT.PRINTS, EVENT.JOURNEY]);
    expect(approvalStatus(journey!, page.sent[0].message.prints)[0].current).toBe(true);
  });
  it('says so when the stories can\'t be read', async () => {
    const { page } = await approve('Sam');
    const { prints } = await page.load();
    index = new Error('Unexpected token');
    expect((await page.ask(EVENT.APPROVE, { slug: 'order', by: 'Ana' })).message).toMatch(/can't read all of its stories/);
    expect((await page.load()).prints).toEqual(prints);
  });
});

describe('changes on disk', () => {
  const file = (slug: string) => join(dir, `${slug}.journey.json`);
  it('does not send the page\'s own change twice', async () => {
    createJourney(dir, 'Order');
    const page = await start();
    await page.load();
    page.sent.length = 0;
    const { journey } = await page.ask(EVENT.PATCH, { slug: 'order', patch: { name: 'New' } });
    await sleep(3500);
    expect(page.journeys()).toEqual([{ slug: 'order', journey, ask: expect.any(String) }]);
  }, 10_000);
  it('sends what somebody else changed, added, broke, fixed and removed', async () => {
    createJourney(dir, 'Order');
    const page = await start();
    const other = patchJourney(dir, 'order', { name: 'From an agent' });
    expect(await page.next(EVENT.JOURNEY)).toEqual({ slug: 'order', journey: other });
    writeFileSync(file('order'), 'oops');
    expect(await page.next(EVENT.JOURNEY, (m) => m.broken)).toMatchObject({ slug: 'order', journey: null, broken: expect.stringMatching(/valid JSON/) });
    page.sent.length = 0;
    writeFileSync(file('order'), printJourney(other));
    expect(await page.next(EVENT.JOURNEY)).toEqual({ slug: 'order', journey: other });
    const { journey } = createJourney(dir, 'Second');
    expect(await page.next(EVENT.JOURNEY, (m) => m.slug === 'second')).toEqual({ slug: 'second', journey });
    rmSync(file('second'));
    expect(await page.next(EVENT.JOURNEY, (m) => m.slug === 'second' && !m.journey)).toEqual({ slug: 'second', journey: null });
    await settle();
    expect(page.sent.filter((s) => s.event === EVENT.JOURNEY)).toHaveLength(3);
  });
  it('keeps quiet when only the layout of the file changed', async () => {
    const { journey } = createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const page = await start();
    writeFileSync(file('order'), JSON.stringify(journey, null, 2));
    await settle();
    expect(page.journeys()).toEqual([]);
  });
  it('sees a folder that appears later, goes away, and and comes back', async () => {
    const page = await start();
    // Where watching is known to be exact, the check every three seconds may not be what finds it.
    const soon = (event: string, match: (m: any) => boolean) => page.next(event, match, process.platform === 'linux' ? 1500 : 5000);
    await sleep(100);
    createJourney(dir, 'Order');
    await soon(EVENT.JOURNEY, (m) => m.journey);
    // A checkout to a branch without journeys and back, first slowly and then at once.
    for (const wait of [300, 0]) {
      page.sent.length = 0;
      renameSync(dir, `${dir}-away`);
      if (wait) { await soon(EVENT.JOURNEY, (m) => m.slug === 'order' && !m.journey); await sleep(wait); }
      rmSync(`${dir}-away`, { recursive: true });
      const { slug } = createJourney(dir, wait ? 'Slow' : 'Fast');
      await soon(EVENT.JOURNEY, (m) => m.slug === slug && m.journey);
      await sleep(150);
      patchJourney(dir, slug, { name: 'Again' });
      await soon(EVENT.JOURNEY, (m) => m.journey?.name === 'Again');
      createJourney(dir, 'Order');
      await soon(EVENT.JOURNEY, (m) => m.slug === 'order' && m.journey);
    }
  }, 20_000);
  it('sends prints when code behind a used story changes, and only then', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const page = await start();
    const { prints } = await page.load();
    put('src/Home.stories.tsx', 'not on a canvas');
    await sleep(600);
    expect(page.sent.map((s) => s.event)).toEqual([EVENT.STATE]);
    put('src/parts/Cart.tsx', 'export const Cart = 22;');
    const changed = await page.next<{ prints: object }>(EVENT.PRINTS);
    expect(changed.prints).toEqual({ 'cart--default': fingerprint(project, './src/Cart.stories.tsx') });
    expect(changed.prints).not.toEqual(prints);
    // A branch without this folder, and back.
    page.sent.length = 0;
    rmSync(join(project, 'src/parts'), { recursive: true });
    await page.next(EVENT.PRINTS);
    await sleep(300);
    page.sent.length = 0;
    put('src/parts/Cart.tsx', 'export const Cart = 22;');
    expect(await page.next(EVENT.PRINTS)).toEqual(changed);
  });
  it('sends a print for the styles of all screens', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    put('.storybook/preview.tsx', 'import "../src/theme/colours";');
    put('src/theme/colours.ts', 'red');
    const page = await start(), { prints } = await page.load();
    expect(Object.keys(prints).sort()).toEqual([EVERY, 'cart--default']);
    const { journey } = await page.ask(EVENT.APPROVE, { slug: 'order', by: 'Kim' });
    expect(journey!.approvals).toMatchObject([{ size: 'phone', styles: prints[EVERY] }]);
    put('src/theme/colours.ts', 'green');
    const now = (await page.next<{ prints: Record<string, string> }>(EVENT.PRINTS)).prints;
    expect(now).toEqual({ ...prints, [EVERY]: expect.not.stringMatching(prints[EVERY]) });
    expect(approvalStatus(journey!, now)).toMatchObject([{ current: false, stylesChanged: true, changed: [] }]);
  });
  it('keeps following the code while a story file has a mistake in it', async () => {
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const page = await start(), { prints } = await page.load();
    index = new Error('Unable to index ./src/Home.stories.tsx');
    expect((await page.load()).prints).toEqual(prints);
    put('src/parts/Cart.tsx', 'export const Cart = 22;');
    expect((await page.next<{ prints: object }>(EVENT.PRINTS)).prints).toEqual({ 'cart--default': fingerprint(project, './src/Cart.stories.tsx') });
  });
  it('sends prints for a story that joins a journey', async () => {
    createJourney(dir, 'Order');
    const page = await start();
    expect((await page.load()).prints).toEqual({});
    await page.ask(EVENT.PATCH, { slug: 'order', patch: { screens: { b: screen('b', 'home--default') } } });
    expect((await page.next<{ prints: object }>(EVENT.PRINTS)).prints).toEqual({ 'home--default': fingerprint(project, './src/Home.stories.tsx') });
  });
});

it('answers a message that makes no sense, and keeps running', async () => {
  const page = await start();
  for (const nonsense of [Infinity, new Date(Number.NaN), 'text', 7, []]) page.channel.emit(EVENT.PATCH, nonsense);
  await settle();
  expect(page.sent.filter((s) => s.event === EVENT.ERROR)).toHaveLength(5);
  expect((await page.load()).journeys).toEqual({});
});

describe('working together', () => {
  it('passes a pointer on to the other pages, and nothing else that comes with it', async () => {
    const page = await start();
    page.channel.emit(EVENT.POINTER, { id: 'w1', name: ' Kim ', slug: 'a', at: { x: 10, y: Number.NaN, z: 1 }, secret: 'no' });
    expect(await page.next(EVENT.POINTERS)).toEqual({ id: 'w1', name: 'Kim', slug: 'a', at: { x: 10, y: 0 }, hello: false, gone: false });
    page.channel.emit(EVENT.POINTER);
    page.channel.emit(EVENT.POINTER, { id: 7 });
    expect(page.sent.filter((s) => s.event === EVENT.POINTERS)).toHaveLength(1);
    page.channel.emit(EVENT.POINTER, { id: 'w2', slug: 'x'.repeat(5000) });
    expect((await page.next<{ slug?: string }>(EVENT.POINTERS, (m) => m.id === 'w2')).slug).toBeUndefined();
  });

  it('says what an agent works on, and tells a page that opens later', async () => {
    const page = await start();
    writeAgentNote(project, { name: 'Codex', slug: 'a', screen: 's1' });
    const { agents } = await page.next<{ agents: object[] }>(EVENT.AGENTS, (m) => m.agents.length);
    expect(agents).toMatchObject([{ name: 'Codex', slug: 'a', screen: 's1' }]);
    await page.load();
    expect((await page.next<{ agents: object[] }>(EVENT.AGENTS)).agents).toHaveLength(1);
  });

  it('gives the project an id only when a page asks, and sees a teammate\'s id arrive', async () => {
    const page = await start(), file = join(dir, 'settings.json');
    expect((await page.load()).project).toBeUndefined();
    expect(existsSync(file)).toBe(false);
    const { project: id } = await page.ask(EVENT.NEED_PROJECT, {}) as unknown as { project: string };
    expect(id).toMatch(/^[\w-]{16,40}$/);
    expect(await page.ask(EVENT.NEED_PROJECT, {})).toMatchObject({ project: id });
    expect((await page.load()).project).toBe(id);
    put('.storybook/journeys/settings.json', '{"project":"0123456789abcdef-theirs"}');
    expect(await page.next(EVENT.PROJECT, (m) => /theirs/.test(m.project))).toEqual({ ask: undefined, project: '0123456789abcdef-theirs' });
  });

  it('keeps where the Storybook is online, and sees it change on disk', async () => {
    const page = await start();
    expect(await page.ask(EVENT.SET_ONLINE, { online: 'ui.example.com/?path=/x' })).toMatchObject({ online: 'https://ui.example.com/' });
    expect((await page.load()).online).toBe('https://ui.example.com/');
    expect((await page.ask(EVENT.SET_ONLINE, { online: 'nope' })).message).toMatch(/isn't a web address/);
    put('.storybook/journeys/settings.json', '{"online":"https://new.example.com"}');
    expect(await page.next(EVENT.ONLINE, (m) => /new/.test(m.online))).toEqual({ ask: undefined, online: 'https://new.example.com/' });
  });
});

describe('starting up', () => {
  it('keeps journeys in another folder when asked', async () => {
    const page = await start({ dir: 'design/flows' });
    await page.ask(EVENT.CREATE, { name: 'Order' });
    expect(Object.keys(listJourneys(join(project, 'design/flows')).journeys)).toEqual(['order']);
    expect(existsSync(dir)).toBe(false);
    expect(readServerNote(project)?.dir).toBe('design/flows');
  });
  it('answers once when it is registered twice', async () => {
    const page = await start();
    await experimental_serverChannel(page.channel, options());
    await page.ask(EVENT.CREATE, { name: 'Order' });
    expect(page.journeys()).toHaveLength(1);
    expect(Object.keys(listJourneys(dir).journeys)).toEqual(['order']);
  });
  it('notes its address, and again when the note is gone', async () => {
    const page = await start();
    const note = { url: 'http://127.0.0.1:6111', pid: process.pid, dir: '.storybook/journeys' };
    expect(readServerNote(project)).toEqual(note);
    rmSync(join(project, 'node_modules'), { recursive: true });
    await page.load();
    expect(readServerNote(project)).toEqual(note);
  });
  it('notes the address that the server listens on', async () => {
    const networkAddress = 'http://192.168.1.5:6111/?path=/onboarding';
    await start({ networkAddress, host: '192.168.1.5' });
    expect(readServerNote(project)?.url).toBe('http://192.168.1.5:6111');
    await start({ networkAddress, host: '0.0.0.0' });
    expect(readServerNote(project)?.url).toBe('http://127.0.0.1:6111');
    await start({ networkAddress });
    expect(readServerNote(project)?.url).toBe('http://127.0.0.1:6111');
  });
  it('starts and says why when the folder can\'t be used', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    put('.storybook/journeys', 'a file, not a folder');
    put('node_modules', 'a file too');
    const page = await start();
    expect(log.mock.calls.join('\n')).toMatch(/journeys folder can't be read/);
    expect((await page.ask(EVENT.CREATE, { name: 'Order' })).message).toMatch(/Nothing was saved/);
    expect(await experimental_serverChannel(null as never, options() as never)).toBe(null);
  });
});

describe('a static build', () => {
  const read = (dirs: unknown[]) => {
    const { from, to } = dirs.at(-1) as { from: string; to: string };
    return JSON.parse(readFileSync(join(from, STATIC_FILE.slice(to.length)), 'utf8')) as Snapshot;
  };
  const mine = ['../public', { from: '../a', to: '/b' }];
  it('adds a file with the journeys next to the folders that are there', async () => {
    const { journey } = createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    const dirs = await staticDirs(mine, options({ configType: 'PRODUCTION' }));
    expect(dirs.slice(0, -1)).toEqual(mine);
    expect(dirs.at(-1)).toEqual({ from: expect.stringContaining(join(project, 'node_modules')), to: '/journey-canvas' });
    expect(read(dirs)).toEqual({ journeys: { order: journey }, broken: {}, prints: { 'cart--default': fingerprint(project, './src/Cart.stories.tsx') }, user: '' });
  });
  it('does nothing in development', async () => expect(await staticDirs(mine, options())).toBe(mine));
  it('goes on with a broken journey, without stories, and without any journeys', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(read(await staticDirs(undefined, options({ configType: 'PRODUCTION' })))).toMatchObject({ journeys: {}, broken: {} });
    put('.storybook/journeys/bad.journey.json', '{');
    createJourney(dir, 'Order', 'phone', { screens: { a: screen('a') } });
    index = new Error('Duplicate stories');
    expect(read(await staticDirs(mine, options({ configType: 'PRODUCTION' })))).toMatchObject({ journeys: { order: {} }, broken: { bad: expect.stringMatching(/valid JSON/) }, prints: {} });
    expect(log.mock.calls.join('\n')).toMatch(/"bad" is left out[\s\S]*Duplicate stories/);
    rmSync(dir, { recursive: true });
    put('.storybook/journeys', 'a file, not a folder');
    expect(await staticDirs(mine, options({ configType: 'PRODUCTION' }))).toBe(mine);
  });
  it('uses the temp folder when the project is read-only', async () => {
    put('node_modules', 'not a folder');
    const [{ from }] = (await staticDirs([], options({ configType: 'PRODUCTION' }))) as { from: string }[];
    expect(realpathSync(from).startsWith(realpathSync(tmpdir()) + sep)).toBe(true);
    rmSync(from, { recursive: true });
  });
});

describe('the page', () => {
  it('leaves the entries alone while the page is not built', () => expect(managerEntries(['a'])).toEqual(['a']));
  it('is added once, also when Storybook adds it by itself', async () => {
    vi.restoreAllMocks();
    const dist = join(top, 'dist');
    await build({ entry: ['src/preset.ts'], outDir: dist, format: 'esm', target: 'node20', config: false, silent: true, clean: false, outExtension: () => ({ js: '.mjs' }) });
    const page = join(dist, 'manager.js');
    writeFileSync(page, '');
    const built: typeof import('../src/preset') = await import(pathToFileURL(join(dist, 'preset.mjs')).href);
    expect(built.managerEntries(['a'], options() as never)).toEqual(['a', page]);
    expect(built.managerEntries(undefined)).toEqual([page]);
    expect(built.managerEntries(['a', page])).toEqual(['a', page]);
    // What Storybook makes of the plain addon name: its own entry follows after the hook.
    expect(built.managerEntries(['a'], options({ presetsList: [{ preset: built }, { preset: { managerEntries: [page] } }] }) as never)).toEqual(['a']);
    if (process.platform !== 'win32') {
      symlinkSync(dist, join(top, 'linked'));
      expect(built.managerEntries([join(top, 'linked', 'manager.js')])).toHaveLength(1);
    }
    expect(readFileSync(join(dist, 'preset.mjs'), 'utf8')).not.toMatch(/from ['"]storybook/);
  }, 30_000);
});

