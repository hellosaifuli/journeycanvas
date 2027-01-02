/** What somebody does inside a screen that is being played: they press its real buttons, and the keys of Play go on working there. */
import type { Link } from '../journey';
import { typing } from './bits';
import { openOver, pressed } from './press';

export interface Player {
  exits: Link[];
  /** The name of the screen that a connection leads to. */
  nameOf: (link: Link) => string;
  /** They pressed something with the name of one or more connections. */
  onPress: (links: Link[], name: string, el: Element) => void;
  /** They pressed something, and nothing happened. */
  onNothing: (name: string) => void;
  onKey: (key: string) => boolean;
  /** They are done with a field. */
  onLeave: () => void;
}

const MOVES = '[role=tablist], [role=menu], [role=menubar], [role=listbox], [role=radiogroup], [role=slider], [role=tree], [role=grid], video, audio';

export function listen(doc: Document, now: () => Player) {
  const view = doc.defaultView!;
  let spent: Element | undefined;
  doc.addEventListener('pointerdown', () => { spent = undefined; }, true);

  doc.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (!target.closest) return;
    const hit = pressed(target, now().exits, now().nameOf);
    if (hit?.links.length) { e.preventDefault(); e.stopPropagation(); now().onPress(hit.links, hit.name, hit.el); return; }
    if (target.closest('a[href]')) e.preventDefault();
    if (!hit) return;
    // A menu that opens, or a number that goes up, is answer enough. What moves in the button itself is only its own ripple.
    let answered = false;
    const watch = new MutationObserver((news) => { answered ||= news.some((n) => n.type === 'attributes' || !hit.el.contains(n.target)); });
    watch.observe(doc.body, { subtree: true, childList: true, characterData: true, attributeFilter: ['aria-expanded', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-hidden', 'hidden', 'open'] });
    setTimeout(() => { watch.disconnect(); if (!answered && doc.defaultView) now().onNothing(hit.name); }, 200);
  }, true);

  view.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key === 'Escape') {
      // The first one is for the menu or drawer that is open. When that stays, as in a story of an open drawer, the next one is for Play.
      const over = openOver(doc);
      if (over && over !== spent) { spent = over; return; }
      if (typing(e)) return now().onLeave();
    } else if (typing(e) || (e.target as Element).closest?.(MOVES)) return;
    if (now().onKey(e.key)) e.preventDefault();
  });
}
