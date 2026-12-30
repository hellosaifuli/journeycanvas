import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPatch, stepOf } from '../src/journey';
import type { Journey, Patch } from '../src/journey';
import { EVENT } from '../src/protocol';

let channel: EventEmitter, store: Map<string, string>, full: boolean, leaving: Set<unknown>;
vi.mock('storybook/manager-api', () => ({ addons: { getChannel: () => channel } }));

const journey = (): Journey => ({ version: 1, name: 'Order', size: 'phone', links: [], comments: [], approvals: [], screens: [{ id: 'cart', x: 0, y: 0, story: 'cart--default' }, { id: 'pay', x: 350, y: 0, missing: 'Payment' }] });
const KEY = 'journey-canvas/unsaved/order';

/** The page after a reload: the module starts again, the tab's storage stays. */
async function page() {
  vi.resetModules();
  channel = new EventEmitter();
  const sent: { ask: string; slug: string; patch: Patch }[] = [], said: string[] = [];
  channel.on(EVENT.PATCH, (m) => sent.push(m));
  const unsaved = await import('../src/page/unsaved');
  unsaved.watch(() => {}, (m) => said.push(m));
  const now = { order: journey() };
  return {
    ...unsaved, sent, said,
    edit: (patch: Patch) => { const all = unsaved.overlay(now, unsaved.unsaved()); unsaved.save('order', stepOf(all.order, patch), patch); },
    stop: () => channel.emit('channelWSDisconnect', { code: 1006 }),
    seen: (journeys: Record<string, Journey> = now) => unsaved.overlay(journeys, unsaved.unsaved()).order,
  };
}
const move = (x: number): Patch => ({ screens: { cart: { ...journey().screens[0], x } } });

beforeEach(() => {
  store = new Map(); full = false; leaving = new Set();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); store.set(k, v); }, removeItem: (k: string) => store.delete(k) };
  vi.stubGlobal('sessionStorage', new Proxy(storage, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  vi.stubGlobal('location', { href: 'http://localhost:6106/' });
  vi.stubGlobal('fetch', async () => { throw new Error('stopped'); });
  vi.stubGlobal('addEventListener', (_: string, f: unknown) => leaving.add(f));
  vi.stubGlobal('removeEventListener', (_: string, f: unknown) => leaving.delete(f));
});

describe('edits that aren\'t saved yet', () => {
  it('stay until the server confirms them', async () => {
    const p = await page();
    p.edit(move(10));
    expect(p.sent).toHaveLength(1);
    expect(p.seen().screens[0].x).toBe(10);
    expect(store.has(KEY)).toBe(true);
    expect(leaving.size).toBe(1);
    channel.emit(EVENT.JOURNEY, { slug: 'order', journey: journey(), ask: 'another window' });
    expect(p.unsaved().edits).toHaveLength(1);
    channel.emit(EVENT.JOURNEY, { slug: 'order', journey: journey(), ask: p.sent[0].ask });
    expect(p.unsaved().edits).toHaveLength(0);
    expect(store.size).toBe(0);
    expect(leaving.size).toBe(0);
  });

  it('are dropped when the server refuses them, with its reason', async () => {
    const p = await page();
    p.edit(move(10));
    channel.emit(EVENT.ERROR, { ask: p.sent[0].ask, message: 'The disk is full.' });
    expect([p.unsaved().edits.length, p.said]).toEqual([0, ['The disk is full.']]);
  });

  it('wait while Storybook is stopped, and are sent once after the reload', async () => {
    const before = await page();
    before.edit(move(10));
    before.stop();
    before.edit({ screens: { pay: { ...journey().screens[1], note: 'Card or cash' } } });
    expect(before.sent).toHaveLength(1);
    expect(before.unsaved()).toMatchObject({ open: false, back: false });
    expect(before.sendAgain({ order: journey() }, {})).toBe(0);
    expect(before.sent).toHaveLength(1);

    const p = await page();
    expect(p.seen().screens).toMatchObject([{ x: 10 }, { note: 'Card or cash' }]);
    expect(p.sent).toHaveLength(0);
    expect(p.sendAgain({ order: journey() }, {})).toBe(0);
    expect(p.sent.map((m) => m.patch.screens)).toMatchObject([{ cart: { x: 10 } }, { pay: { note: 'Card or cash' } }]);
    expect(p.sent[0].ask).toBe(before.sent[0].ask);
    p.sendAgain({ order: journey() }, {});
    expect(p.sent).toHaveLength(2);
  });

  it('are fitted to what changed meanwhile', async () => {
    const before = await page();
    before.stop();
    before.edit(move(10));
    before.edit({ screens: { pay: { ...journey().screens[1], note: 'Card or cash' } } });
    before.edit({ name: 'Order a snack' });
    const p = await page(), theirs = { ...journey(), screens: [{ ...journey().screens[0], y: 90, note: 'Theirs' }] };
    expect(p.sendAgain({ order: theirs }, {})).toBe(1);
    expect(p.sent.map((m) => m.patch)).toEqual([{ screens: { cart: { ...theirs.screens[0], x: 10 } } }, { name: 'Order a snack' }]);
    expect(p.unsaved().edits).toHaveLength(2);
  });

  it('that are in the file already are forgotten', async () => {
    const before = await page();
    before.edit(move(10));
    before.stop();
    const p = await page();
    expect(p.sendAgain({ order: applyPatch(journey(), move(10)) }, {})).toBe(0);
    expect([p.sent.length, p.unsaved().edits.length]).toEqual([0, 0]);
  });

  it('wait for a journey file that can\'t be read, and go when their journey is gone', async () => {
    const before = await page();
    before.stop();
    before.edit(move(10));
    const p = await page();
    expect(p.sendAgain({}, { order: 'It has a mistake in it.' })).toBe(0);
    expect(p.unsaved().edits).toHaveLength(1);
    expect(p.sendAgain({ other: journey() }, {}, 'other')).toBe(0);
    expect(p.sendAgain({}, {})).toBe(1);
    expect([p.sent.length, p.unsaved().edits.length]).toEqual([0, 0]);
  });

  it('survive a full or broken storage', async () => {
    full = true;
    const p = await page();
    p.edit(move(10));
    expect(p.seen().screens[0].x).toBe(10);
    full = false;
    store.set(KEY, '{"half');
    store.set('journey-canvas/unsaved/other', JSON.stringify([{ ask: 'a' }, { ask: 'b', slug: 'other', step: { was: {}, is: { name: 'B' } } }]));
    expect((await page()).unsaved().edits.map((e) => e.ask)).toEqual(['b']);
  });

  it('ask before the tab closes, but not before a reload that keeps them', async () => {
    const p = await page(), ask = () => { const e = { preventDefault: vi.fn(), returnValue: undefined }; for (const f of leaving) (f as (e: unknown) => void)(e); return e.preventDefault.mock.calls.length > 0; };
    p.edit(move(10));
    expect(ask()).toBe(true);
    vi.stubGlobal('fetch', async () => ({ ok: true }));
    p.stop();
    await vi.waitFor(() => expect(p.unsaved().back).toBe(true));
    expect(ask()).toBe(false);
    full = true;
    p.edit(move(20));
    expect(ask()).toBe(true);
  });
});
