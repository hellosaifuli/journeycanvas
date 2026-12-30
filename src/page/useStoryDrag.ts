/** Dragging a story onto the canvas, from the list on the right or from Storybook's own sidebar. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Stories, Story } from '../journey';
import { PAGE_URL } from '../protocol';

type Press = PointerEvent | ReactPointerEvent;

export function useStoryDrag(onDrop: (story: Story, e: PointerEvent) => void) {
  const [ghost, setGhost] = useState<{ story: Story; x: number; y: number }>();
  const drop = useRef(onDrop);
  drop.current = onDrop;
  /** `onTap` runs when the press ends without a drag. */
  const start = useCallback((story: Story, e: Press, onTap?: () => void) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const from = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const move = (m: PointerEvent) => {
      if (!dragging && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 6) return;
      dragging = true;
      document.body.style.userSelect = 'none';
      setGhost({ story, x: m.clientX, y: m.clientY });
    };
    const end = (m: PointerEvent) => {
      // Storybook makes one of its own after half a second on a row, for its own dragging.
      if (m.type === 'pointercancel' && !m.isTrusted) return;
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      document.body.style.userSelect = '';
      setGhost(undefined);
      if (!dragging) { if (m.type === 'pointerup') onTap?.(); return; }
      // Letting go also counts as a click on the row the drag began on. Swallow that one.
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
      if (m.type === 'pointerup') drop.current(story, m);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  }, []);
  return { ghost, start };
}

/** Storybook marks each row in its sidebar with its id, in versions 10 and 11 alike. A component stands for its first story. */
export function useSidebarDrag(on: boolean, stories: Stories, start: (story: Story, e: Press, onTap?: () => void) => void, open: (story: string) => void) {
  const latest = useRef({ stories, open });
  latest.current = { stories, open };
  useEffect(() => {
    if (!on) return;
    const at = (e: Event) => {
      const row = (e.target as Element | null)?.closest?.('[data-item-id]'), id = row?.getAttribute('data-item-id') ?? '', all = latest.current.stories;
      const first = row?.getAttribute('data-nodetype') === 'component' ? Object.values(all).find((s) => s.id.startsWith(`${id}--`)) : undefined;
      return { story: all[id] ?? first, isStory: !!all[id] };
    };
    const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    // Storybook 11 opens a story as soon as the button goes down, which would leave this page before a drag can begin. So the press is
    // kept from it, and a press that turns out not to be a drag opens the story here.
    const press = (e: PointerEvent) => {
      const { story, isStory } = at(e);
      if (!story || !plain(e) || e.pointerType === 'touch') return;
      if (!isStory) return start(story, e);
      e.stopPropagation();
      // Storybook 10 opens it on the click that follows, so look again after that.
      start(story, e, () => setTimeout(() => { if (location.search.includes(PAGE_URL)) latest.current.open(story.id); }));
    };
    const hold = (e: MouseEvent) => { if (at(e).isStory && plain(e)) e.stopPropagation(); };
    // Links have a drag of their own, which would cancel this one.
    const still = (e: DragEvent) => { if (at(e).story) e.preventDefault(); };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('mousedown', hold, true);
    document.addEventListener('dragstart', still, true);
    return () => { document.removeEventListener('pointerdown', press, true); document.removeEventListener('mousedown', hold, true); document.removeEventListener('dragstart', still, true); };
  }, [on, start]);
}
