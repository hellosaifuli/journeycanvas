/** Storybook's own window, drawn for the demo: the sidebar, the page of one story, and the place where the addon's page opens. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { BookmarkHollowIcon, ChevronSmallDownIcon, ChevronSmallRightIcon, CloseIcon, CogIcon, ComponentIcon, EditorIcon, ExpandIcon, FilterIcon, GridIcon, GrowIcon, MenuIcon, OutlineIcon, PhotoIcon, PopOutIcon, RulerIcon, SearchIcon, ShareAltIcon, SyncIcon } from '@storybook/icons';
import { Page } from 'addon/page/Page';
import { rememberStory, toolStyle } from 'addon/page/entry';
import { storyUrl } from 'addon/page/Live';
import { PAGE_URL } from 'addon/protocol';
import { useStorybookApi, useStorybookState } from './manager-api';
import type { Entry } from './manager-api';

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export function Storybook({ round }: { round: number }) {
  const { path } = useStorybookState(), [sheet, setSheet] = useState(false);
  const root = useRef<HTMLDivElement>(null), menu = useRef<HTMLButtonElement>(null), was = useRef(false);
  const story = path.startsWith('/story/') ? path.slice(7) : '';
  useEffect(() => { setSheet(false); }, [path]);
  // On a phone the sidebar is a sheet: the keyboard goes into it and back out again.
  useEffect(() => { if (sheet) root.current?.querySelector<HTMLElement>('.sb-close')?.focus({ preventScroll: true }); else if (was.current) menu.current?.focus({ preventScroll: true }); was.current = sheet; }, [sheet]);
  return (
    <div className="sb" ref={root} data-sheet={sheet || undefined} onKeyDown={(e) => { if (sheet && e.key === 'Escape') { e.stopPropagation(); setSheet(false); } }}>
      <Sidebar story={story} onClose={() => setSheet(false)} />
      <div className="sb-main" inert={sheet}>{path.startsWith(PAGE_URL) ? <Page key={round} /> : <Preview story={story} />}</div>
      <button ref={menu} type="button" className="sb-menu" aria-expanded={sheet} inert={sheet} onClick={() => setSheet(true)}><MenuIcon size={14} />EventBookings stories</button>
      {sheet && <div className="sb-veil" onClick={() => setSheet(false)} />}
    </div>
  );
}

interface Row { id: string; kind: 'root' | 'component' | 'story'; text: string; open?: boolean }

function Sidebar({ story, onClose }: { story: string; onClose: () => void }) {
  const api = useStorybookApi(), { internal_index } = useStorybookState(), entries = internal_index.entries;
  const [find, setFind] = useState(''), [turned, setTurned] = useState<Record<string, boolean>>({});
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const isOpen = (id: string, or: boolean) => (words.length ? true : turned[id] ?? or);
  const rows = useMemo(() => {
    const out: Row[] = [], tree = new Map<string, Map<string, Entry[]>>();
    for (const e of Object.values(entries)) {
      if (!words.every((w) => `${e.title} ${e.name}`.toLowerCase().includes(w))) continue;
      const [group, part] = e.title.split('/'), parts = tree.get(group) ?? new Map<string, Entry[]>();
      tree.set(group, parts.set(part, [...(parts.get(part) ?? []), e]));
    }
    for (const [group, parts] of tree) {
      const open = isOpen(slug(group), true);
      out.push({ id: slug(group), kind: 'root', text: group, open });
      if (open) for (const [part, list] of parts) {
        const id = list[0].id.split('--')[0], shown = isOpen(id, list.some((s) => s.id === story));
        out.push({ id, kind: 'component', text: part, open: shown });
        if (shown) for (const s of list) out.push({ id: s.id, kind: 'story', text: s.name });
      }
    }
    return out;
  }, [entries, find, turned, story]);

  const press = (r: Row) => {
    if (r.kind === 'story') return api.selectStory(r.id);
    setTurned((t) => ({ ...t, [r.id]: !r.open }));
    // Storybook opens the first story together with its component. On a phone it only opens the list.
    if (r.kind === 'component' && !r.open && !matchMedia('(max-width:860px)').matches) api.selectStory(Object.keys(entries).find((id) => id.startsWith(`${r.id}--`))!);
  };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')], at = all.indexOf(e.target as HTMLElement), row = rows[at];
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); all[to]?.focus(); }
    else if (row?.open !== undefined && e.key === (row.open ? 'ArrowLeft' : 'ArrowRight')) { e.preventDefault(); setTurned((t) => ({ ...t, [row.id]: !row.open })); }
  };

  return (
    <nav className="sb-side" aria-label="Storybook sidebar">
      <div className="sb-brand"><b>EventBookings</b><CogIcon size={14} /><button type="button" className="sb-close" aria-label="Close stories" onClick={onClose}><CloseIcon size={14} /></button></div>
      <label className="sb-find"><SearchIcon size={14} /><input type="search" value={find} placeholder="Find components" aria-label="Find components" autoComplete="off" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && find) { e.stopPropagation(); setFind(''); } }} /><kbd aria-hidden="true">⌃ K</kbd><FilterIcon size={14} /></label>
      <div className="sb-tree" onKeyDown={keys}>
        {rows.map((r) => (
          <div key={r.id} className="sb-row" data-item-id={r.id} data-nodetype={r.kind} data-on={r.id === story || undefined}>
            <button type="button" aria-expanded={r.open} aria-current={r.id === story || undefined} onClick={() => press(r)}>
              {r.kind === 'root' && (r.open ? <ChevronSmallDownIcon size={8} /> : <ChevronSmallRightIcon size={8} />)}
              {r.kind === 'component' && <ComponentIcon size={14} />}{r.kind === 'story' && <BookmarkHollowIcon size={14} />}<span>{r.text}</span>
            </button>
          </div>
        ))}
        {!rows.length && <p><b>No components found</b>Find components by name or path.</p>}
      </div>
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
        <button type="button" style={toolStyle} title="Open your journeys (J)" onClick={() => { rememberStory(api); api.navigate(PAGE_URL); }}><ShareAltIcon /> Journeys</button>
        <span /><i aria-hidden="true"><PopOutIcon size={14} /></i><b aria-hidden="true">100%</b>{right.map((Icon, i) => <i key={i} aria-hidden="true"><Icon size={14} /></i>)}
      </div>
      {entry ? <iframe key={story} title={`${entry.title.split('/').pop()}, ${entry.name}`} src={storyUrl(story)} /> : <p>This story isn’t there.</p>}
    </div>
  );
}
