/** Text that isn't saved yet: half written comments and replies, and a field that somebody else changes while you type in it. */
import { useEffect, useRef, useState } from 'react';
import { ADDON } from '../protocol';

const KEY = `${ADDON}/draft/`;
/** Also for a private window, which may have no storage. */
const drafts = new Map<string, string>();

export function draftOf(key: string): string {
  if (!drafts.has(key)) try { drafts.set(key, sessionStorage.getItem(KEY + key) ?? ''); } catch { return ''; }
  return drafts.get(key)!;
}
function keep(key: string, text: string) {
  drafts.set(key, text);
  try { if (text.trim()) sessionStorage.setItem(KEY + key, text); else sessionStorage.removeItem(KEY + key); } catch { /* It stays until the page is closed. */ }
}

/** Text that stays in this tab until it is posted or cleared, also when its box closes or the page is loaded again. */
export function useDraft(key: string): [text: string, change: (text: string) => void] {
  const [text, setText] = useState(() => draftOf(key));
  return [text, (next) => { keep(key, next); setText(next); }];
}

/** A field that saves when you leave it. While you are in it, it holds what you see, whatever somebody else saves meanwhile. `dropped` says that what was typed isn't wanted after all. */
export function useField(saved: string, save: (text: string) => void, dropped?: { current: boolean }) {
  const [text, setText] = useState(saved), before = useRef<string>(undefined);
  useEffect(() => { if (before.current === undefined) setText(saved); }, [saved]);
  return {
    value: text,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onFocus: () => { before.current = text; },
    onBlur: () => {
      const typed = !dropped?.current && text !== before.current && text.trim() !== saved;
      if (dropped) dropped.current = false;
      before.current = undefined;
      if (typed) save(text.trim());
      setText(typed && text.trim() ? text.trim() : saved);
    },
  };
}
