/** The pins of the comments on one screen. They stay with what they are about while the page under them scrolls. */
import { useEffect, useReducer, useRef } from 'react';
import type { CSSProperties } from 'react';
import { SIZES, holderOf, sizeOf } from '../journey';
import type { Comment, Journey, Screen } from '../journey';
import type { Pin } from './Canvas';
import { scrollTo, scrolled, scrollersOf } from './scroll';

const MOVED = 'jc-scrolled', told = new WeakSet<Document>();
/** Lets the pins over a frame know when something in its page scrolls. */
export function tellPins(frame: HTMLIFrameElement | null) {
  let doc: Document | null | undefined;
  try { doc = frame?.contentDocument; } catch { /* another address */ }
  if (!doc) return;
  const tell = () => frame!.dispatchEvent(new Event(MOVED, { bubbles: true }));
  if (!told.has(doc)) { told.add(doc); doc.addEventListener('scroll', tell, { capture: true, passive: true }); }
  tell();
}

interface Props { journey: Journey; screen: Screen; active?: string; draft?: Pin; /** Scroll back when another comment is opened: a card on the canvas shows the top of its page. */ back?: boolean; onComment: (id: string) => void }

export function Pins({ journey: j, screen: s, active, draft, back, onComment }: Props) {
  const all = j.comments.flatMap((c, i) => (c.screen === s.id && !c.done ? [{ c, n: i + 1 }] : [])), box = useRef<HTMLElement | null>(null);
  const [, moved] = useReducer((n: number) => n + 1, 0), some = all.length > 0 || !!draft, height = SIZES[sizeOf(j, s)].height;
  const page = () => { try { return box.current?.querySelector('iframe')?.contentDocument ?? undefined; } catch { return undefined; } };
  const hold = (el: HTMLElement | null) => { if (el) box.current = el.parentElement; };
  useEffect(() => {
    const el = box.current;
    if (!some || !el) return;
    moved();
    el.addEventListener(MOVED, moved);
    return () => el.removeEventListener(MOVED, moved);
  }, [some]);

  /** Where a pin is now, from 0 to 1, or beyond that when its place is scrolled away. */
  const topOf = (p: Pin) => { const doc = page(); return p.y + ((p.scroll ?? 0) - (doc ? scrolled(scrollersOf(doc, p)) : 0)) / height; };
  const away = (y: number) => (y > 1 ? 'down' : y < 0 ? 'up' : undefined);

  // Opening a comment shows its place. The page may still be on its way, and what is in it too.
  const now: Pin | undefined = draft ?? all.find(({ c }) => c.id === active)?.c;
  useEffect(() => {
    let timer = 0, undo: (() => void) | undefined;
    if (now) {
      const from = Date.now();
      let there = 0;
      const look = () => {
        const doc = page();
        if (doc?.getElementById('storybook-root')?.childElementCount) {
          there ||= Date.now();
          if (!away(topOf(now)) || (undo = scrollTo(scrollersOf(doc, now), now.scroll ?? 0, Date.now() - there > 2000))) return;
        }
        if (there || Date.now() - from < 20_000) timer = window.setTimeout(look, 100);
      };
      look();
    }
    return () => { clearTimeout(timer); if (back) undo?.(); };
  }, [now && `${now.x} ${now.y} ${now.scroll}`]);

  const at = (p: Pin) => { const y = topOf(p), off = away(y); return { 'data-off': off, style: { left: `${p.x * 100}%`, top: `${Math.min(1, Math.max(0, y)) * 100}%` } as CSSProperties }; };
  const says = (c: Comment) => { const y = away(topOf(c)); return `${c.by}: ${c.text}${y ? ` (further ${y})` : ''}`; };
  return (
    <>
      {all.map(({ c, n }) => <button key={c.id} ref={hold} type="button" className="jc-pin" data-on={c.id === active || undefined} data-busy={holderOf(c) ? true : undefined} {...at(c)} aria-label={`Comment by ${says(c)}`} title={says(c)} onClick={() => { const doc = page(); if (doc && c.id === active && away(topOf(c))) scrollTo(scrollersOf(doc, c), c.scroll ?? 0, true); onComment(c.id); }}>{n}</button>)}
      {draft && <span ref={hold} className="jc-pin jc-pin-new" {...at(draft)} />}
    </>
  );
}
