/** Storybook's own window, drawn for the demo: the sidebar, the page of one story, and the place where the addon's page opens. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { BookmarkHollowIcon, CloseIcon, CogIcon, ComponentIcon, EditorIcon, EllipsisIcon, ExpandIcon, FilterIcon, GridIcon, GrowIcon, MenuIcon, OutlineIcon, PhotoIcon, PopOutIcon, RulerIcon, SearchIcon, ShareAltIcon, SyncIcon } from '@storybook/icons';
import { Page } from 'addon/page/Page';
import { toolStyle, turn } from 'addon/page/entry';
import { storyUrl } from 'addon/page/Live';
import { PAGE_URL } from 'addon/protocol';
import { useStorybookApi, useStorybookState } from './manager-api';
import type { Entry } from './manager-api';

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-'), componentOf = (id: string) => id.split('--')[0];

export function Storybook({ round, sidebar }: { round: number; /** Storybook can hide it, and then the page has the whole window. */ sidebar: boolean }) {
  const { path } = useStorybookState(), [sheet, setSheet] = useState(false), api = useStorybookApi();
  const root = useRef<HTMLDivElement>(null), menu = useRef<HTMLButtonElement>(null), was = useRef(false);
  const story = path.startsWith('/story/') ? path.slice(7) : '';
  useEffect(() => { setSheet(false); }, [path]);
  // J opens and closes the addon, as it does in Storybook. The website goes on around this window, so only when the keyboard or the mouse is in it.
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => {
      const at = e.target as HTMLElement, box = root.current!;
      if (e.key.toLowerCase() !== 'j' || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable) return;
      if (box.contains(at) || (at === document.body && box.matches(':hover'))) turn(api);
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
  // On a phone the sidebar is a sheet: the keyboard goes into it and back out again.
  useEffect(() => { if (sheet) root.current?.querySelector<HTMLElement>('.sb-close')?.focus({ preventScroll: true }); else if (was.current) menu.current?.focus({ preventScroll: true }); was.current = sheet; }, [sheet]);
  return (
    <div className="sb" ref={root} data-alone={!sidebar || undefined} data-sheet={sheet || undefined} onKeyDown={(e) => { if (sheet && e.key === 'Escape') { e.stopPropagation(); setSheet(false); } }}>
      {sidebar && <Sidebar key={round} story={story} onClose={() => setSheet(false)} />}
      <div className="sb-main" inert={sheet}>{path.startsWith(PAGE_URL) ? <Page key={round} /> : <Preview story={story} />}</div>
      {sidebar && <button ref={menu} type="button" className="sb-menu" aria-expanded={sheet} inert={sheet} onClick={() => setSheet(true)}><MenuIcon size={14} />EventBookings stories</button>}
      {sheet && <div className="sb-veil" onClick={() => setSheet(false)} />}
    </div>
  );
}

interface Row { id: string; kind: 'root' | 'component' | 'story'; text: string; open?: boolean }

interface Hit { id: string; kind: 'component' | 'story'; name: string; path: string[]; story: string }

/** Storybook draws this arrow itself. It turns down when the row is open. */
const Chevron = ({ open }: { open?: boolean }) => <svg className="sb-chevron" data-open={open || undefined} width="8" height="8" fill="none" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M1.896 7.146a.5.5 0 1 0 .708.708l3.5-3.5a.5.5 0 0 0 0-.708l-3.5-3.5a.5.5 0 1 0-.708.708L5.043 4 1.896 7.146Z" /></svg>;

function Sidebar({ story, onClose }: { story: string; onClose: () => void }) {
  const api = useStorybookApi(), { internal_index } = useStorybookState(), entries = internal_index.entries;
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const [find, setFind] = useState(''), [typing, setTyping] = useState(false), [at, setAt] = useState(-1);
  // Storybook opens the first story when it starts, so that one always counts as seen.
  const [seen, setSeen] = useState(() => [componentOf(Object.keys(entries)[0] ?? '')]);
  const isOpen = (id: string, or: boolean) => turned[id] ?? or;
  useEffect(() => { if (story) setSeen((all) => [componentOf(story), ...all.filter((id) => id !== componentOf(story))]); }, [story]);

  const rows = useMemo(() => {
    const out: Row[] = [], tree = new Map<string, Map<string, Entry[]>>();
    for (const e of Object.values(entries)) {
      const [group, part] = e.title.split('/'), parts = tree.get(group) ?? new Map<string, Entry[]>();
      tree.set(group, parts.set(part, [...(parts.get(part) ?? []), e]));
    }
    for (const [group, parts] of tree) {
      const open = isOpen(slug(group), true);
      out.push({ id: slug(group), kind: 'root', text: group, open });
      if (open) for (const [part, list] of parts) {
        const id = componentOf(list[0].id), shown = isOpen(id, list.some((s) => s.id === story));
        out.push({ id, kind: 'component', text: part, open: shown });
        if (shown) for (const s of list) out.push({ id: s.id, kind: 'story', text: s.name });
      }
    }
    return out;
  }, [entries, turned, story]);

  // While somebody searches, the results take the place of the list: first what was opened last, then what matches.
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), searching = typing || !!words.length;
  const hits = useMemo(() => {
    const parts = new Map<string, Hit>(), stories: Hit[] = [];
    for (const e of Object.values(entries)) {
      const [group, name] = e.title.split('/'), id = componentOf(e.id);
      if (!parts.has(id)) parts.set(id, { id, kind: 'component', name, path: [group], story: e.id });
      stories.push({ id: e.id, kind: 'story', name: e.name, path: [group, name], story: e.id });
    }
    if (!words.length) return seen.flatMap((id) => parts.get(id) ?? []);
    const has = (h: Hit) => words.every((w) => [h.name, ...h.path].some((t) => t.toLowerCase().includes(w))), named = (h: Hit) => words.some((w) => h.name.toLowerCase().includes(w));
    const found = [...parts.values()].filter(has);
    return [...found, ...stories.filter((s) => has(s) && !found.some((c) => c.id === componentOf(s.id)))].sort((a, b) => Number(named(b)) - Number(named(a)));
  }, [entries, find, seen]);
  useEffect(() => setAt(-1), [find, typing]);

  const press = (r: Row) => {
    if (r.kind === 'story') return api.selectStory(r.id);
    setTurned((t) => ({ ...t, [r.id]: !r.open }));
    // Storybook opens the first story together with its component. On a phone it only opens the list.
    if (r.kind === 'component' && !r.open && !matchMedia('(max-width:860px)').matches) api.selectStory(Object.keys(entries).find((id) => id.startsWith(`${r.id}--`))!);
  };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')], on = all.indexOf(e.target as HTMLElement), row = rows[on];
    const to = ({ ArrowDown: on + 1, ArrowUp: on - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); all[to]?.focus(); }
    else if (row?.open !== undefined && e.key === (row.open ? 'ArrowLeft' : 'ArrowRight')) { e.preventDefault(); setTurned((t) => ({ ...t, [row.id]: !row.open })); }
  };
  const box = useRef<HTMLInputElement>(null);
  const pick = (h: Hit) => { setTurned((t) => ({ ...t, [componentOf(h.story)]: true, [slug(h.path[0])]: true })); setFind(''); box.current?.blur(); api.selectStory(h.story); };
  const searchKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { if (find) { e.stopPropagation(); setFind(''); } else box.current?.blur(); }
    else if (e.key === 'Enter') { if (hits[at]) pick(hits[at]); }
    // The list has to be back before the browser looks for the next place to go to.
    else if (e.key === 'Tab') setTyping(false);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); setAt((i) => (e.key === 'ArrowDown' ? i + 1 : Math.max(i, 0) - 1 + hits.length) % hits.length); }
  };
  const marked = (text: string): ReactNode => (words.length ? text.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i')).map((t, i) => (i % 2 ? <mark key={i}>{t}</mark> : t)) : text);

  return (
    <nav className="sb-side" aria-label="Storybook sidebar">
      <div className="sb-brand"><b>EventBookings</b><i aria-hidden="true"><CogIcon size={14} /></i><button type="button" className="sb-close" aria-label="Close stories" onClick={onClose}><CloseIcon size={14} /></button></div>
      <div className="sb-find">
        <label>
          <SearchIcon size={14} />
          <input ref={box} type="text" role="combobox" aria-expanded={searching} aria-controls="sb-found" aria-activedescendant={hits[at] && searching ? `sb-found-${at}` : undefined} aria-label="Find components" value={find} placeholder={typing ? 'Type to find...' : 'Find components'} autoComplete="off" spellCheck={false} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => setFind(e.target.value)} onKeyDown={searchKeys} />
          {!searching && <kbd aria-hidden="true">⌃ K</kbd>}
        </label>
        {find && <button type="button" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => { setFind(''); box.current?.focus(); }}><CloseIcon size={14} /></button>}
        <i aria-hidden="true"><FilterIcon size={14} /></i>
      </div>
      {searching ? (
        <div className="sb-tree">
          {!words.length && <p className="sb-seen">Recently opened</p>}
          <ol id="sb-found" role="listbox" aria-label="Stories found" onMouseDown={(e) => e.preventDefault()}>
            {hits.map((h, i) => <li key={h.id} id={`sb-found-${i}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => pick(h)}>{h.kind === 'story' ? <BookmarkHollowIcon size={14} viewBox="0 0 14 14" data-kind="story" /> : <ComponentIcon size={14} />}<div>{marked(h.name)}<small>{h.path.map((t, n) => <span key={n}>{marked(t)}</span>)}</small></div></li>)}
          </ol>
          {!hits.length && !!words.length && <p className="sb-none"><b>No components found</b>Find components by name or path.</p>}
        </div>
      ) : (
        <div className="sb-tree" onKeyDown={keys}>
          {rows.map((r) => (
            <div key={r.id} className="sb-row" data-item-id={r.id} data-nodetype={r.kind} data-on={r.id === story || undefined}>
              <button type="button" aria-expanded={r.open} aria-current={r.id === story || undefined} onClick={() => press(r)}>
                {r.kind === 'component' && <ComponentIcon size={14} />}{r.kind === 'story' ? <BookmarkHollowIcon size={14} viewBox="0 0 14 14" /> : <Chevron open={r.open} />}<span>{r.text}</span><EllipsisIcon size={14} className="sb-dots" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </nav>
  );
}

/** One story on its own, with Storybook's toolbar and the button that the addon puts in it. */
function Preview({ story }: { story: string }) {
  const api = useStorybookApi(), { internal_index } = useStorybookState(), entry = internal_index.entries[story];
  const left = [SyncIcon, GridIcon, PhotoIcon, RulerIcon, OutlineIcon, GrowIcon], right = [ExpandIcon, EditorIcon];
  return (
    <div className="sb-preview">
      <div className="sb-tools">
        {left.map((Icon, i) => <i key={i} aria-hidden="true"><Icon size={14} /></i>)}
        <button type="button" style={toolStyle} title="Open your journeys (J)" onClick={() => turn(api)}><ShareAltIcon /> Journeys</button>
        <span /><i aria-hidden="true"><PopOutIcon size={14} /></i><b className="sb-zoom" aria-hidden="true">{100}%</b>{right.map((Icon, i) => <i key={i} aria-hidden="true"><Icon size={14} /></i>)}
      </div>
      {entry ? <iframe key={story} title={`${entry.title.split('/').pop()}, ${entry.name}`} src={storyUrl(story)} /> : <p>This story isn’t there.</p>}
    </div>
  );
}
