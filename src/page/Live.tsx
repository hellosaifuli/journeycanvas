/** A real story, running in its own frame and scaled to fit a card. */
import { useEffect, useRef, useState } from 'react';
import { useStorybookApi } from 'storybook/manager-api';
import { calm } from './calm';
import { globalsOf } from './entry';
import { tellPins } from './Pins';

export const storyUrl = (id: string, globals = '') => `iframe.html?id=${encodeURIComponent(id)}&viewMode=story${globals && `&globals=${encodeURIComponent(globals)}`}`;

/* Every frame loads a whole preview, so only a few start at a time. */
const LANES = 4;
let busy = 0;
const queue: (() => void)[] = [];
const next = () => { while (busy < LANES && queue.length) { busy++; queue.shift()!(); } };

/** Frames by screen id, so that other parts can read the buttons on a screen. */
export const frames = new Map<string, HTMLIFrameElement>();

interface LiveProps { screen: string; story: string; name: string; width: number; height: number; scale: number }

/** A choice in Storybook's toolbar, such as a dark theme, loads the story again, in its turn. */
export function Live(props: LiveProps) {
  const globals = globalsOf(useStorybookApi());
  return <Picture key={globals} {...props} globals={globals} />;
}

function Picture({ screen, story, name, width, height, scale, globals }: LiveProps & { globals: string }) {
  const [state, setState] = useState<'far' | 'near' | 'loading' | 'shown'>('far');
  const ref = useRef<HTMLDivElement>(null);
  const free = useRef<() => void>(() => {});

  useEffect(() => {
    // One report can hold several changes, first out of sight and then in sight.
    const watch = new IntersectionObserver((news) => { if (news.some((e) => e.isIntersecting)) { watch.disconnect(); setState((s) => (s === 'far' ? 'near' : s)); } }, { rootMargin: '300px' });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (state !== 'near') return;
    const start = () => {
      let held = true;
      const release = () => { if (held) { held = false; busy--; next(); } };
      const limit = setTimeout(release, 8000);
      free.current = () => { clearTimeout(limit); release(); };
      setState('loading');
    };
    queue.push(start);
    next();
    return () => { const at = queue.indexOf(start); if (at >= 0) queue.splice(at, 1); };
  }, [state]);
  useEffect(() => () => { free.current(); frames.delete(screen); }, [screen]);
  // A card is a picture, so its story never gets the keyboard.
  const drawn = state === 'loading' || state === 'shown';
  useEffect(() => (drawn ? calm(frames.get(screen)!) : undefined), [drawn, screen]);

  return (
    <div ref={ref} className="jc-live" data-state={state} aria-hidden="true">
      {drawn && (
        <iframe
          // Tells Storybook that this frame is only a picture of a story, so it doesn't listen to it.
          {...{ 'data-is-storybook-thumbnail': 'true' }}
          ref={(el) => { if (el) frames.set(screen, el); }}
          title={name}
          src={storyUrl(story, globals)}
          tabIndex={-1}
          style={{ width, height, transform: `scale(${scale})` }}
          onLoad={(e) => { free.current(); setState('shown'); tellPins(e.currentTarget); }}
        />
      )}
    </div>
  );
}

const TAPPABLE = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], input[type="submit"], summary';
export const cleanText = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

/** What a button says: its text, or its label when it only shows an icon. */
export const textOf = (el: Element) => cleanText(el.textContent) || cleanText(el.getAttribute('aria-label')) || cleanText((el as HTMLInputElement).value);
export const tappable = (el: EventTarget | null) => (el as Element | null)?.closest?.(TAPPABLE) ?? null;

/** The texts of the real buttons and links on a screen, in the order they appear. */
export function buttonsOn(screen: string): string[] {
  try {
    const root = frames.get(screen)?.contentDocument?.getElementById('storybook-root');
    const all = [...(root?.querySelectorAll<HTMLElement>(TAPPABLE) ?? [])].filter((el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length);
    return [...new Set(all.map(textOf))].filter((t) => t && t.length <= 40);
  } catch { return []; }
}
