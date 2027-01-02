/**
 * Edits that the dev server hasn't confirmed yet. They live outside the page and in this tab's storage, so that looking at a story,
 * a Storybook that stopped, or a reload doesn't lose them. Storybook never opens a closed connection again, only a reload does.
 */
import { addons } from 'storybook/manager-api';
import { applyPatch, isEmptyPatch, newId, replay } from '../journey';
import type { Journey, Patch, Step } from '../journey';
import { ADDON, EVENT } from '../protocol';
import type { JourneyMessage } from '../protocol';

interface Edit { ask: string; slug: string; step: Step }
export interface Unsaved {
  edits: Edit[];
  /** False from the moment that Storybook stops. */
  open: boolean;
  /** It has stopped, and answers again. */
  back: boolean;
}

const KEY = `${ADDON}/unsaved/`;
/** Storybook's own event, CHANNEL_WS_DISCONNECT. */
const CLOSED = 'channelWSDisconnect';

let now: Unsaved = { edits: [], open: true, back: false }, kept = true, reloading = false, started = false;
/** What went out on the connection that is open now. */
const sent = new Set<string>();
const watching = new Map<(u: Unsaved) => void, (message: string) => void>();
export const unsaved = () => now;

function set(next: Partial<Unsaved>) {
  const before = now.edits;
  now = { ...now, ...next };
  if (now.edits !== before) {
    try {
      for (const slug of new Set([...before, ...now.edits].map((e) => e.slug))) {
        const mine = now.edits.filter((e) => e.slug === slug);
        if (mine.length) sessionStorage.setItem(KEY + slug, JSON.stringify(mine)); else sessionStorage.removeItem(KEY + slug);
      }
      kept = true;
    } catch { kept = false; /* A private window, or a full disk. */ }
    if (now.edits.length) addEventListener('beforeunload', hold); else removeEventListener('beforeunload', hold);
  }
  for (const [tell] of watching) tell(now);
}

/** Asks before the tab closes. A reload loses nothing, and Storybook 11 does that by itself once its server is back. */
const hold = (e: BeforeUnloadEvent) => { if (kept && (reloading || now.back)) return; e.preventDefault(); e.returnValue = true; };

const settle = (ask?: string) => { const mine = !!ask && now.edits.some((e) => e.ask === ask); if (mine) set({ edits: now.edits.filter((e) => e.ask !== ask) }); return mine; };

function read(): Edit[] {
  try {
    return Object.keys(sessionStorage).filter((k) => k.startsWith(KEY)).flatMap((k) => { try { return (JSON.parse(sessionStorage.getItem(k)!) as Edit[]).filter((e) => e?.ask && e.slug && e.step?.was && e.step.is); } catch { return []; } });
  } catch { return []; }
}

const probe = async () => {
  if (now.edits.length) {
    const back = await fetch(location.href, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
    if (back !== now.back) set({ back });
  }
  setTimeout(probe, 1000);
};

function start() {
  started = true;
  const channel = addons.getChannel();
  channel.on(EVENT.JOURNEY, ({ ask }: JourneyMessage) => settle(ask));
  channel.on(EVENT.ERROR, ({ ask, message }: { ask?: string; message: string }) => { if (settle(ask)) for (const [, say] of watching) say(message); });
  channel.on(CLOSED, () => { if (!now.open) return; sent.clear(); set({ open: false }); void probe(); });
  (globalThis as any).navigation?.addEventListener('navigate', (e: any) => { reloading = e.navigationType === 'reload'; });
  const edits = read();
  if (edits.length) set({ edits });
}

export function watch(change: (u: Unsaved) => void, failed: (message: string) => void) {
  if (!started) start();
  watching.set(change, failed);
  change(now);
  return () => { watching.delete(change); };
}

/** Sends an edit, or keeps it for later. */
export function save(slug: string, step: Step, patch: Patch, fit = false) {
  const ask = newId() + newId();
  set({ edits: [...now.edits, { ask, slug, step }] });
  if (!now.open) return;
  sent.add(ask);
  addons.getChannel().emit(EVENT.PATCH, { ask, slug, patch, ...(fit && { was: step.was }) });
}

/** The journeys with these edits laid over them. */
export function overlay(journeys: Record<string, Journey>, { edits }: Unsaved): Record<string, Journey> {
  if (!edits.length) return journeys;
  const all = { ...journeys };
  for (const { slug, step } of edits) if (all[slug]) try { all[slug] = applyPatch(all[slug], replay(all[slug], step.was, step.is, true).patch); } catch { /* The server will answer with the reason. */ }
  return all;
}

/**
 * Sends the edits from before a reload, fitted to the journeys as they are now. Those of a journey whose file can't be read wait for it.
 * Returns how many no longer fit, because their screen or their journey is gone.
 */
export function sendAgain(journeys: Record<string, Journey>, broken: Record<string, string>, only?: string): number {
  const all = { ...journeys }, drop = new Set<string>(), out: { ask: string; slug: string; patch: Patch }[] = [];
  let lost = 0;
  if (!now.open) return 0;
  for (const { ask, slug, step } of now.edits) {
    if ((only && slug !== only) || Object.hasOwn(broken, slug)) continue;
    let patch: Patch = {}, gone = 0;
    try {
      if (!all[slug]) gone = 1;
      else { const r = replay(all[slug], step.was, step.is, true); patch = r.patch; gone = r.lost + r.kept.length; all[slug] = applyPatch(all[slug], patch); }
    } catch { gone = 1; patch = {}; }
    if (sent.has(ask)) continue;
    lost += gone;
    if (isEmptyPatch(patch)) drop.add(ask); else out.push({ ask, slug, patch });
  }
  if (drop.size) set({ edits: now.edits.filter((e) => !drop.has(e.ask)) });
  for (const message of out) { sent.add(message.ask); addons.getChannel().emit(EVENT.PATCH, message); }
  return lost;
}
