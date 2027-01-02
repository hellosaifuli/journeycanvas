import { describe, expect, it } from 'vitest';
import { applyPatch, emptyJourney, parseJourney, printJourney } from '../src/journey';
import type { Comment, Journey, Patch } from '../src/journey';
import type { Feedback, Remark } from '../src/share/api';
import { approvedBy, fit, merge, unsent } from '../src/share/clients';
import { start as startServer } from './real.mjs';
import type { Heard, Known } from '../src/share/clients';

const A = 'aaaaaaaaaaaaaaa1', B = 'bbbbbbbbbbbbbbb2', at = (n: number) => new Date(Date.UTC(2027, 0, 1, 10, n)).toISOString();
const remark = (more: Partial<Remark> = {}): Remark => ({ id: A, version: 1, screen: 'cart', x: 0.5, y: 0.25, text: 'Bigger, please', by: 'Ana', team: false, mine: false, at: at(0), replies: [], ...more });
const said = (...comments: Remark[]): Feedback => ({ version: 2, updatedAt: at(0), comments, removed: [], approvals: [] });
const own: Comment = { id: 'own123', screen: 'cart', x: 0, y: 0, text: 'Ours', by: 'Sam', at: at(0) };
const start: Journey = { ...emptyJourney('Order', 'phone'), screens: [{ id: 'cart', x: 0, y: 0, missing: 'Cart' }, { id: 'pay', x: 1, y: 0, missing: 'Pay' }], comments: [own] };
const after = (j: Journey, f: Feedback, heard?: Heard) => applyPatch(j, merge(j, f, heard));
const one = (j: Journey, id = A) => j.comments.find((c) => c.id === id)!;
const change = (j: Journey, more: Partial<Comment>, id = A) => applyPatch(j, { comments: { [id]: { ...one(j, id), ...more } } });

/** The rules of sync_comments in the database. */
const server = (...remarks: Remark[]) => {
  const f = said(...remarks), turned = new Map(remarks.map((r) => [r.id, r.at]));
  return {
    f,
    sync(known: Known[]): Feedback {
      for (const k of known) {
        const r = f.comments.find((c) => c.id === k.id);
        if (!r) continue;
        for (const a of k.replies) if (!r.replies.some((o) => o.by === a.by && o.at === a.at)) r.replies.push({ ...a, team: true, agent: !!a.agent, mine: false });
        r.replies.sort((a, b) => (a.at < b.at ? -1 : 1));
        if (k.done && !r.done && k.done.at > turned.get(r.id)!) { r.done = { ...k.done, agent: !!k.done.agent }; turned.set(r.id, k.done.at); }
      }
      return structuredClone(f);
    },
    open(id: string, when: string) { delete f.comments.find((c) => c.id === id)!.done; turned.set(id, when); return structuredClone(f); },
  };
};
/** The same, against the real server. */
const real = async (call: (comments: Known[]) => Promise<Feedback>, j: Journey) => { const before = await call([]), sent = unsent(j, before), f = await call(sent); return after(j, f, { before, sent }); };
/** One round of the page: look, send what is new, lay the answer over the journey. */
const round = (j: Journey, s: ReturnType<typeof server>, last?: Feedback) => {
  const before = last ?? s.sync([]), sent = unsent(j, before), f = s.sync(sent);
  return { j: after(j, f, { before, sent }), f };
};

describe('what clients said, in the journey', () => {
  it('puts a comment on its screen, with its id and a mark', () => {
    const j = after(start, said(remark({ scroll: 40, replies: [{ text: 'And this', by: 'Ana', team: false, agent: false, mine: false, at: at(1) }] })));
    expect(j.comments[0]).toEqual(own);
    expect(one(j)).toEqual({ id: A, screen: 'cart', x: 0.5, y: 0.25, scroll: 40, text: 'Bigger, please', by: 'Ana', client: true, at: at(0), link: true, replies: [{ text: 'And this', by: 'Ana', client: true, at: at(1) }] });
    expect(parseJourney(printJourney(j))).toEqual(j);
  });
  it('doesn’t mark a teammate as a client, on the link either', () => {
    const c = one(after(start, said(remark({ by: 'Sam', team: true }))));
    expect([c.link, c.client]).toEqual([true, undefined]);
  });
  it('makes no edit when nothing is new', () => {
    const f = said(remark({ text: `${'😀'.repeat(3000)}`, x: 0.123456789, done: { by: 'Sam', at: at(3), agent: false }, replies: [{ text: 'x', by: 'Sam', team: true, agent: true, mine: false, at: at(1) }] }));
    expect(merge(after(start, f), f)).toEqual({});
    expect(merge(start, said())).toEqual({});
  });
  it('skips screens that are gone, and strange ids', () => {
    expect(merge(start, said(remark({ screen: 'old' }), remark({ id: 'own123', text: 'Mine now' }), remark({ id: '__proto__' })))).toEqual({});
    expect(merge(start, { ...said(), removed: ['own123', A] })).toEqual({});
  });
  it('takes away what its writer removed', () => {
    const j = after(start, said(remark()));
    expect(after(j, { ...said(), removed: [A] }).comments).toEqual([own]);
  });
  it('keeps comments of a link that is gone', () => {
    const j = after(start, said(remark()));
    expect(merge(j, said(remark({ id: B, screen: 'pay' }))).comments).toHaveProperty(B);
    expect(one(after(j, said(remark({ id: B }))))).toEqual(one(j));
  });
  it('lets the server win for words, and gives a mark back that an older addon dropped', () => {
    const j = change(after(start, said(remark())), { text: 'Changed by hand', link: undefined, client: undefined });
    expect(one(after(j, said(remark())))).toMatchObject({ text: 'Bigger, please', link: true, client: true });
  });
});

describe('what the team did, on its way back', () => {
  it('sends answers and Resolve once, and nothing of the client’s', () => {
    const s = server(remark({ replies: [{ text: 'Hello?', by: 'Ana', team: false, agent: false, mine: false, at: at(1) }] }));
    let { j, f } = round(start, s);
    expect(unsent(j, f)).toEqual([]);
    j = change(j, { taken: undefined, done: { by: 'Cursor', at: at(6), agent: true }, replies: [...one(j).replies!, { text: 'Made it 48px', by: 'Cursor', agent: true, at: at(6) }] });
    expect(unsent(j, f)).toEqual([{ id: A, replies: [{ text: 'Made it 48px', by: 'Cursor', agent: true, at: at(6) }], done: { by: 'Cursor', at: at(6), agent: true } }]);
    const next = round(j, s, f);
    expect(next.j).toEqual(j);
    expect(unsent(next.j, next.f)).toEqual([]);
    expect(merge(next.j, next.f, { before: next.f })).toEqual({});
  });
  it('knows an answer again when the server tidied its name or its time', () => {
    const r = { text: 'Done', by: '  Sam\tB ', at: '2027-01-01T10:05:00Z' }, j = change(after(start, said(remark())), { replies: [r] });
    const f = said(remark({ replies: [{ text: 'Done', by: 'Sam B', team: true, agent: false, mine: false, at: at(5) }] }));
    expect(unsent(j, f)).toEqual([]);
    expect(one(after(j, f)).replies).toHaveLength(1);
  });
  it('keeps what was done while the answer was on its way', () => {
    const f = said(remark()), j = change(after(start, f), { done: { by: 'Sam', at: at(4) }, replies: [{ text: 'Late', by: 'Sam', at: at(4) }] });
    expect(merge(j, f, { before: f, sent: [] })).toEqual({});
  });
  it('lets an older Resolve go when the server didn’t take it', () => {
    const f = said(remark()), done = { by: 'Sam', at: at(4) }, j = change(after(start, f), { done });
    expect(one(after(j, f, { before: f, sent: [{ id: A, replies: [], done }] })).done).toBeUndefined();
  });
  it('opens a comment again only when a person did that', () => {
    const f = said(remark({ done: { by: 'Sam', at: at(3), agent: false } })), old = after(start, said(remark()));
    expect(one(after(old, f)).done).toEqual({ by: 'Sam', at: at(3) });
    expect(one(after(old, f, { opened: new Set([A]) })).done).toBeUndefined();
  });
  it('keeps an agent’s claim here, until the comment is resolved', () => {
    const taken = { by: 'Cursor', at: at(2) }, f = said(remark({ text: 'New words' })), j = change(after(start, said(remark())), { taken });
    expect(unsent(j, f)).toEqual([]);
    expect(one(after(j, f)).taken).toEqual(taken);
    expect(one(after(j, said(remark({ done: { by: 'Ana', at: at(3), agent: false } })))).taken).toBeUndefined();
  });
});

describe('two sides', () => {
  it('come to the same file from two git branches', () => {
    const s = server(remark());
    let left = round(start, s), right = round(start, s);
    left.j = change(left.j, { replies: [{ text: 'From left', by: 'Sam', at: at(5) }] });
    right.j = change(right.j, { done: { by: 'Kim', at: at(4) }, replies: [{ text: 'From right', by: 'Kim', at: at(4) }] });
    for (let i = 0; i < 2; i++) { left = round(left.j, s, left.f); right = round(right.j, s, right.f); }
    expect(printJourney(left.j)).toBe(printJourney(right.j));
    expect(one(left.j).replies!.map((r) => r.text)).toEqual(['From right', 'From left']);
    expect(one(left.j).done?.by).toBe('Kim');
    expect(merge(left.j, left.f, { before: left.f })).toEqual({});
  });
  it('do so with the real server too', { timeout: 60_000 }, async () => {
    const world = await startServer(), person = world.person('Sam'), sam = await world.addon(person), { team } = await world.ask('GET', '/me', { as: person });
    await world.pay(team.id);
    const { id } = await world.publish(sam, Buffer.from('x'), { password: 'long enough' });
    const see = (path: string, body: object) => world.ask('POST', `/view/${id}${path}`, { body }), { pass } = await see('', { password: 'long enough' }), { guest } = await see('/name', { pass, name: 'Ana' });
    const { comment } = await see('/comment', { pass, guest, version: 1, screen: 'cart', x: 1 / 3, y: 0.25, scroll: 12, text: 'Bigger,\r\nplease ' });
    const call = async (comments: Known[]): Promise<Feedback> => { const r = await world.ask('POST', `/shares/${id}/sync`, { as: sam, body: { comments } }); expect(r.status).toBe(200); return r as any; };
    let left = await real(call, start), right = await real(call, start);
    expect(one(left, comment)).toMatchObject({ text: 'Bigger,\nplease', by: 'Ana', client: true, link: true });
    const now = Date.now(), soon = (n: number) => new Date(now + n).toISOString();
    left = change(left, { replies: [{ text: ' Which one? ', by: 'Sam  the  great', at: soon(20) }] }, comment);
    right = change(right, { done: { by: 'Cursor', at: soon(1000), agent: true }, replies: [{ text: 'Made it 48px', by: 'Cursor', agent: true, at: soon(10) }] }, comment);
    left = await real(call, left); right = await real(call, right); left = await real(call, left);
    expect(printJourney(left)).toBe(printJourney(right));
    expect(one(left, comment)).toMatchObject({ done: { by: 'Cursor', agent: true }, replies: [{ text: 'Made it 48px', agent: true }, { text: 'Which one?', by: 'Sam the great' }] });
    const last = await call([]);
    expect([unsent(left, last), merge(left, last, { before: last })]).toEqual([[], {}]);
    await world.pg.close();
  });
  it('an old branch with an old Resolve doesn’t close what was opened again', () => {
    const s = server(remark()), old = change(round(start, s).j, { done: { by: 'Sam', at: at(4) } });
    round(old, s);
    s.open(A, at(9));
    let now = round(old, s);
    now = round(now.j, s, now.f);
    expect(s.f.comments[0].done).toBeUndefined();
    expect(one(now.j).done).toBeUndefined();
  });
});

describe('writing into a file that an agent changed meanwhile', () => {
  const knew = after(start, said(remark())), patch = (f: Feedback) => { const is = merge(knew, f); return { is, was: { comments: { [A]: one(knew) } } as Patch }; };
  it('keeps its claim, its answer and its Resolve', () => {
    const { is, was } = patch(said(remark({ replies: [{ text: 'Also red', by: 'Ana', team: false, agent: false, mine: false, at: at(7) }] })));
    const taken = { by: 'Cursor', at: at(6) }, reply = { text: 'Which size?', by: 'Cursor', agent: true, at: at(6) };
    expect(one(applyPatch(knew, fit(change(knew, { taken, replies: [reply] }), was, is)))).toMatchObject({ taken, replies: [reply, { text: 'Also red' }] });
    const done = { by: 'Cursor', at: at(8), agent: true as const };
    expect(one(applyPatch(knew, fit(change(knew, { done, replies: [reply] }), was, is)))).toMatchObject({ done, replies: [{ by: 'Cursor' }, { by: 'Ana' }] });
  });
  it('adds a comment once when two windows do it, and doesn’t bring back what is gone', () => {
    const is = merge(start, said(remark())), was = { comments: { [A]: null } };
    expect(applyPatch(knew, fit(knew, was, is))).toEqual(knew);
    expect(fit(start, { comments: { [A]: one(knew) } }, is)).toEqual({ comments: {} });
    expect(fit(knew, { comments: { [A]: one(knew) } }, { comments: { [A]: null } })).toEqual({ comments: { [A]: null } });
  });
});

it('says who approved, and when that was an older version', () => {
  const yes = (name: string, version: number, n: number, team = false) => ({ name, version, team, at: at(n), mine: false });
  expect(approvedBy({ ...said(), approvals: [yes('Ana', 1, 1), yes('Ben', 1, 2), yes('Ana', 2, 3)] })).toEqual([{ name: 'Ana', at: at(3), old: false }, { name: 'Ben', at: at(2), old: true }]);
});
