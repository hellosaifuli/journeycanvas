/** Who else is on the canvas: teammates who have the same Storybook open, and AI agents at work. Each gets a named pointer. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { addons } from 'storybook/manager-api';
import { SIZES, holderOf, newId, sizeOf } from '../journey';
import type { Journey } from '../journey';
import { AGENT_SEEN, EVENT } from '../protocol';
import type { AgentNote, Pointer } from '../protocol';
import { boxOf } from './geometry';
import type { Point } from './geometry';

/** This window. Two windows of one person are two pointers, as in any design tool. */
const ME = newId() + newId();
/** A page that closed without a goodbye, for example when a laptop sleeps, is forgotten after this long. */
const QUIET = 12_000, EVERY = 50;

const COLORS = ['#7a45e5', '#c2307a', '#11744b', '#b8420a', '#0b62c4', '#8a5a00'];
const colorOf = (name: string) => COLORS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];

export function useOthers(slug: string | undefined, name: string, off: boolean) {
  const [people, setPeople] = useState<Record<string, Pointer & { seen: number }>>({});
  const [agents, setAgents] = useState<AgentNote[]>([]);
  const mine = useRef({ slug, name, alone: true, last: 0, timer: 0, at: undefined as Point | undefined });
  mine.current.slug = slug;
  mine.current.name = name;
  mine.current.alone = !Object.keys(people).length;

  const say = useCallback((more: Partial<Pointer> = {}) => {
    const { slug, name, at } = mine.current;
    addons.getChannel().emit(EVENT.POINTER, { id: ME, name, slug, at, ...more } satisfies Pointer);
  }, []);

  useEffect(() => {
    if (off) return;
    const channel = addons.getChannel();
    const onPointer = (p: Pointer) => {
      if (p.id === ME) return;
      if (p.hello) say();
      setPeople(({ [p.id]: _, ...rest }) => (p.gone ? rest : { ...rest, [p.id]: { ...p, seen: Date.now() } }));
    };
    const onAgents = (m: { agents: AgentNote[] }) => setAgents(m.agents);
    const bye = () => say({ gone: true });
    // A window behind another tab leaves the canvas, and is back when somebody looks at it again.
    const look = () => (document.hidden ? bye() : say({ hello: true }));
    channel.on(EVENT.POINTERS, onPointer);
    channel.on(EVENT.AGENTS, onAgents);
    window.addEventListener('pagehide', bye);
    document.addEventListener('visibilitychange', look);
    const tidy = setInterval(() => {
      setPeople((all) => { const left = Object.entries(all).filter(([, p]) => Date.now() - p.seen < QUIET); return left.length === Object.keys(all).length ? all : Object.fromEntries(left); });
      setAgents((all) => { const left = all.filter((a) => Date.now() - a.at < AGENT_SEEN); return left.length === all.length ? all : left; });
      // Also when nobody else seems to be here: after a computer slept, this is how two windows find each other again.
      if (!document.hidden) say();
    }, 4000);
    return () => { bye(); clearInterval(tidy); clearTimeout(mine.current.timer); channel.off(EVENT.POINTERS, onPointer); channel.off(EVENT.AGENTS, onAgents); window.removeEventListener('pagehide', bye); document.removeEventListener('visibilitychange', look); };
  }, [off]);
  // Also when the name is known, and when another journey opens.
  useEffect(() => { mine.current.at = undefined; if (!off && slug) say({ hello: true }); }, [off, slug, name]);

  /** Tells the others where this mouse is, at most twenty times a second, and not at all when nobody else is here. */
  const point = useCallback((at?: Point) => {
    const m = mine.current;
    if (off || (!at && !m.at)) return;
    m.at = at && { x: Math.round(at.x), y: Math.round(at.y) };
    if (m.alone || m.timer) return;
    m.timer = window.setTimeout(() => { m.timer = 0; m.last = Date.now(); say(); }, Math.max(0, EVERY - (Date.now() - m.last)));
  }, [off]);

  return { people, agents, point };
}
export type Others = ReturnType<typeof useOthers>;

interface Mark { key: string; name: string; at: Point; agent: boolean }

export function Pointers({ others, slug, journey }: { others: Others; slug: string; journey: Journey }) {
  const marks = useMemo(() => {
    const list: Mark[] = Object.values(others.people).flatMap((p) => (p.slug === slug && p.at ? [{ key: p.id, name: p.name || 'Guest', at: p.at, agent: false }] : []));
    /** An agent stands at the pin it works on, or beside the middle of the screen it changed. */
    const place = (key: string, name: string, screen?: string, comment?: string) => {
      const c = journey.comments.find((o) => o.id === comment), s = journey.screens.find((o) => o.id === (c?.screen ?? screen));
      if (!s) return;
      const b = boxOf(journey, s), near = list.filter((m) => m.agent && m.key !== key).length * 26;
      list.push({ key, name, agent: true, at: c ? { x: b.x + c.x * b.width + 16, y: b.y + Math.min(1, c.y + (c.scroll ?? 0) / SIZES[sizeOf(journey, s)].height) * b.height + 6 + near } : { x: b.x + b.width * 0.55, y: b.y + b.height * 0.4 + near } });
    };
    for (const a of others.agents) if (a.slug === slug) place(a.id, a.name, a.screen, a.comment);
    // An agent can think about one comment for longer than its note lasts.
    for (const c of journey.comments) { const holder = holderOf(c); if (holder && !list.some((m) => m.agent && m.name === holder.by)) place(c.id, holder.by, c.screen, c.id); }
    return list;
  }, [others.people, others.agents, slug, journey]);
  return (
    <>
      {marks.map((m) => (
        <span key={m.key} className="jc-pointer" data-agent={m.agent || undefined} aria-hidden="true" style={{ translate: `${m.at.x}px ${m.at.y}px`, '--c': colorOf(m.name) } as CSSProperties}>
          <svg width="16" height="18" viewBox="0 0 16 18"><path d="M1.5 1.5l12.6 6.3-5.6 1.7-2.9 5.6z" /></svg><b>{m.name}</b>
        </span>
      ))}
    </>
  );
}
