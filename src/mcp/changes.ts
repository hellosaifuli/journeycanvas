/** Turns what an agent asked for into the smallest patch, or into an error that lists everything to fix. */
import { applyPatch, arrange, emptyJourney, freeSpot, newId, screenName } from '../journey';
import type { Comment, Journey, Link, Patch, Reply, Screen, Size, State, Stories } from '../journey';

export interface NewScreen { key: string; story?: string; missing?: string; note?: string; size?: Size }
export interface NewLink { from: string; to: string; label?: string }
export interface Draft { name: string; size?: Size; screens: NewScreen[]; connections?: NewLink[] }
export interface Edit {
  rename?: string;
  size?: Size;
  add_screens?: NewScreen[];
  connect?: NewLink[];
  relabel?: { connection: string; label: string }[];
  disconnect?: string[];
  remove_screens?: string[];
  use_story?: { screen: string; story: string }[];
  not_needed?: { screen: string; states: State[] }[];
}

const fail = (problems: string[]) => {
  if (problems.length) throw new Error(`Nothing was changed. Fix ${problems.length > 1 ? 'these' : 'this'} and try again:\n${[...new Set(problems)].map((p) => `- ${p}`).join('\n')}`);
};

const freshId = (used: Iterable<string>) => {
  const taken = new Set(used);
  let id = newId();
  while (taken.has(id)) id = newId();
  return id;
};

/* ---------- Checking story ids ---------- */

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export function closest(id: string, stories: Stories): string[] {
  const want = id.toLowerCase();
  return Object.keys(stories)
    .map((s) => ({ s, far: s.includes(want) ? 0 : distance(want, s) }))
    .filter(({ s, far }) => far <= Math.max(want.length, s.length) / 2)
    .sort((a, b) => a.far - b.far)
    .filter(({ far }, _, [best]) => far <= best.far + 2)
    .slice(0, 3)
    .map(({ s }) => s);
}

function checkStory(id: string, stories: Stories): string[] {
  if (Object.hasOwn(stories, id)) return [];
  const near = closest(id, stories);
  return [`There is no story "${id}". ${near.length ? `Did you mean ${near.map((n) => `"${n}"`).join(' or ')}?` : 'Call list_screens to see the ids you can use.'}`];
}

function checkScreen(s: NewScreen, stories: Stories): string[] {
  if (!s.story === !s.missing?.trim()) return [`Screen "${s.key}" needs either a "story" id or a "missing" name, not ${s.story ? 'both' : 'neither'}.`];
  return s.story ? checkStory(s.story, stories) : [];
}

const newCard = (id: string, s: NewScreen, spot: { x: number; y: number }): Screen =>
  ({ id, ...spot, story: s.story, missing: s.missing?.trim(), note: s.note, size: s.size });

/* ---------- Drafting ---------- */

export function draftPatch(input: Draft, stories: Stories): { size: Size; patch: Patch; ids: Record<string, string> } {
  const problems = input.screens.flatMap((s) => checkScreen(s, stories));
  const ids: Record<string, string> = Object.create(null);
  for (const { key } of input.screens) {
    if (ids[key]) problems.push(`Two screens use the key "${key}". Give each its own.`);
    ids[key] = freshId(Object.values(ids));
  }
  const links: Record<string, Link> = {};
  const seen = new Set<string>();
  for (const { from, to, label } of input.connections ?? []) {
    for (const key of [from, to]) if (!ids[key]) problems.push(`A connection uses the key "${key}", but no screen has it.`);
    if (from === to) problems.push(`"${from}" is connected to itself.`);
    const same = JSON.stringify([from, to, label]);
    if (seen.has(same)) continue;
    seen.add(same);
    const id = freshId(Object.keys(links));
    links[id] = { id, from: ids[from], to: ids[to], label };
  }
  fail(problems);

  const size = input.size ?? 'desktop';
  const screens = Object.fromEntries(input.screens.map((s) => [ids[s.key], newCard(ids[s.key], s, { x: 0, y: 0 })]));
  const draft = applyPatch(emptyJourney(input.name, size), { screens, links });
  return { size, ids: { ...ids }, patch: { screens: arrange(draft).screens, links } };
}

/* ---------- Editing ---------- */

/** Runs on the newest version of the journey, and touches only the things that were asked for. */
export function editPatch(before: Journey, input: Edit, stories: Stories): { patch: Patch; ids: Record<string, string> } {
  const problems: string[] = [];
  const screens: Record<string, Screen | null> = {}, links: Record<string, Link | null> = {};
  const patch: Patch = { name: input.rename, size: input.size, screens, links };
  const ids: Record<string, string> = Object.create(null);
  const now = () => applyPatch(before, patch);

  const screenAt = (ref: string) => {
    const s = now().screens.find((o) => o.id === (ids[ref] ?? ref));
    if (!s) problems.push(`There is no screen "${ref}" in this journey. Its screens are ${before.screens.map((o) => `"${o.id}" (${screenName(o, stories)})`).join(', ') || 'none yet'}.`);
    return s;
  };
  const linkAt = (id: string) => {
    const l = now().links.find((o) => o.id === id);
    if (!l) problems.push(`There is no connection "${id}" in this journey. Call get_journey for the connection ids.`);
    return l;
  };

  for (const { screen, story } of input.use_story ?? []) {
    const wrong = checkStory(story, stories);
    problems.push(...wrong);
    const s = screenAt(screen);
    if (s && !wrong.length) screens[s.id] = { ...s, story, missing: undefined };
  }
  for (const { screen, states } of input.not_needed ?? []) {
    const s = screenAt(screen);
    if (s) screens[s.id] = { ...s, skip: [...new Set([...(s.skip ?? []), ...states])] };
  }
  for (const s of input.add_screens ?? []) {
    const wrong = checkScreen(s, stories);
    if (ids[s.key] || before.screens.some((o) => o.id === s.key)) wrong.push(`The key "${s.key}" is already used. Pick another one.`);
    problems.push(...wrong);
    if (wrong.length) continue;
    const j = now();
    const id = freshId(j.screens.map((o) => o.id));
    ids[s.key] = id;
    // Put it next to the screen that leads to it, when that one is already there.
    const from = input.connect?.find((l) => l.to === s.key)?.from;
    const after = from === undefined ? undefined : j.screens.find((o) => o.id === (ids[from] ?? from));
    screens[id] = newCard(id, s, freeSpot(j, s.size, after));
  }
  for (const { from, to, label } of input.connect ?? []) {
    const a = screenAt(from), b = screenAt(to);
    if (!a || !b) continue;
    if (a.id === b.id) { problems.push(`"${from}" can't be connected to itself.`); continue; }
    const all = now().links;
    if (all.some((l) => l.from === a.id && l.to === b.id && (l.label ?? '') === (label ?? ''))) continue;
    const id = freshId(all.map((l) => l.id));
    links[id] = { id, from: a.id, to: b.id, label };
  }
  for (const { connection, label } of input.relabel ?? []) {
    const l = linkAt(connection);
    if (l) links[l.id] = { ...l, label: label.trim() || undefined };
  }
  for (const id of input.disconnect ?? []) if (linkAt(id)) links[id] = null;
  for (const ref of input.remove_screens ?? []) {
    const s = screenAt(ref);
    if (!s) continue;
    // Removing a card deletes its comments, and an agent shouldn't make a person's open question vanish.
    const open = before.comments.filter((c) => c.screen === s.id && !c.done).length;
    if (open) problems.push(`"${screenName(s, stories)}" has ${open} open ${open > 1 ? 'comments' : 'comment'}, which would be deleted with it. Resolve ${open > 1 ? 'them' : 'it'} first, or ask a person to remove the screen on the canvas.`);
    else screens[s.id] = null;
  }
  fail(problems);
  return { patch, ids: { ...ids } };
}

/* ---------- Comments ---------- */

/** After this long a comment is free again, in case the agent that took it was closed. */
export const TAKEN_FOR = 30 * 60_000;

/** Who is working on the comment right now, if anyone. */
export const holderOf = ({ taken }: Comment) => {
  const age = Date.now() - Date.parse(taken?.at ?? '');
  // A little below zero allows for a clock that runs ahead. Far below means a wrong clock, not a claim.
  return age > -60_000 && age < TAKEN_FOR ? taken : undefined;
};

export const withReply = (c: Comment, reply: Reply): Comment => ({ ...c, replies: [...(c.replies ?? []), reply] });
