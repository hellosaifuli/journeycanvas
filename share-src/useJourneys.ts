/** Stands in for the addon's useJourneys: the journey from the file, which can't be changed, with the comments and approvals from the server laid over it. */
import { useMemo, useRef } from 'react';
import type { Comment } from 'addon/journey';
import { useJourneys as useBuilt } from 'addon/page/useJourneys';
import type { Reviewing } from 'addon/page/useJourneys';
import type { Remark } from 'addon/share/api';
import { Trouble, approve, comment, now, remove, reply, sign, turn, unapprove, useServer } from './server';

export { useStories } from 'addon/page/useJourneys';
export type { Journeys } from 'addon/page/useJourneys';

/** Whoever isn't in the team only typed a name, so the others see "Client" with it. */
const outside = (o: { team: boolean; mine: boolean }) => !o.team && !o.mine;
const asComment = ({ id, screen, x, y, scroll, text, by, at, done, replies, ...c }: Remark): Comment => ({
  id, screen, x, y, scroll, text, by, at, done, client: outside(c) || undefined,
  replies: replies.map((r) => ({ text: r.text, by: r.by, at: r.at, agent: r.agent || undefined, client: (!r.agent && outside(r)) || undefined })),
});

const SAYS: Partial<Record<Trouble['why'], string>> = { offline: 'You’re offline. Check your connection, then try again.', down: 'That didn’t work. Try again in a minute.' };

export function useJourneys(onError: (message: string) => void) {
  const built = useBuilt(onError), { feedback, me, version, newer } = useServer(), say = useRef(onError);
  say.current = onError;

  const journeys = useMemo(() => {
    const said = (feedback?.comments ?? []).map(asComment), ids = new Set(said.map((c) => c.id));
    return Object.fromEntries(Object.entries(built.journeys).map(([slug, j]) => [slug, { ...j, comments: [...j.comments.filter((c) => !ids.has(c.id)), ...said] }]));
  }, [built.journeys, feedback]);

  const reviewing = useMemo<Reviewing>(() => {
    const all = new Map(feedback?.comments.map((c) => [c.id, c]));
    /** Says what went wrong, except where the page shows it already: the password, or the newer version. */
    const tell = async <T,>(work: Promise<T>) => {
      try { return await work; } catch (e) {
        const t = e instanceof Trouble ? e : new Trouble('down');
        if (!now().locked && t.code !== 'changed') say.current(t.code ? t.says ?? SAYS.down! : SAYS[t.why] ?? SAYS.down!);
        throw e;
      }
    };
    return {
      of: ({ id }) => {
        // The ones in the file were written in Storybook, and stay as they are.
        const c = all.get(id);
        return c ? { reply: true, resolve: me?.team || c.mine, remove: c.mine, on: c.version === version ? undefined : `Version ${c.version}` } : {};
      },
      send: async ({ comments = {} }) => {
        for (const [id, c] of Object.entries(comments)) {
          const was = all.get(id);
          if (!c) await tell(remove(id));
          else if (!was) return (await tell(comment(c))).comment;
          else if ((c.replies?.length ?? 0) > was.replies.length) await tell(reply(id, c.replies!.at(-1)!.text));
          else if (!c.done !== !was.done) await tell(turn(id, !!c.done));
        }
      },
      approvals: (feedback?.approvals ?? []).filter((a) => a.version === version).map((a) => ({ id: `${a.name} ${a.at}`, by: a.name, at: a.at, client: outside(a), mine: a.mine })),
      approve: () => tell(approve()),
      withdraw: () => tell(unapprove()),
      newer: newer ? () => location.reload() : undefined,
    };
  }, [feedback, me, version, newer]);

  return { ...built, journeys, user: me?.name ?? '', sign, reviewing };
}
