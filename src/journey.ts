/**
 * What a journey is, and everything you can work out from one.
 * No Node and no React here: the canvas, the dev server and the agent server all share this file.
 */

export type Size = 'phone' | 'tablet' | 'desktop';
export type State = 'loading' | 'empty' | 'error';

export interface Screen {
  id: string;
  x: number;
  y: number;
  /** The story shown on this card, such as "screens-cart--default". */
  story?: string;
  /** Set instead of `story` when the screen still has to be built. Holds its name, such as "Sold out". */
  missing?: string;
  /** What people call this screen, when that isn't the story's own name. */
  name?: string;
  /** What the missing screen should do. */
  note?: string;
  /** Overrides the journey's screen size for this card. */
  size?: Size;
  /** States that somebody decided this screen does not need. */
  skip?: State[];
}

export interface Link {
  id: string;
  from: string;
  to: string;
  /** What the person does to move on, such as "Add to cart". */
  label?: string;
}

export interface Reply {
  text: string;
  by: string;
  /** True when an AI agent wrote it. */
  agent?: boolean;
  /** True when somebody outside the team wrote it, on the client link. Nobody checked who they are. */
  client?: boolean;
  at: string;
}

export interface Comment extends Reply {
  id: string;
  /** True when it was written on the client link, by a client or by a teammate there. Which link isn't said, because its address opens it. */
  link?: boolean;
  screen: string;
  /** Where the pin sits on the screen, from 0 to 1. */
  x: number;
  y: number;
  /** How many pixels the page under the pin was scrolled down when the comment was made. Left out at the top of a page, and for what doesn't scroll along, such as a fixed bar. */
  scroll?: number;
  done?: { by: string; at: string; agent?: boolean };
  /** An agent that is working on this comment, so that a second agent leaves it alone. */
  taken?: { by: string; at: string };
  replies?: Reply[];
}

export interface Approval {
  by: string;
  at: string;
  /** Screen id to "story#fingerprint" at the moment of approval. */
  screens: Record<string, string>;
  /** "from>to>label" for every connection at the moment of approval. */
  links: string[];
  /** The size of the journey, of the screens that had another one, and the print behind every screen. Older approvals don't say. */
  size?: Size;
  sizes?: Record<string, Size>;
  styles?: string;
}

export interface Journey {
  version: 1;
  name: string;
  size: Size;
  screens: Screen[];
  links: Link[];
  comments: Comment[];
  approvals: Approval[];
}

/** The part of Storybook's index that the addon needs. */
export interface Story {
  id: string;
  title: string;
  name: string;
  importPath?: string;
  tags?: string[];
}
export type Stories = Record<string, Story>;

/** The story files that keep Storybook from reading its stories, from what it says about them. */
export const unreadable = (message: string): string[] =>
  [...new Set(Array.from(message.matchAll(/^(?:Unable to index|-) (\.[^\n]*?)(?=:|$)/gm), (m) => m[1].split(',')).flat().map((path) => path.trim().replace(/^\.\//, '')))];

/** Story id to the fingerprint of the code behind it. */
export type Prints = Record<string, string>;
/** The print of the preview file, with the theme and the styles for every screen. No story can have this id. */
export const EVERY = '*';

/**
 * Every edit is a patch: the things to add or replace by id, and null for the things to remove.
 * Patches touch only what changed, so two people or agents can edit one journey at the same time.
 * Approvals are left out on purpose. They are written only by the dev server's approve message.
 */
export interface Patch {
  name?: string;
  size?: Size;
  screens?: Record<string, Screen | null>;
  links?: Record<string, Link | null>;
  comments?: Record<string, Comment | null>;
  /** Screen ids in the order they should be kept. Undo uses it, so a restored screen returns to its own line. */
  order?: string[];
}

export const SIZES: Record<Size, { label: string; width: number; height: number; card: { width: number; height: number } }> = {
  phone: { label: 'Phone', width: 390, height: 844, card: { width: 200, height: 433 } },
  tablet: { label: 'Tablet', width: 820, height: 1180, card: { width: 290, height: 417 } },
  desktop: { label: 'Desktop', width: 1280, height: 800, card: { width: 460, height: 288 } },
};

export const STATES: Record<State, { label: string; match: RegExp }> = {
  // Words in -ing count when they say what the app is doing. "Shipping" and "Settings" are screens, "Checking account" is a thing.
  loading: { label: 'loading', match: /\b(loading|skeletons?|pending|fetching|busy|spinner|please wait|(?:logging|signing) (?:you )?(?:in|out|up)|(?:submitting|uploading|downloading|verifying|validating|authenticating|redirecting|syncing|reconnecting|refreshing|searching|processing|connecting|saving|sending|checking|creating|placing|preparing|generating)(?=\W*$|\W+(?:the|your|codes?|e-?mails?|passwords?|orders?|payments?|files?|photos?|messages?|requests?|details|changes|links?|sms|otp|cards?|results|session|data)\b)|creating (?:an )?account)\b/i },
  empty: { label: 'empty', match: /\b(empty(?! (?:fields?|inputs?|forms?|names?|e-?mails?|passwords?|values?)\b)|blank|zero|no (?:results?|items?|data|orders?|matches|messages|notifications|history|activity|favou?rites|payments|transactions)|no (?!longer\b)(?:[\w-]+ ){1,3}(?:yet|found|(?:in|for) (?:this|the|your)\b.*)|nothing (?:here|yet|found|to show)|(?<=^\W*)fresh(?=\W*$)|fresh (?:accounts?|starts?|users?|installs?|workspaces?|projects?|profiles?)|first[ -]?time(?! (?:offers?|discounts?|deals?|promos?|coupons?)\b))\b/i },
  error: { label: 'error', match: /\b((?<!\b(?:no|without|zero) )errors?|failed|failure|declined|invalid|offline|denied|unavailable|wrong|incorrect|expired|locked|not found|timed? ?out|no (?:connection|internet)|unauthori[sz]ed|forbidden)\b/i },
};
/** "Loading failed" is an error, and "No data, error" isn't an empty screen. */
const FIRST: State[] = ['error', 'loading', 'empty'];

export const newId = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');

export const slugify = (name: string) =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '').replace(/^constructor$/, 'constructor-journey') || 'journey';

/** Every object in JavaScript has something called "constructor", so a journey can't be found by that name. */
export const isSlug = (slug: unknown): slug is string => typeof slug === 'string' && slug !== 'constructor' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 80;

export const emptyJourney = (name: string, size: Size = 'desktop'): Journey => ({ version: 1, name, size, screens: [], links: [], comments: [], approvals: [] });

/* ---------- Reading and writing ---------- */

const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const between = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isSize = (v: unknown): v is Size => typeof v === 'string' && Object.hasOwn(SIZES, v);

const readScreen = (v: any): Screen => {
  if (!obj(v) || typeof v.id !== 'string' || !v.id) throw new Error('Every screen needs an "id".');
  const story = text(v.story, 300) || undefined;
  const missing = story ? undefined : text(v.missing, 200);
  if (!story && !missing) throw new Error(`Screen "${v.id}" needs a "story", or a "missing" name if it isn't built yet.`);
  const skip = Array.isArray(v.skip) ? v.skip.filter((s: unknown): s is State => typeof s === 'string' && Object.hasOwn(STATES, s)) : [];
  return tidy({ id: v.id, x: Math.round(num(v.x)), y: Math.round(num(v.y)), story, missing, name: (story && text(v.name, 200)?.trim()) || undefined, note: text(v.note) || undefined, size: isSize(v.size) ? v.size : undefined, skip: skip.length ? skip : undefined });
};
const readLink = (v: any): Link => {
  if (!obj(v) || typeof v.from !== 'string' || typeof v.to !== 'string') throw new Error('Every link needs a "from" and a "to" screen id.');
  return tidy({ id: text(v.id, 100) || newId(), from: v.from, to: v.to, label: text(v.label, 200) || undefined });
};
const readReply = (v: any): Reply => {
  if (!obj(v) || typeof v.text !== 'string') throw new Error('Every comment and reply needs a "text".');
  return tidy({ text: v.text.slice(0, 4000), by: text(v.by, 120) || 'Someone', agent: v.agent === true || undefined, client: v.client === true || undefined, at: text(v.at, 40) || new Date(0).toISOString() });
};
export const readComment = (v: any): Comment => {
  const base = readReply(v);
  if (typeof v.id !== 'string' || typeof v.screen !== 'string') throw new Error('Every comment needs an "id" and a "screen".');
  const mark = (m: any) => (obj(m) && typeof m.by === 'string' ? tidy({ by: m.by.slice(0, 120), at: text(m.at, 40) || base.at, agent: m.agent === true || undefined }) : undefined);
  const replies = Array.isArray(v.replies) ? v.replies.map(readReply) : [];
  return tidy({ id: v.id, screen: v.screen, x: between(num(v.x, 0.5), 0, 1), y: between(num(v.y, 0.5), 0, 1), scroll: Math.round(between(num(v.scroll), 0, 1e6)) || undefined, ...base, link: v.link === true || undefined, done: mark(v.done), taken: mark(v.taken), replies: replies.length ? replies : undefined });
};
const readApproval = (v: any): Approval => {
  if (!obj(v) || typeof v.by !== 'string') throw new Error('Every approval needs a "by".');
  const screens = obj(v.screens) ? Object.fromEntries(Object.entries(v.screens).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};
  const sizes = obj(v.sizes) ? Object.fromEntries(Object.entries(v.sizes).filter((e): e is [string, Size] => isSize(e[1]))) : {};
  return tidy({
    by: v.by.slice(0, 120), at: text(v.at, 40) || new Date(0).toISOString(), screens, links: Array.isArray(v.links) ? v.links.filter((l: unknown): l is string => typeof l === 'string') : [],
    size: isSize(v.size) ? v.size : undefined, sizes: Object.keys(sizes).length ? sizes : undefined, styles: text(v.styles, 40) || undefined,
  });
};

const unique = <T extends { id: string }>(items: T[], what: string) => {
  const seen = new Set<string>();
  for (const { id } of items) {
    if (seen.has(id)) throw new Error(`Two ${what} share the id "${id}".`);
    seen.add(id);
  }
  return items;
};
const list = (v: unknown, what: string): unknown[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error(`"${what}" should be a list.`);
  return v;
};

/** Drops connections and comments whose screen is gone. */
const prune = (j: Journey): Journey => {
  const ids = new Set(j.screens.map((s) => s.id));
  return { ...j, links: j.links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to), comments: j.comments.filter((c) => ids.has(c.screen)) };
};

/** Turns loose data into a journey, or throws an error that a person can act on. */
export function readJourney(data: unknown): Journey {
  if (!obj(data)) throw new Error('This file does not hold a journey.');
  if (data.version !== undefined && data.version !== 1) throw new Error(`This journey was saved by a newer version of Journey Canvas (${data.version}). Update the addon to open it.`);
  return prune({
    version: 1,
    name: text(data.name, 200)?.trim() || 'Untitled journey',
    size: isSize(data.size) ? data.size : 'desktop',
    screens: unique(list(data.screens, 'screens').map(readScreen), 'screens'),
    links: unique(list(data.links, 'links').map(readLink), 'links'),
    comments: unique(list(data.comments, 'comments').map(readComment), 'comments'),
    approvals: list(data.approvals, 'approvals').map(readApproval),
  });
}

export function parseJourney(source: string): Journey {
  let data: unknown;
  try { data = JSON.parse(source); } catch (e) { throw new Error(`This file isn't valid JSON. ${(e as Error).message}`); }
  return readJourney(data);
}

/** One line per screen, connection and comment, so a pull request shows exactly what changed. */
export function printJourney(j: Journey): string {
  const rows = (items: unknown[]) => (items.length ? `[\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]` : '[]');
  return `{
  "version": 1,
  "name": ${JSON.stringify(j.name)},
  "size": ${JSON.stringify(j.size)},
  "screens": ${rows(j.screens)},
  "links": ${rows(j.links)},
  "comments": ${rows(j.comments)},
  "approvals": ${rows(j.approvals)}
}
`;
}

/* ---------- Editing ---------- */

const patchList = <T extends { id: string }>(items: T[], changes: Record<string, T | null> | undefined, read: (v: unknown) => T): T[] => {
  if (!changes) return items;
  const left = new Map(Object.entries(changes));
  const kept = items.flatMap((item) => {
    if (!left.has(item.id)) return [item];
    const next = left.get(item.id);
    left.delete(item.id);
    return next ? [read({ ...next, id: item.id })] : [];
  });
  return [...kept, ...[...left].flatMap(([id, v]) => (v ? [read({ ...v, id })] : []))];
};

const inOrder = (screens: Screen[], order: unknown): Screen[] => {
  if (!Array.isArray(order)) return screens;
  const at = new Map(order.map((id, i) => [id, i]));
  return screens.map((s, i) => ({ s, i, at: at.get(s.id) ?? Infinity })).sort((a, b) => (a.at === b.at ? a.i - b.i : a.at - b.at)).map(({ s }) => s);
};

export function applyPatch(j: Journey, patch: Patch): Journey {
  return prune({
    ...j,
    name: text(patch.name, 200)?.trim() || j.name,
    size: isSize(patch.size) ? patch.size : j.size,
    screens: inOrder(patchList(j.screens, patch.screens, readScreen), patch.order),
    links: patchList(j.links, patch.links, readLink),
    comments: patchList(j.comments, patch.comments, readComment),
  });
}

/** The patch that takes the journey back to how it was before `patch`. */
export function undoPatch(before: Journey, patch: Patch): Patch {
  const after = applyPatch(before, patch);
  const back = <T extends { id: string }>(was: T[], is: T[]) => {
    const old = new Map(was.map((i) => [i.id, i])), now = new Map(is.map((i) => [i.id, i]));
    const out: Record<string, T | null> = {};
    for (const [id, item] of old) if (JSON.stringify(now.get(id)) !== JSON.stringify(item)) out[id] = item;
    for (const id of now.keys()) if (!old.has(id)) out[id] = null;
    return Object.keys(out).length ? out : undefined;
  };
  return tidy({
    name: after.name !== before.name ? before.name : undefined,
    size: after.size !== before.size ? before.size : undefined,
    screens: back(before.screens, after.screens),
    links: back(before.links, after.links),
    comments: back(before.comments, after.comments),
    order: before.screens.some((s) => !after.screens.some((a) => a.id === s.id)) || patch.order ? before.screens.map((s) => s.id) : undefined,
  });
}

/** One edit: what it touched, before and after. Null stands for something that wasn't there. */
export interface Step { was: Patch; is: Patch }

export function stepOf(before: Journey, patch: Patch): Step {
  const was = undoPatch(before, patch);
  return { was, is: undoPatch(applyPatch(before, patch), was) };
}

/** Two edits as one, for a screen that was moved a few times in a row. */
export const joined = (a: Step, b: Step): Step => ({ was: { screens: { ...b.was.screens, ...a.was.screens } }, is: { screens: { ...a.is.screens, ...b.is.screens } } });

export const same = (a: any, b: any): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && !!a && !!b && !differing(a, b).length);
const differing = (a: any, b: any) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k]));
/** Fields that only make sense together: a place, and what a card shows. */
const TOGETHER = [['x', 'y'], ['story', 'missing']];

/**
 * Takes an edit back (from what it `is` to what it `was`), or does it again. Others may have changed the journey since, so this touches
 * only the fields that the edit changed, and only while they still are as it left them. An edit that was never saved may `insist` on those.
 * `kept` are the screens that stay because of what others did there, and `lost` counts the changes that no longer fit.
 */
export function replay(now: Journey, from: Patch, to: Patch, insist = false): { patch: Patch; kept: string[]; lost: number } {
  const kept: string[] = [], patch: Patch = {};
  let lost = 0;
  /** Moving or resizing a screen isn't work that anybody would miss. */
  const grew = (a: Screen, c: Screen) => differing(a, c).some((k) => !['x', 'y', 'size'].includes(k))
    || now.comments.some((m) => m.screen === c.id && !same(m, from.comments?.[m.id]))
    || now.links.some((l) => (l.from === c.id || l.to === c.id) && !same(l, from.links?.[l.id]));
  const merge = <T extends { id: string }>(a: any, b: any, c: any): T => {
    const out = { ...c };
    for (const k of differing(a, b)) {
      if (k === 'replies') {
        const [old, next, is]: Reply[][] = [a.replies ?? [], b.replies ?? [], c.replies ?? []], has = (list: Reply[], r: Reply) => list.some((o) => same(o, r));
        out.replies = [...is.filter((r) => !has(old, r) || has(next, r)), ...next.filter((r) => !has(old, r) && !has(is, r))];
      } else if (insist || (TOGETHER.find((all) => all.includes(k)) ?? [k]).every((f) => same(a[f], c[f]))) out[k] = b[k];
      else lost++;
    }
    return out;
  };
  const each = <T extends { id: string }>(part: 'screens' | 'links' | 'comments', items: T[], on: (item: T) => string[], stays: (a: T, c: T) => boolean) => {
    const out: Record<string, T | null> = {}, olds = (from[part] ?? {}) as Record<string, T | null>;
    for (const [id, b] of Object.entries((to[part] ?? {}) as Record<string, T | null>)) {
      const a = olds[id], c = items.find((i) => i.id === id);
      if (!b) {
        if (!a || !c || on(c).some((s) => kept.includes(s))) continue;
        if (!stays(a, c)) out[id] = null; else if (part === 'screens') kept.push(id); else lost++;
      } else if (!a) {
        if (c) continue;
        if (on(b).every((s) => patch.screens?.[s] || now.screens.some((o) => o.id === s))) out[id] = b; else lost++;
      } else if (!c) lost++;
      else { const next = merge<T>(a, b, c); if (!same(next, c)) out[id] = next; }
    }
    return Object.keys(out).length ? out : undefined;
  };
  patch.screens = each('screens', now.screens, () => [], grew);
  patch.links = each('links', now.links, (l) => [l.from, l.to], (a, c) => differing(a, c).length > 0);
  patch.comments = each('comments', now.comments, (c) => [c.screen], (a, c) => differing(a, c).length > 0);
  if (patch.screens && Object.keys(patch.screens).some((id) => to.screens![id] && !from.screens?.[id])) patch.order = to.order;
  for (const k of ['name', 'size'] as const) if (to[k] !== undefined && now[k] !== to[k]) { if (insist || now[k] === from[k]) (patch as any)[k] = to[k]; else lost++; }
  return { patch: tidy(patch), kept, lost };
}

export const isEmptyPatch = (p: Patch) => !Object.values(p).some((v) => (obj(v) ? Object.keys(v).length : v !== undefined));

/* ---------- Reading a journey ---------- */

export const sizeOf = (j: Journey, s: Screen): Size => s.size ?? j.size;
export const cardOf = (j: Journey, s: Screen) => SIZES[sizeOf(j, s)].card;

/** "Cart", or "Cart, empty" when the story is a state of the screen. */
export function screenName(s: Screen, stories: Stories): string {
  if (s.missing || s.name) return s.missing ?? s.name!;
  const story = s.story ? stories[s.story] : undefined;
  if (!story) return s.story ?? 'Screen';
  const part = story.title.split('/').pop()!.trim();
  return /^(default|primary|basic|playground|index)$/i.test(story.name) || story.name.toLowerCase() === part.toLowerCase() ? part : `${part}, ${story.name.toLowerCase()}`;
}

/** Rows of screens that aren't connected yet, about as wide as a window. */
export function inRows(stories: string[], size: Size): Screen[] {
  const { width, height } = SIZES[size].card, across = Math.max(1, Math.min(stories.length, Math.ceil(Math.sqrt((stories.length * (height + GAP_Y) * 1.7) / (width + GAP_X)))));
  return stories.map((story, i) => ({ id: newId(), story, x: (i % across) * (width + GAP_X), y: Math.floor(i / across) * (height + GAP_Y) }));
}

/** Where playing starts: the first screen that nothing leads to. */
export function startOf(j: Journey): Screen | undefined {
  const reached = new Set(j.links.map((l) => l.to));
  const leaves = new Set(j.links.map((l) => l.from));
  return j.screens.find((s) => !reached.has(s.id) && leaves.has(s.id)) ?? j.screens.find((s) => leaves.has(s.id)) ?? j.screens[0];
}

export const exitsOf = (j: Journey, id: string) => j.links.filter((l) => l.from === id);

/* ---------- Gaps ---------- */

export type Gap =
  /** A card for a screen that nobody has built yet. */
  | { kind: 'missing'; screen: string; name: string }
  /** The story behind a card was renamed or removed. */
  | { kind: 'gone'; screen: string; name: string; story: string }
  /** The component has a story for this state, but it isn't in the journey. */
  | { kind: 'unused'; screen: string; name: string; state: State; story: string }
  /** The component has no story for these states. */
  | { kind: 'states'; screen: string; name: string; states: State[] }
  /** Nothing leads to or from this screen. */
  | { kind: 'alone'; screen: string; name: string };

export const stateOf = ({ name }: Pick<Story, 'name'>): State | undefined => FIRST.find((k) => STATES[k].match.test(name.replace(/[-_]/g, ' ')));

/** "Mobile" is a size, but a mobile number and "Verify phone" are not. */
const FORM = /\b(?:(?:invalid|wrong|verify|your|enter|change|add|edit|update|confirm|by|via|the|call|missing) (?:mobile|phone)|(?:mobile|phone) (?:phone )?(?:numbers?|no|fields?|inputs?|codes?|verif\w*|otp|calls?|support|bills?|payments?|money|wallets?|top ?up|recharge|plans?|data|operators?|login|required|taken|format)|desktop (?:notifications?|sharing|apps?))\b/gi;
const SIZE_WORDS: Record<Size, RegExp> = { phone: /\b(mobile|phone|smartphone|iphone|android)\b/i, tablet: /\b(tablet|ipad)\b/i, desktop: /\b(desktop|laptop)\b/i };

/** The size that a story is made for, when its name says so, or else its tags or its title. */
export function sizeOfStory({ name, tags = [], title }: Pick<Story, 'name' | 'title' | 'tags'>): Size | undefined {
  // A component that is called "Phone" is a field to fill in.
  for (const text of [name, tags.join(' , '), title.replace(/(^|\/)\s*phone\s*$/i, '')]) {
    const words = text.replace(/([a-z]{2})([A-Z][a-z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(FORM, ' ');
    const sizes = (Object.keys(SIZES) as Size[]).filter((size) => SIZE_WORDS[size].test(words));
    if (sizes.length) return sizes.length === 1 ? sizes[0] : undefined;
  }
}

/** The story to add for a state: one for this size of screen, or for none in particular, and then the one that is most like the screen by name. */
function bestFor(size: Size, like: Story, stories: Story[]): Story | undefined {
  const words = (s: Story) => new Set(s.name.toLowerCase().match(/[a-z\d]{3,}/g)), mine = words(like);
  const score = (s: Story) => (sizeOfStory(s) === size ? 100 : 0) + [...words(s)].filter((w) => mine.has(w)).length;
  return stories.filter((s) => (sizeOfStory(s) ?? size) === size).sort((a, b) => score(b) - score(a))[0];
}

export function findGaps(j: Journey, stories: Stories): Gap[] {
  const gaps: Gap[] = [];
  const linked = new Set(j.links.flatMap((l) => [l.from, l.to]));
  const used = new Set(j.screens.map((s) => s.story));
  const all = Object.values(stories);
  const checked = new Set<string>();

  for (const s of j.screens) {
    const name = screenName(s, stories);
    if (s.missing) { gaps.push({ kind: 'missing', screen: s.id, name }); continue; }
    const story = stories[s.story!];
    if (!story) { gaps.push({ kind: 'gone', screen: s.id, name, story: s.story! }); continue; }
    if (j.screens.length > 1 && !linked.has(s.id)) gaps.push({ kind: 'alone', screen: s.id, name });

    // One answer per component, however many of its stories are on the canvas.
    if (stateOf(story) || checked.has(story.title)) continue;
    checked.add(story.title);
    const skip = new Set(j.screens.filter((o) => o.story && stories[o.story]?.title === story.title).flatMap((o) => o.skip ?? []));
    const family = all.filter((o) => o.title === story.title), part = story.title.split('/').pop()!.trim().toLowerCase();
    // What the journey has already: the screens that this component leads to, and the ones that are planned for it.
    const cards = new Set(j.screens.filter((o) => o.story && stories[o.story]?.title === story.title).map((o) => o.id)), next = new Set(j.links.filter((l) => cards.has(l.from)).map((l) => l.to));
    const near = j.screens.filter((o) => next.has(o.id) || o.missing?.toLowerCase().startsWith(part)), stateHere = (o: Screen) => stateOf({ name: screenName(o, stories) });
    const none: State[] = [];
    for (const state of Object.keys(STATES) as State[]) {
      if (skip.has(state)) continue;
      const have = family.filter((o) => stateOf(o) === state);
      if (have.some((o) => used.has(o.id)) || near.some((o) => o.missing && stateHere(o) === state)) continue;
      const best = bestFor(sizeOf(j, s), story, have);
      if (best) gaps.push({ kind: 'unused', screen: s.id, name, state, story: best.id });
      else if (!near.some((o) => stateHere(o) === state)) none.push(state);
    }
    if (none.length) gaps.push({ kind: 'states', screen: s.id, name, states: none });
  }
  const order: Gap['kind'][] = ['gone', 'missing', 'unused', 'alone', 'states'];
  return gaps.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** "loading, empty or error" */
export const orList = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`);

export function gapText(g: Gap): string {
  switch (g.kind) {
    case 'missing': return `${g.name} isn't built yet.`;
    case 'gone': return `The story "${g.story}" no longer exists.`;
    case 'unused': return `${g.name} has ${g.state === 'loading' ? 'a' : 'an'} ${g.state} state that isn't in this journey.`;
    case 'states': return `${g.name} has no ${orList(g.states)} state.`;
    case 'alone': return `${g.name} isn't connected to anything.`;
  }
}

/* ---------- Approval ---------- */

const linkKey = (l: Link) => `${l.from}>${l.to}>${l.label ?? ''}`;

export function makeApproval(j: Journey, prints: Prints, by: string, at = new Date().toISOString()): Approval {
  const own = j.screens.filter((s) => sizeOf(j, s) !== j.size);
  return tidy({
    by, at, screens: Object.fromEntries(j.screens.map((s) => [s.id, printOf(s, prints)])), links: j.links.map(linkKey).sort(),
    size: j.size, sizes: own.length ? Object.fromEntries(own.map((s) => [s.id, s.size!])) : undefined, styles: prints[EVERY] || undefined,
  });
}
const printOf = (s: Screen, prints: Prints) => (s.story ? `${s.story}#${prints[s.story] ?? ''}` : `missing:${s.missing}`);

export interface ApprovalStatus {
  by: string;
  at: string;
  /** True while nothing in the journey has changed since. */
  current: boolean;
  /** No change is known, but not everything could be checked. */
  unsure: boolean;
  /** Ids of screens whose code or own size changed, or that were added, since. */
  changed: string[];
  added: string[];
  removed: number;
  linksChanged: boolean;
  /** The size of the journey changed, and with it every screen that has no size of its own. */
  sizeChanged: boolean;
  /** The preview file or something it imports changed, such as the theme. */
  stylesChanged: boolean;
}

/** `sure` is false while Storybook can't read its stories. A story without a print then says nothing. */
export function approvalStatus(j: Journey, prints: Prints, sure = true): ApprovalStatus[] {
  const links = j.links.map(linkKey).sort().join('\n');
  return j.approvals.map((a) => {
    const added = j.screens.filter((s) => !(s.id in a.screens)).map((s) => s.id);
    const old = j.screens.filter((s) => s.id in a.screens), sized = a.size ? old.filter((s) => (a.sizes?.[s.id] ?? a.size) !== sizeOf(j, s)) : [], inherits = (s: Screen) => !a.sizes?.[s.id] && sizeOf(j, s) === j.size;
    const changed = old.filter((s) => (sized.includes(s) && !(inherits(s) && a.size !== j.size))
      || (a.screens[s.id] !== printOf(s, prints) && (sure || !s.story || !!prints[s.story] || !a.screens[s.id].startsWith(`${s.story}#`)))).map((s) => s.id);
    const removed = Object.keys(a.screens).filter((id) => !j.screens.some((s) => s.id === id)).length;
    const linksChanged = links !== [...a.links].sort().join('\n');
    const sizeChanged = a.size !== j.size && sized.some(inherits), stylesChanged = !!a.styles && !!prints[EVERY] && a.styles !== prints[EVERY];
    const same = !added.length && !changed.length && !removed && !linksChanged && !sizeChanged && !stylesChanged;
    return { by: a.by, at: a.at, current: same && sure, unsure: same && !sure, changed, added, removed, linksChanged, sizeChanged, stylesChanged };
  });
}

/* ---------- Comments ---------- */

/** How long an agent keeps a comment to itself. After that another agent may take it. */
export const TAKEN_FOR = 30 * 60_000;

/** The agent working on this comment right now, if there is one. Allows for a clock that runs a little ahead. */
export const holderOf = ({ taken, done }: Comment, now = Date.now()) => {
  if (!taken || done) return undefined;
  const age = now - Date.parse(taken.at);
  return age > -60_000 && age < TAKEN_FOR ? taken : undefined;
};

/* ---------- Layout ---------- */

const GAP_X = 180, GAP_Y = 100;

/** Lays the journey out left to right, one column per step. Returns a patch, so it can be undone. */
export function arrange(j: Journey): Patch {
  if (!j.screens.length) return {};
  const depth = new Map<string, number>();
  const walk = (root: string) => {
    if (depth.has(root)) return;
    depth.set(root, 0);
    for (let queue = [root]; queue.length; ) {
      const id = queue.shift()!;
      for (const { to } of exitsOf(j, id)) if (!depth.has(to)) { depth.set(to, depth.get(id)! + 1); queue.push(to); }
    }
  };
  const linked = new Set(j.links.flatMap((l) => [l.from, l.to]));
  const reached = new Set(j.links.map((l) => l.to));
  const start = startOf(j);
  if (start && linked.has(start.id)) walk(start.id);
  for (const s of j.screens) if (linked.has(s.id) && !reached.has(s.id)) walk(s.id);
  for (const s of j.screens) if (linked.has(s.id)) walk(s.id);

  const columns: Screen[][] = [];
  for (const s of j.screens) if (depth.has(s.id)) (columns[depth.get(s.id)!] ??= []).push(s);
  const screens: Record<string, Screen> = {};
  let x = 0, bottom = 0;
  for (const column of columns) {
    let y = 0;
    for (const s of column) { screens[s.id] = { ...s, x, y }; y += cardOf(j, s).height + GAP_Y; }
    bottom = Math.max(bottom, y);
    x += Math.max(...column.map((s) => cardOf(j, s).width)) + GAP_X;
  }
  x = 0;
  for (const s of j.screens) if (!depth.has(s.id)) { screens[s.id] = { ...s, x, y: bottom }; x += cardOf(j, s).width + GAP_X / 2; }
  return { screens };
}

/** How far two cards are from each other sideways and up and down. Less than 0 is how far one goes into the other, and on each other they are when both are. */
const apart = (a: Screen, b: Screen, size: (s: Screen) => Size) => {
  const p = SIZES[size(a)].card, q = SIZES[size(b)].card;
  return { x: Math.max(b.x - a.x - p.width, a.x - b.x - q.width), y: Math.max(b.y - a.y - p.height, a.y - b.y - q.height) };
};

/**
 * Another size for the journey, or for one of its screens. With the size of the journey the places grow or shrink along, seen from the top left,
 * so tidy rows stay tidy rows, and going back gives the same places. Where cards would still end up on each other, what is right of the first one or
 * below it moves on, as far as it was from it before.
 */
export function resize(j: Journey, size: Size, only?: string): Patch {
  const own = size === j.size ? undefined : size, to: Journey = only ? { ...j, screens: j.screens.map((s) => (s.id === only ? tidy({ ...s, size: own }) : s)) } : { ...j, size };
  const a = SIZES[j.size].card, b = SIZES[to.size].card, left = Math.min(...j.screens.map((s) => s.x)), top = Math.min(...j.screens.map((s) => s.y));
  // Screens that all have a size of their own stay as they are, and so do their places.
  const along = j.screens.some((s) => !s.size), by = (along && (b.width + GAP_X) / (a.width + GAP_X)) || 1, down = (along && (b.height + GAP_Y) / (a.height + GAP_Y)) || 1;
  const next = to.screens.map((s) => ({ ...s, x: Math.round(left + (s.x - left) * by), y: Math.round(top + (s.y - top) * down) }));
  j.screens.forEach((s, i) => j.screens.slice(0, i).forEach((o, n) => {
    const was = apart(o, s, (c) => sizeOf(j, c)), now = apart(next[n], next[i], (c) => sizeOf(to, c));
    // Two cards that were on each other already may stay that way. The others keep a little room, and room for a name.
    if ((was.x < 0 && was.y < 0) || now.x >= Math.min(20, Math.max(0, was.x)) || now.y >= Math.min(30, Math.max(0, was.y))) return;
    const side = was.y < 0 || (was.x >= 0 && now.x - was.x > now.y - was.y) ? 'x' : 'y', far = Math.min(was[side], side === 'x' ? GAP_X : GAP_Y) - now[side];
    const from = Math.max(next[i][side], next[n][side]);
    // Everything that starts there or later moves along, so columns and rows stay in line, and nothing new gets in the way.
    for (const c of next) if (c[side] >= from) c[side] += far;
  }));
  return tidy({ size: only ? undefined : size, screens: Object.fromEntries(next.filter((s, i) => !same(s, j.screens[i])).map((s) => [s.id, s])) });
}

/** A free spot for a new card: right of the last screen, or below everything if `after` is given. */
export function freeSpot(j: Journey, size: Size = j.size, after?: Screen): { x: number; y: number } {
  if (!j.screens.length) return { x: 0, y: 0 };
  const card = SIZES[size].card;
  const from = after ?? j.screens.reduce((a, b) => (b.x + cardOf(j, b).width > a.x + cardOf(j, a).width ? b : a));
  const spot = { x: from.x + cardOf(j, from).width + GAP_X, y: from.y };
  const hit = () => j.screens.find((s) => { const c = cardOf(j, s); return spot.x < s.x + c.width + 20 && spot.x + card.width + 20 > s.x && spot.y < s.y + c.height + 50 && spot.y + card.height + 50 > s.y; });
  for (let s = hit(), n = 0; s && n < 200; s = hit(), n++) spot.y = s.y + cardOf(j, s).height + GAP_Y;
  return spot;
}
