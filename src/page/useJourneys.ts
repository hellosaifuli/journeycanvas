/** Everything the page knows about journeys, and the only way it changes them. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addons, useStorybookState } from 'storybook/manager-api';
import { applyPatch, isEmptyPatch, newId, replay, stepOf } from '../journey';
import type { Journey, Patch, Prints, Size, Step, Stories } from '../journey';
import { EVENT, STATIC_FILE } from '../protocol';
import type { JourneyMessage, Snapshot } from '../protocol';
import { LOCAL } from './where';

/** A built Storybook has no dev server behind it, so journeys can be viewed and played but not changed. */
const BUILT = (globalThis as any).CONFIG_TYPE === 'PRODUCTION';

type Answer = { slug: string; journey: Journey | null; online?: string; project?: string };
type Asked = { done: (a: Answer) => void; failed: (message: string) => void; quiet?: boolean };

const NAME = 'journey-canvas/name';

/** Storybook 10 turns date text into Date objects on the way here. This turns them back. */
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

interface Past { back: Step[]; forward: Step[] }
/** What can be undone in each journey, for as long as the window is open. Looking at a story closes the page, and that shouldn't end it. */
let past: Record<string, Past> = {};
export const forgetSteps = () => { past = {}; };

export function useJourneys(onError: (message: string) => void) {
  const [snap, setSnap] = useState<Snapshot>();
  const [problem, setProblem] = useState<string>();
  const [name, setName] = useState(() => { try { return (!LOCAL && localStorage.getItem(NAME)) || ''; } catch { return ''; } });
  /** Edits that the server hasn't confirmed. They are shown at once and laid over whatever it sends. */
  const [waiting, setWaiting] = useState<{ ask: string; slug: string; patch: Patch }[]>([]);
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
    const channel = addons.getChannel();
    const settle = (ask?: string) => {
      if (!ask) return undefined;
      setWaiting((w) => (w.some((p) => p.ask === ask) ? w.filter((p) => p.ask !== ask) : w));
      const who = asked.current.get(ask);
      asked.current.delete(ask);
      return who;
    };
    const onState = (s: Snapshot) => { setSnap(plain(s)); setProblem(undefined); };
    const onJourney = (raw: JourneyMessage) => {
      const m = plain(raw);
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
    const again = setInterval(() => {
      setSnap((s) => {
        if (s || ++tries > 12) clearInterval(again);
        else if (tries === 12) setProblem('The addon’s dev server part isn’t answering. Stop Storybook and start it again.');
        else channel.emit(EVENT.LOAD);
        return s;
      });
    }, 1500);
    return () => {
      clearInterval(again);
      channel.off(EVENT.STATE, onState);
      channel.off(EVENT.JOURNEY, onJourney);
      channel.off(EVENT.PRINTS, onPrints);
      channel.off(EVENT.ONLINE, onOnline);
      channel.off(EVENT.PROJECT, onProject);
      channel.off(EVENT.ERROR, onFail);
    };
  }, []);

  // Edits show at once, so say it when they don't reach the disk.
  const stuck = waiting.length > 0;
  useEffect(() => {
    if (!stuck) return;
    const t = setTimeout(() => say.current('Your last changes aren’t saved. Check that Storybook is still running in the terminal.'), 8000);
    return () => clearTimeout(t);
  }, [stuck]);

  const ask = useCallback((event: string, payload: object, quiet = false) => new Promise<Answer>((done, failed) => {
    const id = newId() + newId();
    asked.current.set(id, { done, failed, quiet });
    addons.getChannel().emit(event, { ask: id, ...payload });
  }), []);

  const journeys = useMemo(() => {
    if (!snap || !waiting.length) return snap?.journeys ?? {};
    const all = { ...snap.journeys };
    for (const { slug, patch } of waiting) if (all[slug]) try { all[slug] = applyPatch(all[slug], patch); } catch { /* the server will answer with the reason */ }
    return all;
  }, [snap, waiting]);
  const latest = useRef(journeys);
  latest.current = journeys;

  const send = useCallback((slug: string, patch: Patch) => {
    const id = newId() + newId();
    setWaiting((w) => [...w, { ask: id, slug, patch }]);
    addons.getChannel().emit(EVENT.PATCH, { ask: id, slug, patch });
  }, []);

  /** Changes a journey now, tells the server, and remembers how to undo it. */
  const edit = useCallback((slug: string, patch: Patch, { undoable = true } = {}) => {
    const before = latest.current[slug];
    if (BUILT || !before) return;
    const step = stepOf(before, patch);
    if (isEmptyPatch(step.was)) return;
    latest.current = { ...latest.current, [slug]: applyPatch(before, patch) };
    send(slug, patch);
    if (undoable) remember(slug, { back: [...(past[slug]?.back ?? []).slice(-99), step], forward: [] });
  }, [send]);

  /** Goes one step back or forward, past the steps that have nothing left to change. Says which screens stay, or that nothing could be done. */
  const travel = useCallback((slug: string, way: 'back' | 'forward'): { kept: string[]; stuck: boolean } | undefined => {
    const before = latest.current[slug];
    for (let mine = past[slug], step; !BUILT && before && (step = mine?.[way].at(-1)); mine = past[slug]) {
      const { patch, kept, lost } = way === 'back' ? replay(before, step.is, step.was) : replay(before, step.was, step.is), rest = mine[way].slice(0, -1);
      remember(slug, way === 'back' ? { back: rest, forward: [...mine.forward, step] } : { back: [...mine.back, step], forward: rest });
      const stuck = isEmptyPatch(patch);
      if (stuck && !lost && !kept.length) continue;
      if (!stuck) { latest.current = { ...latest.current, [slug]: applyPatch(before, patch) }; send(slug, patch); }
      return { kept, stuck };
    }
  }, [send]);

  return {
    ready: !!snap, problem, readOnly: BUILT, journeys, broken: snap?.broken ?? {}, prints: snap?.prints ?? {}, user: name || (LOCAL ? snap?.user ?? '' : ''), online: snap?.online, project: snap?.project,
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
export function useStories(): { stories: Stories; loaded: boolean } {
  const state = useStorybookState() as any;
  const entries = state.internal_index?.entries as Record<string, any> | undefined;
  return useMemo(() => ({
    loaded: !!entries,
    // Without a prototype, so that a story called "constructor" that is gone isn't found on every object.
    stories: Object.assign(Object.create(null) as Stories, Object.fromEntries(Object.values(entries ?? {})
      .filter((e) => e.type === 'story' && e.subtype !== 'test')
      .map(({ id, title, name, importPath }) => [id, { id, title, name, importPath }]))),
  }), [entries]);
}
