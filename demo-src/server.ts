/** Answers the page the way the addon's dev server does (src/preset.ts), but keeps the journeys in memory instead of in files. */
import { SIZES, applyPatch, emptyJourney, freeSpot, makeApproval, slugify } from 'addon/journey';
import type { Journey, Patch, Screen, Size } from 'addon/journey';
import { EVENT } from 'addon/protocol';
import { cleanAddress } from 'addon/store';
import type { AgentNote, Pointer } from 'addon/protocol';
import { addons, read } from './manager-api';

const USER = 'You';
const channel = addons.getChannel();
let journeys: Record<string, Journey> = {};
/** Where this team's Storybook is online. An address that nobody can own. */
const ONLINE = 'https://storybook.example.com/';
let online: string | undefined = ONLINE;
const removed = new Map<string, Journey>();
/** How often the code of a story was changed. Its print is made of that, as the addon makes it from the code itself. */
let edits: Record<string, number> = {};
const prints = () => Object.fromEntries(Object.keys(read().internal_index.entries).map((id) => [id, `${id}-${1 + (edits[id] ?? 0)}`]));

const heard = new Set<() => void>();
export const onChange = (f: () => void) => { heard.add(f); };
export const journey = (slug: string) => journeys[slug];
export const everything = () => journeys;
/** The addon puts a new screen beside another one, or below what lies there already. This asks it for a place at x and y in the same way. */
const NEXT = freeSpot({ ...emptyJourney('', 'phone'), screens: [{ id: '', x: 0, y: 0 }] }).x - SIZES.phone.card.width;
export const freePlace = (j: Journey, x: number, y: number, more: Screen[] = []) => freeSpot({ ...j, screens: [...j.screens, ...more] }, j.size, { id: '', x: x - SIZES[j.size].card.width - NEXT, y });

function tell(slug: string, j: Journey | null, ask?: string) {
  if (j) journeys = { ...journeys, [slug]: j }; else { const { [slug]: _, ...rest } = journeys; journeys = rest; }
  channel.emit(EVENT.JOURNEY, { slug, journey: j, ask });
  heard.forEach((f) => f());
}
const known = (slug: string) => { if (!journeys[slug]) throw new Error('This journey isn’t there any more.'); return journeys[slug]; };

/** A change that somebody else made: a teammate or an agent. */
export const patch = (slug: string, p: Patch) => tell(slug, applyPatch(known(slug), p));
export function load(all: Record<string, Journey>) {
  journeys = all;
  edits = {};
  online = ONLINE;
  channel.emit(EVENT.STATE, { journeys, broken: {}, prints: prints(), user: USER, online });
  heard.forEach((f) => f());
}
export const sendPrints = () => channel.emit(EVENT.PRINTS, { prints: prints() });
/** Somebody saved the code of a story, so it gets another print. */
export const changeCode = (story: string) => { edits[story] = (edits[story] ?? 0) + 1; sendPrints(); };

/** Where a teammate's mouse is, and what an agent just did. */
export const pointer = (p: Pointer) => channel.emit(EVENT.POINTERS, p);
export const agents = (list: AgentNote[]) => channel.emit(EVENT.AGENTS, { agents: list });

type Message = { ask?: string; online?: string; slug: string; patch: Patch; name: string; size?: Size; by?: string };
const on = (event: string, act: (m: Message) => void) => channel.on(event, (m: Message = {} as Message) => {
  try { act(m); } catch (e) { channel.emit(EVENT.ERROR, { ask: m.ask, slug: m.slug, message: (e as Error).message }); }
});
on(EVENT.LOAD, () => channel.emit(EVENT.STATE, { journeys, broken: {}, prints: prints(), user: USER, online }));
on(EVENT.PATCH, ({ ask, slug, patch: p }) => tell(slug, applyPatch(known(slug), p), ask));
on(EVENT.CREATE, ({ ask, name, size }) => {
  const base = slugify(name);
  let slug = base;
  for (let n = 2; journeys[slug]; n++) slug = `${base}-${n}`;
  tell(slug, emptyJourney(name, size), ask);
});
on(EVENT.REMOVE, ({ ask, slug }) => { removed.set(slug, known(slug)); tell(slug, null, ask); });
on(EVENT.RESTORE, ({ ask, slug }) => { const j = removed.get(slug); if (j) tell(slug, j, ask); });
on(EVENT.APPROVE, ({ ask, slug, by = USER }) => { const j = known(slug); tell(slug, { ...j, approvals: [...j.approvals.filter((a) => a.by !== by), makeApproval(j, prints(), by)] }, ask); });
on(EVENT.WITHDRAW, ({ ask, slug, by }) => { const j = known(slug); tell(slug, { ...j, approvals: j.approvals.filter((a) => a.by !== by) }, ask); });
on(EVENT.SET_ONLINE, ({ ask, online: text = '' }) => {
  online = cleanAddress(text) || undefined;
  channel.emit(EVENT.ONLINE, { ask, online });
});
