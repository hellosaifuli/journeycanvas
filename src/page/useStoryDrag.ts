/** Dragging a story onto the canvas, from the list on the right or from Storybook's own sidebar. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Stories, Story } from '../journey';

type Press = PointerEvent | ReactPointerEvent;

export function useStoryDrag(onDrop: (story: Story, e: PointerEvent) => void) {
  const [ghost, setGhost] = useState<{ story: Story; x: number; y: number }>();
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const start = useCallback((story: Story, e: Press) => {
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
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      document.body.style.userSelect = '';
      setGhost(undefined);
      if (!dragging) return;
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

/** Storybook marks each story in its sidebar with its id, in versions 10 and 11 alike. */
export function useSidebarDrag(on: boolean, stories: Stories, start: (story: Story, e: Press) => void) {
  const latest = useRef(stories);
  latest.current = stories;
  useEffect(() => {
    if (!on) return;
    const storyAt = (e: Event) => { const id = (e.target as Element | null)?.closest?.('[data-item-id]')?.getAttribute('data-item-id'); return id ? latest.current[id] : undefined; };
    // Storybook 11 opens a story as soon as the button goes down, which would leave this page before a drag can begin.
    // Kept from it, the press still opens the story on release, as a normal click.
    const press = (e: PointerEvent) => { const story = storyAt(e); if (story && e.pointerType !== 'touch') { e.stopPropagation(); start(story, e); } };
    const hold = (e: MouseEvent) => { if (storyAt(e)) e.stopPropagation(); };
    // Links have a drag of their own, which would cancel this one.
    const still = (e: DragEvent) => { if (storyAt(e)) e.preventDefault(); };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('mousedown', hold, true);
    document.addEventListener('dragstart', still, true);
    return () => { document.removeEventListener('pointerdown', press, true); document.removeEventListener('mousedown', hold, true); document.removeEventListener('dragstart', still, true); };
  }, [on, start]);
}
