/** Walks through a journey one screen at a time, on the real, working screens. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useStorybookApi } from 'storybook/manager-api';
import { ArrowLeftIcon, CloseIcon, CommentIcon } from './icons';
import { SIZES, exitsOf, screenName, sizeOf, startOf } from '../journey';
import type { Journey, Link, Stories } from '../journey';
import { Button, typing, useKeys } from './bits';
import { calm } from './calm';
import { globalsOf } from './entry';
import { colorsOf } from './look';
import { cleanText, storyUrl, tappable, textOf } from './Live';
import { Pins, tellPins } from './Pins';
import { pressFor, scrollAt } from './scroll';
import type { Pin } from './Canvas';

interface Props {
  journey: Journey;
  stories: Stories;
  at?: string;
  readOnly: boolean;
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

export function Play({ journey: j, stories, at, readOnly, commenting, activeComment, draftPin, onAt, onClose, onCommenting, onPin, onComment, onReview }: Props) {
  const start = startOf(j);
  const screen = j.screens.find((s) => s.id === at) ?? start;
  const [trail, setTrail] = useState<string[]>(() => (screen ? [screen.id] : []));
  const stage = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null), root = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState('');
  const [miss, setMiss] = useState(0);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom({ width: e.contentRect.width, height: e.contentRect.height }));
    watch.observe(stage.current!);
    root.current?.focus({ preventScroll: true });
    return () => watch.disconnect();
  }, []);
  // Follow the address when somebody uses the browser's back button.
  useEffect(() => { if (screen && trail.at(-1) !== screen.id) setTrail((t) => (t.includes(screen.id) ? t.slice(0, t.lastIndexOf(screen.id) + 1) : [...t, screen.id])); }, [screen?.id]);

  const go = (id: string) => { onCommenting(false); setTrail((t) => [...t, id]); onAt(id); root.current?.focus({ preventScroll: true }); };
  const back = () => { if (trail.length < 2) return; onCommenting(false); setTrail((t) => t.slice(0, -1)); onAt(trail[trail.length - 2]); root.current?.focus({ preventScroll: true }); };
  const again = () => { if (!start) return; setTrail([start.id]); onAt(start.id); root.current?.focus({ preventScroll: true }); };
  const exits = screen ? exitsOf(j, screen.id) : [];
  const colors = useMemo(() => colorsOf(j), [j]);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };

  /* Pressing a real button moves on when its text is on one of the lines. */
  const pin = (x: number, y: number) => onPin({ screen: screen!.id, x, y, scroll: scrollAt(frame.current?.contentDocument, x, y) });
  const latest = useRef({ exits, go, commenting, pin });
  latest.current = { exits, go, commenting, pin };
  const wired = useRef<Document>(undefined);
  const wire = () => {
    setLoaded(screen?.id ?? '');
    let doc: Document | null | undefined;
    try { doc = frame.current?.contentDocument; } catch { /* another address: only the buttons below work */ }
    if (!doc || wired.current === doc) return;
    wired.current = doc;
    tellPins(frame.current);
    pressFor(doc, () => (latest.current.commenting ? latest.current.pin : undefined));
    doc.addEventListener('click', (e) => {
      const el = tappable(e.target);
      if (!el) return;
      const says = textOf(el).toLowerCase();
      const link = latest.current.exits.find((l) => l.label && cleanText(l.label).toLowerCase() === says);
      if (link) { e.preventDefault(); e.stopPropagation(); latest.current.go(link.to); } else {
        if (el.closest('a[href]')) e.preventDefault();
        setMiss((n) => n + 1);
      }
    }, true);
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') root.current?.focus(); });
  };
  // A slow picture can hold up the load event for seconds, so a screen shows and works as soon as Storybook has drawn it.
  useEffect(() => {
    const look = setInterval(() => {
      try { if (!frame.current?.contentDocument?.getElementById('storybook-root')?.childElementCount) return; } catch { /* the load event will do */ }
      clearInterval(look);
      if (frame.current) wire();
    }, 50);
    return () => clearInterval(look);
  }, [screen?.id]);
  useEffect(() => { if (miss) { const t = setTimeout(() => setMiss(0), 700); return () => clearTimeout(t); } }, [miss]);

  const size = screen ? SIZES[sizeOf(j, screen)] : SIZES.desktop;
  const scale = Math.min(1, room.width / size.width || 1, room.height / size.height || 1);
  const globals = globalsOf(useStorybookApi()), src = screen?.story ? storyUrl(screen.story, globals) : '';
  const gone = !!screen?.story && !stories[screen.story];
  // A screen that focuses itself when it opens doesn't take the keys away. Somebody who presses in it does get the keyboard there.
  useEffect(() => (frame.current ? calm(frame.current, () => !latest.current.commenting) : undefined), [screen?.id, gone]);
  // While somebody picks a spot the page under it can still be scrolled, so the presses are caught in the page itself.
  const open = loaded === screen?.id && !!wired.current && wired.current === frame.current?.contentDocument;
  useEffect(() => {
    if (!commenting || !open) return;
    const look = wired.current!.createElement('style');
    look.textContent = '*,::before,::after{cursor:copy!important}';
    wired.current!.head.append(look);
    return () => look.remove();
  }, [commenting, open]);

  const key = (e: KeyboardEvent) => {
    if (typing(e)) return;
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { used(); if (commenting) onCommenting(false); else onClose(); }
    else if (e.key === 'ArrowLeft' || e.key === 'Backspace') { used(); back(); }
    else if (e.key === 'ArrowRight' && exits.length === 1) { used(); go(exits[0].to); }
  };
  useKeys((k) => { if (!/^[1-9]$/.test(k)) return false; const l = exits[Number(k) - 1]; if (l) go(l.to); return true; });
  if (!screen) return null;

  return (
    <div className="jc-play" ref={root} tabIndex={-1} onKeyDown={key}>
      <div className="jc-play-top">
        <Button icon={<ArrowLeftIcon size={13} />} onClick={back} disabled={trail.length < 2}>Back</Button>
        <ol className="jc-trail" aria-label="Screens so far">
          {trail.slice(-5).map((id, i, all) => <li key={`${i}${id}`} aria-current={i === all.length - 1 ? 'step' : undefined}>{name(id)}</li>)}
        </ol>
        <div>
          {!readOnly && <Button icon={<CommentIcon size={13} />} on={commenting} onClick={() => onCommenting(!commenting)}>Comment</Button>}
          <Button icon={<CloseIcon size={12} />} aria-label="Stop playing" title="Stop playing (Esc)" onClick={onClose} />
        </div>
      </div>
      <div className="jc-stage" ref={stage}>
        <div className="jc-device" key={screen.id} data-play={screen.id} data-size={sizeOf(j, screen)} style={{ width: size.width * scale, height: size.height * scale }}>
          {screen.missing || gone ? (
            <div className="jc-play-missing">
              <span className="jc-tag">{gone ? 'Its story is gone' : 'Not built yet'}</span>
              <h2>{name(screen.id)}</h2>
              {screen.note && <p>{screen.note}</p>}
            </div>
          ) : (
            <iframe ref={frame} {...{ 'data-is-storybook-thumbnail': 'true' }} src={src} title={name(screen.id)} tabIndex={commenting ? -1 : undefined} data-shown={loaded === screen.id || undefined} style={{ width: size.width, height: size.height, transform: `scale(${scale})` }} onLoad={wire} />
          )}
          {commenting && (
            <button
              type="button" className="jc-play-pinner" data-through={open || undefined} aria-label="Put a comment on this screen"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (e.detail) pin((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); else pin(0.5, 0.5); }}
            />
          )}
          <Pins journey={j} screen={screen} active={activeComment} draft={draftPin?.screen === screen.id ? draftPin : undefined} onComment={onComment} />
        </div>
      </div>
      <div className="jc-exits" data-nudge={miss ? miss % 2 ? 'a' : 'b' : undefined}>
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
      <p className="jc-sr" role="status">{name(screen.id)}. {exits.length ? `Leads to ${exits.map((l) => name(l.to)).join(', ')}.` : 'This path ends here.'}</p>
    </div>
  );
}
