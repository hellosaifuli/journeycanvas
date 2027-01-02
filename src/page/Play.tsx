/** Walks through a journey one screen at a time, on the real, working screens. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useStorybookApi } from 'storybook/manager-api';
import { ArrowLeftIcon, CommentIcon } from './icons';
import { SIZES, exitsOf, screenName, sizeOf, startOf, stateOf } from '../journey';
import type { Journey, Link, Stories } from '../journey';
import { Button, Popover, typing, useKeys } from './bits';
import { calm } from './calm';
import { globalsOf } from './entry';
import { listen } from './inside';
import type { Player } from './inside';
import { colorsOf } from './look';
import { storyUrl } from './Live';
import { Pins, tellPins } from './Pins';
import { pressFor, scrollAt } from './scroll';
import type { Pin } from './Canvas';

interface Props {
  journey: Journey;
  stories: Stories;
  at?: string;
  readOnly: boolean;
  mayComment: boolean;
  commenting: boolean;
  activeComment?: string;
  draftPin?: Pin;
  onAt: (screen: string) => void;
  onClose: () => void;
  onCommenting: (on: boolean) => void;
  onPin: (p: Pin) => void;
  onComment: (id: string) => void;
  onReview: () => void;
}

/** The page in a frame. Another address keeps it to itself, and then only the buttons below the screen work. */
const pageOf = (frame: HTMLIFrameElement | null) => { try { const doc = frame?.contentDocument; return doc && doc.URL !== 'about:blank' ? doc : undefined; } catch { return undefined; } };
/** Whether there is something to see: the story, or what Storybook says when it can't show it. */
const isDrawn = (doc: Document) => !!doc.getElementById('storybook-root')?.childElementCount || !!doc.body?.matches('.sb-show-errordisplay, .sb-show-nopreview') || (doc.readyState === 'complete' && !doc.getElementById('storybook-root'));

export function Play({ journey: j, stories, at, readOnly, mayComment, commenting, activeComment, draftPin, onAt, onClose, onCommenting, onPin, onComment, onReview }: Props) {
  const start = startOf(j);
  const screen = j.screens.find((s) => s.id === at) ?? start;
  const [trail, setTrail] = useState<string[]>(() => (screen ? [screen.id] : []));
  const stage = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null), root = useRef<HTMLDivElement>(null), path = useRef<HTMLOListElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [drawn, setDrawn] = useState<{ id: string; doc?: Document }>();
  const [said, setSaid] = useState<{ text: string; n: number }>();
  const [choice, setChoice] = useState<{ says: string; links: Link[]; x: number; y: number }>();
  const gone = !!screen?.story && !stories[screen.story], bare = !!screen?.missing || gone, ready = bare || drawn?.id === screen?.id;

  // The screen you come from stays until the next one is drawn, so there is no empty card in between.
  const [step, setStep] = useState<{ now?: string; was?: string }>({ now: screen?.id });
  if (step.now !== screen?.id) {
    const seen = drawn?.id === step.now || !j.screens.find((s) => s.id === step.now)?.story ? step.now : step.was;
    setStep({ now: screen?.id, was: seen === screen?.id ? undefined : seen });
    setDrawn(seen === screen?.id && seen ? { id: seen } : undefined);
    setSaid(undefined);
    setChoice(undefined);
  }
  useEffect(() => { if (!step.was) return; const t = setTimeout(() => setStep(({ now }) => ({ now })), ready ? 320 : 1200); return () => clearTimeout(t); }, [step.was, ready]);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom({ width: e.contentRect.width, height: e.contentRect.height }));
    watch.observe(stage.current!);
    root.current?.focus({ preventScroll: true });
    return () => watch.disconnect();
  }, []);
  // Follow the address when somebody uses the browser's back button.
  useEffect(() => { if (screen && trail.at(-1) !== screen.id) setTrail((t) => (t.includes(screen.id) ? t.slice(0, t.lastIndexOf(screen.id) + 1) : [...t, screen.id])); }, [screen?.id]);
  // The screen you are on always shows in the trail. The oldest ones give way, whole names at a time.
  useLayoutEffect(() => { for (const li of path.current?.children ?? []) li.toggleAttribute('data-cut', (li as HTMLElement).offsetLeft < 0); });

  const land = (t: string[]) => { onCommenting(false); setTrail(t); onAt(t.at(-1)!); root.current?.focus({ preventScroll: true }); };
  const go = (id: string) => land([...trail, id]);
  const back = () => { if (trail.length > 1) land(trail.slice(0, -1)); };
  const again = () => { if (start) land([start.id]); };
  const exits = screen ? exitsOf(j, screen.id) : [];
  const colors = useMemo(() => colorsOf(j), [j]);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };
  const size = screen ? SIZES[sizeOf(j, screen)] : SIZES.desktop;
  const fit = (s: { width: number; height: number }) => Math.min(1, room.width / s.width || 1, room.height / s.height || 1), scale = fit(size);

  const act = (key: string) => {
    if (key === 'Escape') { if (commenting) onCommenting(false); else onClose(); }
    else if (key === 'ArrowLeft' || key === 'Backspace') back();
    else if (key === 'ArrowRight') { if (exits.length === 1) go(exits[0].to); }
    else if (key === 'c' && mayComment) onCommenting(!commenting);
    else if (/^[1-9]$/.test(key)) { const l = exits[Number(key) - 1]; if (l) go(l.to); }
    else return false;
    return true;
  };

  /** Why nothing happened. A line can still wait for its button, but not one to a state: nobody presses something to get to "Cart, loading". */
  const advice = (says: string) => {
    const ways = readOnly ? [] : exits.filter((l) => l.label || !stateOf({ name: name(l.to) })), open = ways.filter((l) => !l.label);
    if (!open.length) return `${says} isn’t connected`;
    if (open.length < ways.length) return `${says} isn’t on an arrow yet`;
    return `On the canvas, pick ${open.length > 1 ? 'which button leads where' : `the button that leads to ${name(open[0].to)}`}`;
  };
  /* Pressing a real button moves on when it is the one on a line. */
  const pin = (x: number, y: number) => onPin({ screen: screen!.id, x, y, scroll: scrollAt(frame.current?.contentDocument, x, y) });
  const inside: Player & { commenting: boolean; pin: typeof pin } = {
    exits, nameOf: (l) => name(l.to), commenting, pin, onKey: act, onLeave: () => root.current?.focus({ preventScroll: true }),
    onPress: (links, says, el) => {
      if (new Set(links.map((l) => l.to)).size === 1) return go(links[0].to);
      const f = frame.current!.getBoundingClientRect(), r = root.current!.getBoundingClientRect(), b = el.getBoundingClientRect();
      setSaid(undefined);
      setChoice({ says, links, x: f.left - r.left + b.left * scale, y: f.top - r.top + b.bottom * scale + 6 });
    },
    onNothing: (says) => setSaid({ text: advice(says || 'This'), n: (said?.n ?? 0) + 1 }),
  };
  const latest = useRef(inside);
  latest.current = inside;
  const wired = useRef(new WeakSet<Document>()), loaded = useRef(0);
  const wire = () => {
    const doc = pageOf(frame.current);
    if (!doc || wired.current.has(doc)) return doc;
    wired.current.add(doc);
    tellPins(frame.current);
    pressFor(doc, () => (latest.current.commenting ? latest.current.pin : undefined));
    listen(doc, () => latest.current);
    doc.addEventListener('pointerdown', () => setChoice(undefined), true);
    setDrawn((d) => (d?.id === screen!.id ? { ...d, doc } : d));
    return doc;
  };
  // The load event comes before a story is drawn, or seconds later when a picture is slow. So this looks for itself.
  useEffect(() => {
    if (bare) return;
    let since = 0;
    loaded.current = 0;
    const look = setInterval(() => {
      const doc = wire(), late = loaded.current && Date.now() - loaded.current;
      if (doc ? !isDrawn(doc) && late < 500 : !late) return;
      since ||= Date.now();
      // A theme is often set right after the story is drawn.
      if (Date.now() - since < 25) return;
      clearInterval(look);
      setDrawn({ id: screen!.id, doc });
    }, 25);
    return () => clearInterval(look);
  }, [screen?.id, bare]);
  useEffect(() => { if (said) { const t = setTimeout(() => setSaid(undefined), Math.max(2600, said.text.length * 70)); return () => clearTimeout(t); } }, [said]);

  const globals = globalsOf(useStorybookApi());
  // A screen that focuses itself when it opens doesn't take the keys away. Somebody who presses in it does get the keyboard there.
  useEffect(() => (frame.current ? calm(frame.current, () => !latest.current.commenting) : undefined), [screen?.id, gone]);
  // While somebody picks a spot the page under it can still be scrolled, so the presses are caught in the page itself.
  const page = !bare && ready ? drawn?.doc : undefined;
  useEffect(() => {
    if (!commenting || !page) return;
    const look = page.createElement('style');
    look.textContent = '*,::before,::after{cursor:copy!important}';
    page.head.append(look);
    return () => look.remove();
  }, [commenting, page]);

  const key = (e: KeyboardEvent) => {
    if (typing(e) || !/^(Escape|Backspace|Arrow)/.test(e.key) || (e.target as Element).closest('[role=dialog]')) return;
    if (act(e.key)) { e.preventDefault(); e.stopPropagation(); }
  };
  useKeys((k) => /^[1-9c]$/.test(k) && act(k));
  if (!screen) return null;

  const from = Math.max(0, trail.length - 12);
  return (
    <div className="jc-play" ref={root} tabIndex={-1} onKeyDown={key}>
      <div className="jc-play-top">
        <Button icon={<ArrowLeftIcon size={13} />} onClick={back} disabled={trail.length < 2}>Back</Button>
        <ol className="jc-trail" aria-label="Screens so far" ref={path}>
          {trail.slice(from).map((id, i, all) => (
            <li key={`${from + i} ${id}`} aria-current={i === all.length - 1 ? 'step' : undefined} title={name(id)}>
              {i === all.length - 1 ? name(id) : <button type="button" onClick={() => land(trail.slice(0, from + i + 1))}>{name(id)}</button>}
            </li>
          ))}
        </ol>
        <div>
          {mayComment && <Button icon={<CommentIcon size={13} />} on={commenting} title="Comment on this screen (C)" onClick={() => onCommenting(!commenting)}>Comment</Button>}
        </div>
      </div>
      <div className="jc-stage" ref={stage}>
        {[step.was, screen.id].map((id) => {
          const s = j.screens.find((o) => o.id === id), on = id === screen.id;
          if (!s || (!on && id === step.now)) return null;
          const real = SIZES[sizeOf(j, s)], k = fit(real), story = s.story && stories[s.story] ? s.story : undefined;
          return (
            <div
              key={s.id} className={on ? 'jc-device' : 'jc-device-was'} data-play={s.id} data-size={sizeOf(j, s)} data-wait={(on && !ready && !!step.was) || undefined} data-over={(!on && ready) || undefined}
              ref={(el) => { el?.toggleAttribute('inert', !on); }} style={{ width: real.width * k, height: real.height * k }}
            >
              {story ? (
                <iframe
                  ref={on ? frame : undefined} {...{ 'data-is-storybook-thumbnail': 'true' }} src={storyUrl(story, globals)} title={name(s.id)} tabIndex={commenting ? -1 : undefined}
                  data-shown={!on || ready || undefined} style={{ width: real.width, height: real.height, transform: `scale(${k})` }} onLoad={on ? () => { loaded.current = Date.now(); wire(); } : undefined}
                />
              ) : (
                <div className="jc-play-missing">
                  <span className="jc-tag">{s.story ? 'Its story is gone' : 'Not built yet'}</span>
                  <h2>{name(s.id)}</h2>
                  {s.note && <p>{s.note}</p>}
                </div>
              )}
              {on && commenting && (
                <button
                  type="button" className="jc-play-pinner" data-through={!!page || undefined} aria-label="Put a comment on this screen"
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (e.detail) pin((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); else pin(0.5, 0.5); }}
                />
              )}
              {on && <Pins journey={j} screen={s} active={activeComment} draft={draftPin?.screen === s.id ? draftPin : undefined} onComment={onComment} />}
            </div>
          );
        })}
        <div role="status">{said && <span key={said.n} className="jc-said">{said.text}</span>}</div>
      </div>
      <div className="jc-exits" data-nudge={said ? (said.n % 2 ? 'a' : 'b') : undefined}>
        {exits.length ? (
          <>
            <span>{exits.length > 1 ? 'Go to' : 'Next'}</span>
            {exits.map((l: Link) => <button key={l.id} type="button" className="jc-exit" style={{ '--c': colors.get(l.to) } as CSSProperties} onClick={() => go(l.to)}><b>{name(l.to)}</b>{l.label && <small>{l.label}</small>}</button>)}
          </>
        ) : (
          <>
            <span>This path ends here.</span>
            <Button kind="line" onClick={again}>Play again</Button>
            <Button kind="play" onClick={onReview}>Review and approve</Button>
          </>
        )}
      </div>
      {choice && (
        <Popover x={choice.x} y={choice.y} label={`${choice.says} leads to`} onClose={() => setChoice(undefined)}>
          <p className="jc-pop-title">{choice.says} leads to</p>
          <div className="jc-pop-list">{choice.links.map((l) => <button key={l.id} type="button" data-row className="jc-row" onClick={() => go(l.to)}><span>{name(l.to)}</span></button>)}</div>
        </Popover>
      )}
      <p className="jc-sr" role="status">{name(screen.id)}. {exits.length ? `Leads to ${exits.map((l) => name(l.to)).join(', ')}.` : 'This path ends here.'}</p>
    </div>
  );
}
