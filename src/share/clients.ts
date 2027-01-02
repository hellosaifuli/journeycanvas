/**
 * Lays what was said on a link over the journey it came from. Everything here is a pure function: the same two sides always give the same result,
 * so two windows, or two teammates on different git branches, end up with the same file.
 * The server decides what a remark from a link says. Answers and Resolve go both ways. `taken` is only about the agents on this computer, so it stays here.
 */
import { readComment, same } from '../journey';
import type { Comment, Journey, Patch, Reply } from '../journey';
import type { Feedback, Remark } from './api';

/** What the server makes of its ids. Comments made here have shorter ones, so a server can't touch those. */
const ID = /^[0-9a-z]{16}$/;
/** As the server keeps a name, or an answer would look new for ever. */
const nameOf = (by: string) => Array.from(by.slice(0, 1000).replace(/[\p{Cc}\p{Cs}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 120).join('').trim();
/** The server tells answers apart by who and when, to the millisecond. */
const keyOf = (r: Pick<Reply, 'by' | 'at'>) => `${Date.parse(r.at)} ${nameOf(r.by)}`;
const has = (list: Pick<Reply, 'by' | 'at'>[] | undefined, r: Reply) => !!list?.some((o) => keyOf(o) === keyOf(r));
/** One order for everybody, whoever's answers came first. */
const inTime = (list: Reply[]) => [...list].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.by < b.by ? -1 : a.by > b.by ? 1 : 0));

export interface Known { id: string; replies: Pick<Reply, 'text' | 'by' | 'at' | 'agent'>[]; done?: Comment['done'] }

/** What happened here that the server hasn't heard yet. */
export function unsent(j: Journey, f: Feedback): Known[] {
  const there = new Map(f.comments.map((r) => [r.id, r]));
  return j.comments.flatMap((c) => {
    const r = there.get(c.id);
    if (!r) return [];
    const replies = (c.replies ?? []).filter((a) => !a.client && !has(r.replies, a)).map(({ text, by, at, agent }) => ({ text, by, at, ...(agent && { agent }) })), done = r.done ? undefined : c.done;
    return replies.length || done ? [{ id: c.id, replies, ...(done && { done }) }] : [];
  });
}

const doneOf = (r?: Remark): Comment['done'] => r?.done && { by: r.done.by, at: r.done.at, ...(r.done.agent && { agent: true }) };

/** What the server must have seen to say anything about it: its last answer, and what was sent for this one. */
export interface Heard { before?: Feedback; sent?: Known[]; /** Opened again here, which the server doesn't know yet. */ opened?: ReadonlySet<string> }

/** What has to change in the journey, or an empty patch when it says the same already. */
export function merge(j: Journey, f: Feedback, { before, sent = [], opened }: Heard = {}): Patch {
  const here = new Map(j.comments.map((c) => [c.id, c])), screens = new Set(j.screens.map((s) => s.id)), comments: Record<string, Comment | null> = {};
  for (const id of f.removed) if (ID.test(id) && here.has(id)) comments[id] = null;
  for (const r of f.comments) {
    if (!ID.test(r.id) || !screens.has(r.screen)) continue;
    const c = here.get(r.id), known = [doneOf(before?.comments.find((o) => o.id === r.id)), sent.find((o) => o.id === r.id)?.done];
    // Resolved here while the answer was on its way: that goes out with the next one.
    const done = opened?.has(r.id) ? c?.done : doneOf(r) ?? (c?.done && !known.some((d) => same(d, c.done)) ? c.done : undefined);
    const replies = inTime([
      ...r.replies.map(({ text, by, at, team, agent }) => ({ text, by, at, ...(agent && { agent }), ...(!team && { client: true }) }) as Reply),
      ...(c?.replies ?? []).filter((a) => !a.client && !has(r.replies, a)),
    ]);
    const next = readComment({ id: r.id, screen: r.screen, x: r.x, y: r.y, scroll: r.scroll, text: r.text, by: r.by, at: r.at, link: true, client: !r.team, done, taken: done ? undefined : c?.taken, replies });
    if (!same(next, c)) comments[r.id] = next;
  }
  return Object.keys(comments).length ? { comments } : {};
}

/**
 * The same change for the file as it is by now. An agent may have answered, taken or resolved a comment since the page last heard from the file.
 * `was` is what the page knew, with null for what wasn't there.
 */
export function fit(j: Journey, was: Patch, is: Patch): Patch {
  const here = new Map(j.comments.map((c) => [c.id, c])), comments: Record<string, Comment | null> = {};
  for (const [id, next] of Object.entries(is.comments ?? {})) {
    const now = here.get(id), old = was.comments?.[id] ?? undefined;
    if (!next || !now) { if (now || !old) comments[id] = next; continue; }
    const done = same(now.done, old?.done) ? next.done : now.done;
    comments[id] = { ...next, done, taken: done ? undefined : now.taken, replies: inTime([...(next.replies ?? []), ...(now.replies ?? []).filter((a) => !has(next.replies, a) && !has(old?.replies, a))]) };
  }
  return { comments };
}

/** Who approved on the link. Somebody's older approvals are left out once they approved the version that is online. */
export interface Approved { name: string; at: string; old: boolean }
export function approvedBy(f: Feedback): Approved[] {
  const all = [...f.approvals].sort((a, b) => b.version - a.version || Date.parse(b.at) - Date.parse(a.at)), seen = new Set<string>();
  return all.flatMap(({ name, team, version, at }) => {
    const old = version !== f.version, who = `${team} ${name}`;
    if (old && seen.has(who)) return [];
    seen.add(who);
    return [{ name, at, old }];
  });
}
