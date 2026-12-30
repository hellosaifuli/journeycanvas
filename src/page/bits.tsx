/** Small shared parts of the page. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'solid' | 'play' | 'line' | 'danger'; icon?: ReactNode; count?: number; on?: boolean };

export function Button({ kind = 'plain', icon, count, on, className = '', children, ...rest }: ButtonProps) {
  // In a narrow window only the icon shows, so the words come back when you point at it.
  const hint = icon && typeof children === 'string' ? children : undefined;
  return (
    <button type="button" title={hint} className={`jc-btn jc-btn-${kind} ${children ? '' : 'jc-btn-icon'} ${className}`} aria-pressed={on} {...rest}>
      {icon}{children && <span className="jc-btn-text">{children}</span>}{count ? <span className="jc-count">{count}</span> : null}
    </button>
  );
}

export const typing = (e: { target: EventTarget | null }) => !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

/** A finger instead of a mouse: no keys to press, and a keyboard that covers half the page. */
export const touch = () => matchMedia('(pointer: coarse)').matches;

/**
 * Single keys that work wherever you last clicked in the addon, and while the mouse is over it. `act` returns true when it used the key.
 * Storybook listens on the document for some of them, such as 1, 2 and 3, so this listens one step earlier.
 */
export function useKeys(act: (key: string, e: globalThis.KeyboardEvent) => boolean) {
  const latest = useRef(act);
  latest.current = act;
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => {
      const t = e.target as Element | null;
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !(t?.closest?.('.jc') || (t === document.body && document.querySelector('.jc:hover'))) || t?.closest?.('[role=dialog]') || stillTyping(e)) return;
      if (latest.current(e.key, e)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);
}

/** A key as React tells it, or as the browser does. */
export type Press = KeyboardEvent | globalThis.KeyboardEvent;
/** Whether a key is for something that is open: a menu, a list, or the box of a line. */
export const covered = (e: Press) => { const t = e.target as Element; return !!t.closest('[role=dialog]') || (!t.closest('.jc-canvas') && !!document.querySelector('.jc-pop')); };
/**
 * After Enter in a field, or a pick from a list, the keys go on with the canvas, as in Figma.
 * Somebody who came there with the keyboard lands on the chosen screen, which says what it is.
 */
export const toCanvas = () => ((keyboard.used && document.querySelector<HTMLElement>('.jc-card[data-on]')) || document.querySelector<HTMLElement>('.jc-canvas'))?.focus({ preventScroll: true });

/**
 * `used`: somebody got to where they are with the Tab key, or with the arrows in a list. Then a key is for the button it is on, and it may show where it is.
 * `last`: the last thing they used was a key, and not the mouse.
 * `lost`: when the box they were typing in went away under their hands.
 */
export const keyboard = { used: false, last: false, lost: 0 };
/** The rest of a sentence isn't meant as shortcuts, until there is a pause. */
export const stillTyping = (e: { key: string; metaKey: boolean; ctrlKey: boolean }) => {
  if (Date.now() - keyboard.lost > 1500 || e.key.length !== 1 || e.metaKey || e.ctrlKey) return false;
  keyboard.lost = Date.now();
  return true;
};
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { keyboard.last = true; if (e.key === 'Tab') keyboard.used = true; }, true);
  window.addEventListener('pointerdown', () => { keyboard.used = keyboard.last = false; }, true);
}

/** Calls back on Escape and on a press outside. The button that opened it closes it by itself, and a press on what it is about (`its`) keeps it open. */
export function useDismiss(close: () => void, its?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const press = (e: PointerEvent) => { const t = e.target as Element; if (!ref.current?.contains(t) && !t.closest?.(`[aria-haspopup][aria-expanded=true]${its ? `,${its}` : ''}`)) latest.current(); };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); latest.current(); } };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', press, true); document.removeEventListener('keydown', key, true); };
  }, []);
  return ref;
}

/** How a key is written on the computer in front of you: ⌘ on a Mac, Ctrl elsewhere. */
const MAC = /Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform ?? '');
const SIGNS: Record<string, string> = { scroll: 'Scroll', space: 'Space', arrows: 'Arrows', ...(MAC ? { mod: '⌘', shift: '⇧', alt: '⌥', delete: '⌫' } : { mod: 'Ctrl', shift: 'Shift', alt: 'Alt', delete: 'Del' }) };
export const keyText = (keys: string) => keys.split(' ').map((k) => SIGNS[k] ?? k).join(MAC && !/drag|scroll/.test(keys) ? '' : ' ');

/** Up and down keys move between the buttons of a list. */
export const arrows = (e: KeyboardEvent<HTMLElement>) => {
  // In a dropdown these keys choose from it.
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || (e.target as Element).matches('select')) return;
  // In a panel, somebody who pressed a row with the mouse moves the screen with them.
  if (!keyboard.used && !typing(e) && !e.currentTarget.closest('.jc-pop')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]:not(:disabled)')];
  if (!all.length) return;
  keyboard.used = true;
  e.preventDefault();
  e.stopPropagation();
  const at = all.indexOf(document.activeElement as HTMLElement);
  all[(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + all.length) % all.length].focus();
};

/** A floating box that stays inside its parent, also when it grows. */
export function Popover({ x, y, above, over, foot = 8, its, label, className = '', focus = true, onClose, children }: { x: number; y: number; /** `y` is where it ends, not where it begins. */ above?: boolean; /** Where it ends when there is no room below `y`. */ over?: number; /** What stays free at the bottom. */ foot?: number; its?: string; label: string; className?: string; focus?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useDismiss(onClose, its);
  const [at, setAt] = useState({ x, y });
  useLayoutEffect(() => {
    const el = ref.current!, room = el.offsetParent as HTMLElement;
    const place = () => {
      const high = el.offsetHeight, low = room.clientHeight - high - foot, top = above ? y - high : over !== undefined && y > low && over - high >= 8 ? over - high : y;
      setAt({ x: Math.max(8, Math.min(x, room.clientWidth - el.offsetWidth - 8)), y: Math.max(8, Math.min(top, low)) });
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [x, y]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current!, first = box.querySelector<HTMLElement>('[autofocus], [data-first]') ?? box.querySelector<HTMLElement>('input, textarea, button');
    // Somebody who opened it with the mouse only needs the keys to be in here, unless there is something to fill in.
    if (focus) (keyboard.last || first?.matches('input, textarea') ? first : box)?.focus();
    return () => { if (before?.isConnected && (document.activeElement === document.body || !document.activeElement)) before.focus({ preventScroll: true }); };
  }, []);
  /** Tab past either end closes it, and the keys are back on what opened it. */
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return arrows(e);
    const all = [...ref.current!.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled, [type=radio]:not(:checked)), select, textarea')];
    if (e.target === (e.shiftKey ? all[0] : all.at(-1)) || (e.shiftKey && e.target === ref.current)) { e.preventDefault(); onClose(); }
  };
  return (
    <div ref={ref} className={`jc-pop ${className}`} role="dialog" aria-label={label} tabIndex={-1} style={{ left: at.x, top: at.y }} onKeyDown={keys} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

export function when(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!t) return '';
  const minutes = Math.round((now - t) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  if (minutes < 60 * 24 * 7) return `${Math.round(minutes / 60 / 24)} d ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Whole addresses only, and without the full stop or the bracket after them. */
const ADDRESS = /(https?:\/\/(?:\([^\s()<>"]*\)|[^\s()<>"“”])+(?<![.,;:!?'’*\]}]))/i;
/** What somebody wrote, with its line breaks, and its web addresses to press. */
export const Words = ({ text }: { text: string }) => <p className="jc-words">{text.split(ADDRESS).map((part, i) => (i % 2 ? <a key={i} className="jc-link" href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part))}</p>;

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); } catch {
    // The clipboard API needs https or localhost, and teams do open Storybook over a local network address.
    const box = Object.assign(document.createElement('textarea'), { value: text });
    // Inside the open menu, which would close if the focus went elsewhere.
    const from = document.activeElement as HTMLElement | null;
    (from?.closest('[role=dialog]') ?? document.body).append(box);
    box.select();
    document.execCommand('copy');
    box.remove();
    from?.focus({ preventScroll: true });
  }
}

export function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (done) { const t = setTimeout(() => setDone(false), 1800); return () => clearTimeout(t); } }, [done]);
  return <Button kind="line" onClick={() => { void copyText(text); setDone(true); }}>{done ? 'Copied' : 'Copy'}</Button>;
}
