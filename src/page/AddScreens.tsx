/** The list on the right that adds screens. It reads like Storybook's own sidebar. */
import { useMemo, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { BookmarkHollowIcon, CheckIcon, ChevronSmallDownIcon, ChevronSmallRightIcon, ComponentIcon, FolderIcon, SearchIcon } from './icons';
import { stateOf } from '../journey';
import type { Journey, Stories, Story } from '../journey';
import { Button, many } from './bits';
import { rowsOf, storyTree } from './tree';
import type { Branch } from './tree';

/** Drawing thousands of rows is slow, and nobody reads that far. */
const MOST = 400;

export function AddScreens({ stories, journey, replacing, onAdd, onDrag, onMissing }: { stories: Stories; journey: Journey; replacing?: string; onAdd: (story: string) => void; onDrag: (story: Story, e: ReactPointerEvent) => void; onMissing: () => void }) {
  const [find, setFind] = useState('');
  // A search opens everything it finds. What is opened or closed there is forgotten when the words change.
  const [turned, setTurned] = useState<Record<string, boolean>>({}), [turnedInSearch, setTurnedInSearch] = useState<Record<string, boolean>>({});
  const used = useMemo(() => new Set(journey.screens.map((s) => s.story)), [journey]);
  const tree = useMemo(() => storyTree(stories, find), [stories, find]);
  const isOpen = (b: Branch) => (find.trim() ? turnedInSearch : turned)[b.id] ?? b.open;
  const rows = rowsOf(tree, isOpen);
  const turn = (b: Branch) => (find.trim() ? setTurnedInSearch : setTurned)((t) => ({ ...t, [b.id]: !isOpen(b) }));

  /** Left and right close and open, as in Storybook's sidebar. */
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const el = e.target as HTMLElement, open = el.getAttribute('aria-expanded');
    if (!el.matches('[data-row]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (open === String(e.key === 'ArrowLeft')) return el.click();
    if (e.key === 'ArrowRight') return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]')], depth = Number(el.dataset.depth);
    all.slice(0, all.indexOf(el)).reverse().find((o) => o.hasAttribute('aria-expanded') && Number(o.dataset.depth) < depth)?.focus();
  };

  return (
    <>
      <label className="jc-search"><SearchIcon size={13} /><input type="search" autoFocus value={find} placeholder="Find a story" aria-label="Find a story" onChange={(e) => { setFind(e.target.value); setTurnedInSearch({}); }} /></label>
      <p className="jc-hint">{replacing ? <>Pick the story for <b>{replacing}</b>.</> : 'Press a story to add it, or drag it onto the canvas.'}</p>
      {rows.length > 0 && (
        <ul className="jc-tree" onKeyDown={keys}>
          {rows.slice(0, MOST).map(({ depth, branch, story }) => {
            const look = { type: 'button' as const, 'data-row': true, 'data-depth': branch?.kind === 'root' ? -1 : depth, style: { paddingLeft: 8 + depth * 18 } };
            if (!story) {
              const open = isOpen(branch!), Icon = branch!.kind === 'folder' ? FolderIcon : ComponentIcon;
              return (
                <li key={branch!.id}><button {...look} className="jc-leaf" data-kind={branch!.kind} aria-expanded={open} onClick={() => turn(branch!)}>
                  {open ? <ChevronSmallDownIcon size={8} /> : <ChevronSmallRightIcon size={8} />}{branch!.kind !== 'root' && <Icon size={14} className="jc-kind" />}<span>{branch!.name}</span>
                </button></li>
              );
            }
            const state = stateOf(story), added = used.has(story.id), alone = branch && story.name !== branch.name && !/^(default|primary|basic)$/i.test(story.name);
            return (
              <li key={story.id}><button {...look} className="jc-leaf" data-kind={branch ? 'component' : 'story'} data-leaf title={added ? 'Already in this journey. Press to add it again.' : undefined} onClick={() => onAdd(story.id)} onPointerDown={(e) => { if (!replacing) onDrag(story, e); }}>
                {branch ? <ComponentIcon size={14} className="jc-kind" /> : <BookmarkHollowIcon size={14} className="jc-kind" />}<span>{branch?.name ?? story.name}{alone && <small>{story.name}</small>}</span>
                {state && <i data-state={state}>{state}</i>}{added && <em><CheckIcon size={11} /><b className="jc-sr">Added</b></em>}
              </button></li>
            );
          })}
        </ul>
      )}
      {rows.length > MOST && <p className="jc-hint">{many(rows.length - MOST, 'more row')}. Type a name to find them.</p>}
      {!rows.length && <p className="jc-none">{find ? `No story matches “${find}”.` : 'This Storybook has no stories yet.'}</p>}
      {!replacing && <div className="jc-foot"><Button kind="line" onClick={onMissing}>Add a screen that isn’t built yet</Button></div>}
    </>
  );
}
