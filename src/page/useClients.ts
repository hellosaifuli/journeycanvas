/**
 * Brings what clients say on a link into the journey in Storybook, and takes the team's answers back. Only for the Team plan, and only while somebody is signed in.
 * It writes into the journey file, where everybody finds it, also the AI agents. When the server can't be reached it stays quiet and tries again later.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Journey, Patch } from '../journey';
import { isOpen, linkOf } from '../share/api';
import type { Feedback } from '../share/api';
import * as client from '../share/client';
import { approvedBy, merge, unsent } from '../share/clients';
import type { Approved } from '../share/clients';

const EVERY = 60_000, LOOK = 5 * EVERY, AGAIN = 5000, SOON = 1200;
/** Opened again here, and not on the server yet. Outside the page, because looking at a story closes that. */
const opened = new Set<string>();

interface Given { slug?: string; journey?: Journey; project?: string; readOnly: boolean; edit: (slug: string, patch: Patch, how: { undoable: boolean; fit: boolean }) => void }

export function useClients({ slug, journey, project, readOnly, edit }: Given): { approvals: Approved[]; edited: (patch: Patch) => void } {
  const [approvals, setApprovals] = useState<Approved[]>([]);
  const now = useRef(journey), tell = useRef<() => void>(undefined);
  now.current = journey;
  const on = isOpen() && !readOnly && !!journey;

  useEffect(() => {
    // Without an id the project never had a link, so there is nobody to ask about.
    if (!on || !slug || !project) return;
    const stop = new AbortController(), { signal } = stop;
    let link: string | undefined, looked = 0, last: Feedback | undefined, sent = '', busy = false, more = false, ran = 0, timer = 0;
    const show = (next: Approved[]) => setApprovals((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    const leave = () => { link = last = undefined; show([]); };

    const look = async () => {
      looked = Date.now();
      const [who, links] = await Promise.all([client.me(signal), client.shares(signal)]), id = who.team.paid ? linkOf(links, project, slug)?.id : undefined;
      if (id !== link) leave();
      link = id;
    };
    const go = async () => {
      if (signal.aborted) return;
      if (busy) { more = true; return; }
      if (!client.signedIn()) return leave();
      busy = true; ran = Date.now();
      try {
        if (Date.now() - looked > LOOK) await look();
        if (!link) return;
        for (const id of opened) {
          const c = now.current?.comments.find((o) => o.id === id);
          if (!c) continue;
          // It may have been resolved once more meanwhile.
          if (!c.done) try { last = await client.turn(link, id, false, signal); } catch (e) { if ((e as client.Refused).error !== 'not_found') throw e; }
          opened.delete(id);
        }
        const before = last ?? await client.sync(link, [], signal), mine = unsent(now.current!, before);
        const said = last || mine.length ? await client.sync(link, mine, signal) : before;
        last = said; sent = JSON.stringify(mine);
        if (signal.aborted || !now.current) return;
        const patch = merge(now.current, said, { before, sent: mine, opened });
        if (patch.comments) edit(slug, patch, { undoable: false, fit: true });
        show(approvedBy(said));
      } catch (e) {
        const { error } = e as client.Refused;
        if (signal.aborted) return;
        if (error === 'gone') looked = 0;
        if (error === 'gone' || error === 'not_paid' || error === 'signed_out') leave();
      } finally {
        busy = false;
        if (more) { more = false; soon(0); }
      }
    };
    const soon = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => void go(), ms); };
    const seen = () => { if (document.visibilityState !== 'visible') return; if (!link && Date.now() - looked > EVERY / 2) looked = 0; soon(Math.max(0, AGAIN - (Date.now() - ran))); };
    // Each answer changes the journey too. Only what the server hasn't heard sends another, and what it didn't take isn't sent over and over.
    tell.current = () => { if (!link || !last || !now.current) return; const mine = JSON.stringify(unsent(now.current, last)); if ([...opened].some((id) => now.current!.comments.some((c) => c.id === id)) || (mine !== '[]' && mine !== sent)) soon(SOON); };
    const unwatch = client.watch(() => { looked = 0; soon(0); });
    const clock = setInterval(() => { if (document.visibilityState === 'visible') void go(); }, EVERY);
    window.addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);
    void go();
    return () => {
      stop.abort(); clearTimeout(timer); clearInterval(clock); unwatch();
      tell.current = undefined;
      window.removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
      setApprovals([]);
    };
  }, [on, slug, project]);
  useEffect(() => { tell.current?.(); }, [journey]);

  /** Call this with what a person is about to change. Opening a comment again can't be seen in the file: on an older git branch it's open too. */
  const edited = useCallback((patch: Patch) => {
    if (!isOpen()) return;
    for (const [id, next] of Object.entries(patch.comments ?? {})) if (next?.link) {
      if (next.done) opened.delete(id); else if (now.current?.comments.find((c) => c.id === id)?.done) opened.add(id);
    }
  }, []);
  return { approvals, edited };
}
