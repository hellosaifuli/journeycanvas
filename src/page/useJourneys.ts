/** Everything the page knows about journeys, and the only way it changes them. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { addons, useStorybookState } from 'storybook/manager-api';
import { applyPatch, isEmptyPatch, joined, newId, replay, stepOf, unreadable } from '../journey';
import type { Approval, Comment, Journey, Patch, Prints, Size, Step, Stories } from '../journey';
import { EVENT, STATIC_FILE } from '../protocol';
import type { JourneyMessage, Snapshot } from '../protocol';
import { overlay, save, sendAgain, unsaved, watch } from './unsaved';
import { LOCAL } from './where';

/** A built Storybook has no dev server behind it, so journeys can be viewed and played but not changed. */
const BUILT = (globalThis as any).CONFIG_TYPE === 'PRODUCTION';

/** For somebody who may comment and approve, but change nothing about the journey: a client on a link. An addon never has this. It comes from share-src. */
export interface Reviewing {
  /** What they may do with this comment. `on` names the version it was about, when that isn't the open one. */
  of: (c: Comment) => { reply?: boolean; resolve?: boolean; remove?: boolean; on?: string };
  /** One change to a comment. Gives the id of a new one. When it fails, the person has been told why, and what they wrote stays. */
  send: (patch: Patch) => Promise<string | undefined>;
  /** Who approved the open version. */
  approvals: (Pick<Approval, 'by' | 'at'> & { id: string; client?: boolean; mine: boolean })[];
  approve: () => Promise<unknown>;
  withdraw: () => Promise<unknown>;
  /** Opens the newer version, when there is one. Then this one can't be approved any more. */
  newer?: () => void;
}

type Answer = { slug: string; journey: Journey | null; online?: string; project?: string };
type Asked = { done: (a: Answer) => void; failed: (message: string) => void; quiet?: boolean };

const NAME = 'journey-canvas/name';
/** What the page knew. Once Storybook has stopped, nobody can tell it again. */
let last: Snapshot | undefined;
const STOPPED = 'Storybook has stopped. Start it again, then reload this page.';

/** Storybook 10 turns date text into Date objects on the way here. This turns them back. */
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

interface Past { back: Step[]; forward: Step[] }
/** What can be undone in each journey, for as long as the window is open. Looking at a story closes the page, and that shouldn't end it. */
let past: Record<string, Past> = {};
export const forgetSteps = () => { past = {}; };

export function useJourneys(onError: (message: string) => void) {
  const [snap, draw] = useState(() => (unsaved().open ? undefined : last)), newest = useRef(snap);
  // What came from the server and what still waits belong together. A key pressed in between would otherwise draw only one of them.
  const setSnap = useCallback((to: SetStateAction<Snapshot | undefined>) => draw((newest.current = typeof to === 'function' ? to(newest.current) : to)), []);
  useEffect(() => { last = snap ?? last; }, [snap]);
  const [problem, setProblem] = useState<string>();
  const [name, setName] = useState(() => { try { return (!LOCAL && localStorage.getItem(NAME)) || ''; } catch { return ''; } });
  /** Edits that the server hasn't confirmed. They are shown at once and laid over whatever it sends. */
  const [waiting, setWaiting] = useState(unsaved), [slow, setSlow] = useState(false);
  const [steps, setSteps] = useState(past);
  const remember = useCallback((slug: string, mine: Past) => setSteps((past = { ...past, [slug]: mine })), []);
  const asked = useRef(new Map<string, Asked>());
  const say = useRef(onError);
  say.current = onError;

  useEffect(() => {
    if (BUILT) {
      fetch(new URL(STATIC_FILE, document.baseURI))
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then(setSnap, () => setProblem('This Storybook was built without its journeys. Build it again with the Journey Canvas addon switched on.'));
      return;
    }
    const channel = addons.getChannel(), unwatch = watch((mine) => { setWaiting(mine); draw(newest.current); }, (message) => say.current(message));
    const settle = (ask?: string) => {
      if (!ask) return undefined;
      const who = asked.current.get(ask);
      asked.current.delete(ask);
      return who;
    };
    const again = (journeys: Record<string, Journey>, broken: Record<string, string>, only?: string) => {
      const lost = sendAgain(journeys, broken, only);
      if (lost) say.current(`${lost === 1 ? 'One change' : `${lost} changes`} from before couldn’t be saved, because ${lost === 1 ? 'its screen is' : 'their screens are'} gone.`);
    };
    const onState = (raw: Snapshot) => { const s = plain(raw); setSnap(s); setProblem(undefined); again(s.journeys, s.broken); };
    const onJourney = (raw: JourneyMessage) => {
      const m = plain(raw);
      if (m.journey) again({ [m.slug]: m.journey }, {}, m.slug);
      setSnap((s) => {
        if (!s) return s;
        const journeys = { ...s.journeys }, broken = { ...s.broken };
        delete broken[m.slug];
        if (m.journey) journeys[m.slug] = m.journey; else delete journeys[m.slug];
        if (m.broken) broken[m.slug] = m.broken;
        return { ...s, journeys, broken };
      });
      settle(m.ask)?.done({ slug: m.slug, journey: m.journey });
    };
    const onPrints = ({ prints }: { prints: Prints }) => setSnap((s) => s && { ...s, prints });
    const onOnline = ({ ask, online }: { ask?: string; online?: string }) => {
      setSnap((s) => s && { ...s, online });
      settle(ask)?.done({ slug: '', journey: null, online });
    };
    const onProject = ({ ask, project }: { ask?: string; project?: string }) => {
      setSnap((s) => s && { ...s, project });
      settle(ask)?.done({ slug: '', journey: null, project });
    };
    const onFail = ({ ask, message }: { ask?: string; message: string }) => {
      const who = settle(ask);
      if (ask && !who) return; // Another window asked, and it is told there.
      if (who) who.failed(message);
      if (!who?.quiet) say.current(message);
    };
    channel.on(EVENT.STATE, onState);
    channel.on(EVENT.JOURNEY, onJourney);
    channel.on(EVENT.PRINTS, onPrints);
    channel.on(EVENT.ONLINE, onOnline);
    channel.on(EVENT.PROJECT, onProject);
    channel.on(EVENT.ERROR, onFail);
    channel.emit(EVENT.LOAD);
    // The dev server can still be starting, so ask again a few times before giving up.
    let tries = 0;
    const knock = setInterval(() => {
      setSnap((s) => {
        if (s || ++tries > 12) clearInterval(knock);
        else if (!unsaved().open) setProblem(STOPPED);
        else if (tries === 12) setProblem('The addon’s dev server part isn’t answering. Stop Storybook and start it again.');
        else channel.emit(EVENT.LOAD);
        return s;
      });
    }, 1500);
    return () => {
      clearInterval(knock);
      unwatch();
      channel.off(EVENT.STATE, onState);
      channel.off(EVENT.JOURNEY, onJourney);
      channel.off(EVENT.PRINTS, onPrints);
      channel.off(EVENT.ONLINE, onOnline);
      channel.off(EVENT.PROJECT, onProject);
      channel.off(EVENT.ERROR, onFail);
    };
  }, []);

  // Edits show at once, so say it when they don't reach the disk.
  const stuck = waiting.edits.length > 0;
  useEffect(() => {
    if (!stuck) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, [stuck]);
  useEffect(() => { if (!waiting.open) for (const [id, who] of asked.current) { asked.current.delete(id); if (!who.quiet) say.current(STOPPED); who.failed(STOPPED); } }, [waiting.open]);

  const ask = useCallback((event: string, payload: object, quiet = false) => new Promise<Answer>((done, failed) => {
    if (!unsaved().open) { if (!quiet) say.current(STOPPED); return failed(STOPPED); }
    const id = newId() + newId();
    asked.current.set(id, { done, failed, quiet });
    addons.getChannel().emit(event, { ask: id, ...payload });
  }), []);

  const journeys = useMemo(() => overlay(snap?.journeys ?? {}, waiting), [snap, waiting]);
  const latest = useRef(journeys);
  latest.current = journeys;

  const nudged = useRef<{ at: number; step?: Step }>({ at: 0 });
  /** Changes a journey now, tells the server, and remembers how to undo it. */
  const edit = useCallback((slug: string, patch: Patch, { undoable = true, join = false, fit = false } = {}) => {
    const before = latest.current[slug];
    if (BUILT || !before) return;
    const step = stepOf(before, patch);
    if (isEmptyPatch(step.was)) return;
    latest.current = { ...latest.current, [slug]: applyPatch(before, patch) };
    save(slug, step, patch, fit);
    // Pressing an arrow key ten times is one step back, not ten.
    const back = past[slug]?.back ?? [], last = join && Date.now() - nudged.current.at < 1000 && nudged.current.step === back.at(-1) ? back.at(-1) : undefined;
    const one = last ? joined(last, step) : step;
    if (join) nudged.current = { at: Date.now(), step: one };
    if (undoable) remember(slug, { back: [...(last ? back.slice(0, -1) : back.slice(-99)), one], forward: [] });
  }, []);

  /** Goes one step back or forward, past the steps that have nothing left to change. Says which screens came back or changed, which ones stay, or that nothing could be done. */
  const travel = useCallback((slug: string, way: 'back' | 'forward'): { screens: string[]; kept: string[]; stuck: boolean } | undefined => {
    const before = latest.current[slug];
    for (let mine = past[slug], step; !BUILT && before && (step = mine?.[way].at(-1)); mine = past[slug]) {
      const { patch, kept, lost } = way === 'back' ? replay(before, step.is, step.was) : replay(before, step.was, step.is), rest = mine[way].slice(0, -1);
      remember(slug, way === 'back' ? { back: rest, forward: [...mine.forward, step] } : { back: [...mine.back, step], forward: rest });
      const stuck = isEmptyPatch(patch);
      if (stuck && !lost && !kept.length) continue;
      if (!stuck) { latest.current = { ...latest.current, [slug]: applyPatch(before, patch) }; save(slug, stepOf(before, patch), patch); }
      return { screens: Object.entries(patch.screens ?? {}).flatMap(([id, s]) => (s ? [id] : [])), kept, stuck };
    }
  }, []);

  return {
    ready: !!snap, problem,
    /** Why the last edits aren't saved yet, once that takes longer than it should. */
    unsaved: !stuck ? undefined : !waiting.open ? (waiting.back ? 'back' as const : 'stopped' as const) : slow ? 'slow' as const : undefined,
    readOnly: BUILT, reviewing: undefined as Reviewing | undefined, journeys, broken: snap?.broken ?? {}, prints: snap?.prints ?? {}, user: name || (LOCAL ? snap?.user ?? '' : ''), online: snap?.online, project: snap?.project,
    edit,
    /** For a colleague who opens this Storybook over the network: the git name on this computer isn't theirs. */
    sign: (text: string) => { const n = text.trim().slice(0, 120); setName(n); try { localStorage.setItem(NAME, n); } catch { /* private window */ } },
    undo: (slug: string) => travel(slug, 'back'),
    redo: (slug: string) => travel(slug, 'forward'),
    canUndo: (slug: string) => !!steps[slug]?.back.length,
    canRedo: (slug: string) => !!steps[slug]?.forward.length,
    create: (name: string, size: Size) => ask(EVENT.CREATE, { name, size }),
    remove: (slug: string) => ask(EVENT.REMOVE, { slug }),
    restore: (slug: string) => ask(EVENT.RESTORE, { slug }),
    approve: (slug: string, by: string) => ask(EVENT.APPROVE, { slug, by }),
    setOnline: (online: string) => ask(EVENT.SET_ONLINE, { online }, true),
    /** The id of this project, made now if it has none. */
    needProject: () => ask(EVENT.NEED_PROJECT, {}, true),
    withdraw: (slug: string, by: string) => ask(EVENT.WITHDRAW, { slug, by }),
  };
}
export type Journeys = ReturnType<typeof useJourneys>;

/** Every story in this Storybook, kept up to date while people add and rename them. */
export function useStories(): { stories: Stories; loaded: boolean; unread?: string[] } {
  const state = useStorybookState() as any, wrong = state.indexError && String(state.indexError.message ?? state.indexError);
  const entries = state.internal_index?.entries as Record<string, any> | undefined;
  return useMemo(() => ({
    loaded: !!entries,
    /** The files that keep Storybook from reading its stories. They may not be known. */
    unread: wrong ? unreadable(wrong) : undefined,
    // Without a prototype, so that a story called "constructor" that is gone isn't found on every object.
    stories: Object.assign(Object.create(null) as Stories, Object.fromEntries(Object.values(entries ?? {})
      .filter((e) => e.type === 'story' && e.subtype !== 'test')
      .map(({ id, title, name, importPath, tags }) => [id, { id, title, name, importPath, tags }]))),
  }), [entries, wrong]);
}
