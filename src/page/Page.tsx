/** The Journeys page: the bar on top, the canvas or play mode, and one side panel at a time. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, ReactNode } from 'react';
import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { AddIcon, AlertIcon, ArrowLeftIcon, ChevronSmallDownIcon, CloseIcon, EditIcon, EllipsisIcon, GridIcon, LightningIcon, PassedIcon, PlayIcon, ShareIcon, SidebarAltIcon, StopIcon, TimeIcon, TrashIcon, UndoIcon, WandIcon } from './icons';
import { approvalStatus, arrange, findGaps, inRows, resize, screenName, undoPatch } from '../journey';
import type { Comment, Patch, Size, Story } from '../journey';
import { PAGE_URL } from '../protocol';
import { AddScreens } from './AddScreens';
import { Button, Popover, covered, keyText, keyboard, many, stillTyping, typing, useKeys } from './bits';
import type { Press } from './bits';
import { Canvas } from './Canvas';
import type { CanvasHandle, Pin, Selection } from './Canvas';
import { Inspector } from './Inspector';
import { Agents, Approval, Comments, Fix, NewComment, Panel, isCertain, isReview } from './Panels';
import type { PanelName, Review } from './Panels';
import { Pointers, useOthers } from './Others';
import { NotHere, Unsaved, unreadText } from './Notices';
import { Play } from './Play';
import { Share } from './Share';
import { GetStarted, NewJourney, Welcome, useStart } from './Start';
import type { Step } from './Start';
import { Help, Tools } from './Tools';
import type { Tool } from './Tools';
import { along, lastJourney, lastStory, rememberJourney } from './entry';
import { colorsIn, styles } from './styles';
import { nextSize } from './tree';
import { useSidebarDrag, useStoryDrag } from './useStoryDrag';
import { useClients } from './useClients';
import { useJourneys, useStories } from './useJourneys';

/** From this width on, the panel for what is chosen has its own place beside the canvas. */
const WIDE = 900, ASIDE = 'journey-canvas/panel';

/** `versions`: what is in the panel with the older versions, on a shared page that has them. */
export function Page({ versions }: { versions?: { panel: ReactNode; open?: boolean } }) {
  const api = useStorybookApi() as any, { path, theme } = useStorybookState() as any;
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void }; bad?: boolean; /** Also in another journey. */ stays?: boolean }>();
  const data = useJourneys(useCallback((text: string) => setToast({ text, bad: true }), []));
  const { stories, loaded, unread } = useStories();
  const { journeys, readOnly, reviewing } = data, mayComment = !readOnly || !!reviewing;

  // The address says which journey is open: /journeys/order-a-snack, or /journeys/order-a-snack/play/cart.
  const [asked, mode, step] = String(path ?? '').slice(PAGE_URL.length).split('/').map((p) => { try { return decodeURIComponent(p); } catch { return ''; } });
  const slugs = Object.keys(journeys).sort((a, b) => journeys[a].name.localeCompare(journeys[b].name));
  const here = (s: string) => Object.hasOwn(journeys, s) || Object.hasOwn(data.broken, s), names = useRef(new Map<string, string>()), deleting = useRef<string>(undefined);
  // Only an address without a name opens the journey you had open last, or the first one. Another journey than the one you asked for would be mistaken for it.
  const slug = here(asked) ? asked : !asked || asked === deleting.current ? (journeys[lastJourney()] ? lastJourney() : slugs[0]) ?? Object.keys(data.broken)[0] : undefined, lost = !!asked && !slug && data.ready;
  const journey = slug && Object.hasOwn(journeys, slug) ? journeys[slug] : undefined;
  const clients = useClients({ slug, journey, project: data.project, readOnly, edit: data.edit });
  if (journey) names.current.set(slug!, journey.name);
  useEffect(() => { if (!asked) deleting.current = undefined; }, [asked]);
  const playing = mode === 'play' && !!journey?.screens.length;
  const go = useCallback((to: string, rest = '', replace = false) => api.navigate(along(api, `${PAGE_URL}${encodeURIComponent(to)}${rest}`), { replace }), []);
  // The address always says which journey it is, so that a copied one leads there too.
  useEffect(() => { if (!asked && journey) go(slug!, '', true); }, [asked, slug, !journey]);

  const [panel, setPanel] = useState<PanelName | null>(versions?.open ? 'versions' : null);
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>('move'), commenting = tool === 'comment', setCommenting = (on: boolean) => setTool(on ? 'comment' : 'move');
  /** The panel for what is chosen. It stands beside the canvas when there is room, and lies over it when somebody asks for it in a narrow window. */
  const [aside, setAside] = useState(() => { try { return localStorage.getItem(ASIDE) !== 'off'; } catch { return true; } }), [wide, setWide] = useState(true), [over, setOver] = useState(false);
  const [keys, setKeys] = useState(false), [hint, setHint] = useState(false), [naming, setNaming] = useState(0);
  /** The spot for a new comment, and whether it is written right there or in the panel. */
  const [pin, setPin] = useState<Pin>(), [there, setThere] = useState(false);
  const [activeComment, setActiveComment] = useState<string>();
  const [replacing, setReplacing] = useState<string>();
  const [menu, setMenu] = useState<'journeys' | 'more' | 'new' | 'share' | null>(null);
  const [zoom, setZoom] = useState({ at: 1, all: true });
  const [pointed, setPointed] = useState<string>();
  const others = useOthers(playing ? undefined : slug, data.user, readOnly);
  const menuAt = useRef(8), canvas = useRef<CanvasHandle>(null), body = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);

  useEffect(() => { setSelection(null); setTool('move'); setPin(undefined); setActiveComment(undefined); setReplacing(undefined); setHint(false); }, [slug]);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setWide(e.contentRect.width >= WIDE));
    setWide(body.current!.clientWidth >= WIDE);
    watch.observe(body.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (journey) rememberJourney(slug!); }, [slug, !journey]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(undefined), toast.action ? 9000 : 6000); return () => clearTimeout(t); } }, [toast]);
  // What it says is about the journey that was open.
  const before = useRef(slug);
  useEffect(() => { if (before.current && before.current !== slug) setToast((t) => (t?.stays ? t : undefined)); before.current = slug; }, [slug]);
  // A message at the bottom would cover the buttons of the screen being played.
  useEffect(() => { if (playing) setToast(undefined); }, [playing]);
  // Somebody else can remove what is selected here.
  useEffect(() => {
    if (!journey || !selection) return;
    if ('link' in selection) { if (!journey.links.some((l) => l.id === selection.link)) setSelection(null); return; }
    const left = selection.screens.filter((id) => journey.screens.some((s) => s.id === id));
    if (left.length !== selection.screens.length) setSelection(left.length ? { screens: left } : null);
  }, [journey]);

  // Some buttons take themselves away, such as Resolve and Approve. Then the keys go on in the same part of the page.
  const last = useRef<{ el: Element; part: string }>(undefined), pressed = useRef('');
  const focused = (e: FocusEvent) => { const part = ['.jc-pop', '.jc-panel', '.jc-play', '.jc-toast', '.jc-tip', '.jc-canvas'].find((p) => e.target.closest(p)); last.current = part && part !== '.jc-pop' ? { el: e.target, part } : undefined; };
  const usable = (el: Element) => el.isConnected && !el.matches(':disabled');
  const blurred = (e: FocusEvent) => { if (usable(e.target)) last.current = undefined; };
  useLayoutEffect(() => {
    const was = last.current;
    if (!was || document.activeElement !== document.body || usable(was.el)) return;
    // Somebody else can resolve the comment you are answering. What you go on typing then isn't meant as shortcuts.
    if (typing({ target: was.el }) && pressed.current.length === 1) keyboard.lost = Date.now();
    const to = was.part === '.jc-panel' ? [was.part, '.jc-canvas'] : was.part === '.jc-play' && !playing ? ['.jc-btn-play'] : ['.jc-play', '.jc-canvas', '.jc-panel'];
    to.map((part) => page.current?.querySelector<HTMLElement>(part)).find(Boolean)?.focus({ preventScroll: true });
  });

  // Before the first line nothing is connected, and nobody has to be told that about each screen.
  const gaps = useMemo(() => (!journey ? [] : loaded ? findGaps(journey, stories).filter((g) => g.kind !== 'alone' || journey.links.length) : unread ? findGaps(journey, {}).filter((g) => g.kind === 'missing') : []), [journey, stories, loaded, unread]);
  // States are only a suggestion, with or without a story, so they don't count.
  const certain = gaps.filter(isCertain).length;
  const approvals = useMemo(() => (journey ? approvalStatus(journey, data.prints, !unread) : []), [journey, data.prints, unread]);
  const unresolved = journey?.comments.filter((c) => !c.done).length ?? 0;
  const edit = (patch: Patch, options?: { undoable?: boolean; join?: boolean }) => {
    if (!slug || !journey) return;
    const adds = (what: 'screens' | 'links') => Object.entries(patch[what] ?? {}).some(([id, now]) => now && !journey[what].some((o) => o.id === id));
    if (adds('screens')) start.did('add');
    if (adds('links')) start.did('connect');
    data.edit(slug, patch, options);
  };
  /** Comments aren't undone with the rest. On a shared page they go to the server. */
  const say = (patch: Patch) => { if (reviewing) return reviewing.send(patch); clients.edited(patch); edit(patch, { undoable: false }); };
  /** Undo and redo leave the work of others alone, and say so when that keeps something. */
  const travel = (way: 'undo' | 'redo') => {
    const { screens = [], kept = [], stuck } = data[way](slug!) ?? {}, one = journey?.screens.find((s) => s.id === kept[0]);
    // The next key is for what came back or moved.
    if (screens.length) setSelection({ screens });
    if (kept.length) setToast({ text: kept.length === 1 && one ? `“${screenName(one, stories)}” stays, because somebody added to it since.` : `${kept.length} screens stay, because somebody added to them since.` });
    else if (stuck) setToast({ text: 'Somebody else changed this since, so it stays as it is.' });
  };
  /** The comments on a screen go with it, and nobody would notice. */
  const editCanvas = (patch: Patch) => {
    edit(patch);
    const gone = journey!.screens.filter((s) => patch.screens?.[s.id] === null), lost = journey!.comments.filter((c) => gone.some((s) => s.id === c.screen)).length, back = lost ? undoPatch(journey!, patch) : {};
    if (lost) setToast({
      text: gone.length === 1 ? `“${screenName(gone[0], stories)}” was removed with ${lost === 1 ? 'its comment' : `its ${lost} comments`}.` : `${gone.length} screens were removed with ${many(lost, 'comment')}.`,
      action: { label: gone.length === 1 ? 'Bring it back' : 'Bring them back', run: () => { edit(back); setToast(undefined); } },
    });
  };
  const inspect = !playing && !panel && !!journey && (wide ? aside : over);
  const toggleAside = () => { if (!wide) return setOver(!over); setAside(!aside); try { localStorage.setItem(ASIDE, aside ? 'off' : 'on'); } catch { /* private window */ } };

  /* What a new person has done, for the list that ticks itself. */
  const start = useStart(readOnly, { add: !!journey?.screens.length, connect: !!journey?.links.length }, journey && slug);
  // Opening Play is enough where there is nowhere to go.
  const stuck = playing && !journey?.links.length;
  useEffect(() => { if (stuck) start.did('play'); }, [stuck]);
  useEffect(() => { if (panel === 'fix') start.did('missing'); if (panel === 'comments' && readOnly) start.did('read'); if (approvals.some((a) => a.by === data.user)) start.did('approve'); }, [panel, approvals]);
  useEffect(() => { if (journey?.links.length) setHint(false); }, [journey?.links.length]);
  // Two screens and no line yet: that's when it helps to see how they connect.
  const fresh = !readOnly && start.open && journey?.screens.length === 2 && !journey.links.length;
  useEffect(() => { if (fresh) setHint(true); }, [fresh]);
  const takeStep = (step: Step) => {
    setHint(false);
    if (step === 'add') open('add');
    else if (step === 'connect') { open(null); setSelection(null); canvas.current?.fit(); setHint((journey?.screens.length ?? 0) > 1); }
    else if (step === 'play') { if (journey?.screens.length) play(); }
    else if (step === 'missing') open('fix');
    else if (step === 'comment') { open(null); if (journey?.screens.length) setTool('comment'); }
    else if (step === 'approve') open('approval');
    else if (step === 'look') { start.did('look'); canvas.current?.real(); }
    else open('comments');
  };
  const play = (from = '') => { setTool('move'); go(slug!, `/play${from && `/${from}`}`); };
  const stop = () => { setCommenting(false); setPin(undefined); go(slug!); };

  const show = (screen: string) => (playing ? go(slug!, `/play/${screen}`) : canvas.current?.show(screen));
  /** In a narrow window the panel lies over the canvas, so it makes room for what it points at. */
  const makeRoom = () => { if (body.current && body.current.clientWidth <= 680) { setPanel(null); setOver(false); } };
  const showBehind = (screen: string) => { makeRoom(); show(screen); };
  const open = (name: PanelName | null) => { setReplacing(undefined); setPin(undefined); setPanel(name); };

  const pickStory = (screen: string) => { setReplacing(screen); setPanel('add'); };
  const addStory = (story: string) => {
    const target = replacing && journey?.screens.find((s) => s.id === replacing), here = journey!.screens.filter((s) => s.story === story);
    if (target) {
      edit({ screens: { [target.id]: { ...target, story, missing: undefined, note: undefined } } });
      setReplacing(undefined);
      setPanel(null);
      setSelection({ screens: [target.id] });
    } else if (here.length) {
      // One that is here already is shown, and the next one when it is here more often.
      const at = here.findIndex((s) => selection && 'screens' in selection && selection.screens.includes(s.id));
      makeRoom();
      canvas.current?.show(here[(at + 1) % here.length].id, true);
    } else canvas.current?.add(story);
  };
  const overCanvas = (e: { clientX: number; clientY: number }) => !!(document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.jc-canvas');
  const drag = useStoryDrag((story, e) => { if (overCanvas(e)) canvas.current?.add(story.id, e); });
  useSidebarDrag(!!journey && !playing && !readOnly, stories, drag.start, (id) => api.selectStory(id));

  const startPin = (p: Pin) => {
    // On a phone the keyboard would cover a box beside the pin, so there it is written at the top of the panel, as in Play.
    const small = playing || body.current!.clientWidth <= 680;
    setPin(p); setThere(!small); setActiveComment(undefined); setCommenting(false);
    if (small) setPanel('comments');
  };
  const pressComment = (id: string) => { setActiveComment(id); setPin(undefined); setPanel('comments'); };

  const deleteComment = (c: Comment) => {
    if (reviewing) return void reviewing.send({ comments: { [c.id]: null } }).then(() => setToast({ text: 'The comment was deleted.' }), () => {});
    edit({ comments: { [c.id]: null } }, { undoable: false });
    setToast({ text: 'The comment was deleted.', action: { label: 'Bring it back', run: () => { edit({ comments: { [c.id]: c } }, { undoable: false }); setToast(undefined); } } });
  };

  /** Screens chosen on the first page. They go on the canvas as soon as the new journey is here. */
  const seeds = useRef<{ slug: string; stories: string[] }>(undefined);
  const create = async (name: string, size: Size, picked: string[]) => {
    const made = await data.create(name, size);
    setMenu(null);
    if (picked.length) seeds.current = { slug: made.slug, stories: picked };
    go(made.slug);
    setPanel(picked.length ? null : 'add');
  };
  useEffect(() => {
    const seed = seeds.current, made = seed && journeys[seed.slug];
    if (!made) return;
    seeds.current = undefined;
    // A journey starts with these, so there is nothing to undo.
    data.edit(seed.slug, { screens: Object.fromEntries(inRows(seed.stories, made.size).map((s) => [s.id, s])) }, { undoable: false });
    start.did('add');
  });
  const remove = async () => {
    if (!slug || !journey) return;
    const name = journey.name;
    setMenu(null);
    deleting.current = slug;
    try { await data.remove(slug); } catch { deleting.current = undefined; return; }
    go('');
    setToast({ text: `“${name}” was deleted.`, stays: true, action: { label: 'Bring it back', run: () => { void data.restore(slug).then(() => go(slug)); setToast(undefined); } } });
  };

  const key = (e: Press) => {
    pressed.current = e.key;
    if (stillTyping(e)) return;
    if (typing(e) || !slug || playing) return;
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !readOnly) { used(); travel(e.shiftKey ? 'redo' : 'undo'); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') { used(); toggleAside(); return; }
    if (covered(e)) return;
    // Copying is for the text that somebody marked, such as in a comment. A plus needs Shift on many keyboards.
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (!e.shiftKey || e.key === '+') && !('cx'.includes(e.key.toLowerCase()) && getSelection()?.toString())) { if (canvas.current?.command(e.key.toLowerCase())) used(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && (tool !== 'move' || hint)) { used(); setTool('move'); setHint(false); return; }
    if (!(e.target as Element).closest('.jc-canvas')) canvas.current?.key(e);
  };
  // On a fresh page the keyboard is nowhere yet. Then the mouse says that a key is for here, except to zoom, which the browser does too.
  // Storybook listens on the document, so this comes first.
  const loose = useRef(key);
  loose.current = key;
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => { if (e.target === document.body && !e.defaultPrevented && !/^[-+=0]$/.test(e.key) && document.querySelector('.jc:hover')) loose.current(e); };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);
  useKeys((k) => {
    if (!slug || !journey || playing) return false;
    const some = journey.screens.length > 0, to = ({ v: 'move', h: 'hand', x: 'connect', c: 'comment' } as Record<string, Tool>)[k.toLowerCase()];
    if (k === '?') setKeys(!keys);
    else if (to) { if ((to === 'connect' && readOnly) || (to === 'comment' && !mayComment) || ((to === 'connect' || to === 'comment') && !some)) return false; setTool(tool === to ? 'move' : to); }
    else if (k === 'f' && !readOnly) open(panel === 'add' ? null : 'add');
    else if (k === 'p' && some) play();
    else return false;
    return true;
  });

  const dark = theme.base === 'dark', vars = useMemo(() => colorsIn(theme), [theme]);

  // One button says where the journey stands, and opens the panel at what needs a look first.
  const status = approvals.some((a) => a.current) || reviewing?.approvals.length ? 'ok' : approvals.some((a) => a.unsure) ? 'unsure' : approvals.length ? 'old' : 'none', alert = status === 'old' || !!unread;
  const next: Review = status === 'old' || status === 'unsure' ? 'approval' : certain || (!journey?.links.length && (journey?.screens.length ?? 0) > 1) ? 'fix' : unresolved ? 'comments' : 'approval';
  const waiting = [unread && `Can’t be checked right now, ${unreadText(unread)!.slice(0, -1)}`, certain && `${certain} missing`, unresolved && many(unresolved, 'open comment')].filter(Boolean).join(', ');
  const openMenu = (name: 'journeys' | 'more') => (e: MouseEvent<HTMLElement>) => { menuAt.current = e.currentTarget.offsetLeft; setMenu(menu === name ? null : name); };
  const bar = (
    <header className="jc-top">
      <div className="jc-top-side">
        {!playing && <Button className="jc-back" icon={<ArrowLeftIcon size={13} />} title="Back to your stories (J)" onClick={() => api.navigate(along(api, lastStory()))}>Stories</Button>}
        {slug || lost ? (
          <button type="button" className="jc-switch" aria-haspopup="dialog" aria-expanded={menu === 'journeys'} onClick={openMenu('journeys')}>
            <b>{journey?.name ?? slug ?? 'Journeys'}</b><ChevronSmallDownIcon size={10} />
          </button>
        ) : <b className="jc-title">Journeys</b>}
        {journey && !readOnly && <Button icon={<EllipsisIcon size={13} />} aria-label="More for this journey" title="More" aria-haspopup="dialog" aria-expanded={menu === 'more'} onClick={openMenu('more')} />}
        <Unsaved why={data.unsaved} />
        {readOnly && !reviewing && <span className="jc-tag" title="This Storybook is built. Open Storybook on your computer to make changes.">View only</span>}
      </div>
      {journey && (
        <div className="jc-top-side">
          <Button
            className="jc-review" data-status={alert ? 'old' : status} data-open={(status === 'ok' && !!waiting) || undefined} on={isReview(panel)} count={status === 'none' || status === 'unsure' ? certain + unresolved : 0} title={waiting || 'What’s missing, comments and approval'}
            aria-label={`Review${status === 'ok' ? ', approved' : status === 'old' ? ', out of date' : ''}${waiting && `: ${waiting}`}`}
            icon={status === 'ok' ? <PassedIcon size={13} /> : alert ? <AlertIcon size={13} /> : undefined} onClick={() => open(isReview(panel) ? null : next)}
          >{status === 'ok' ? 'Approved' : status === 'old' ? 'Out of date' : 'Review'}</Button>
          {versions && <Button className="jc-versions" icon={<TimeIcon size={13} />} on={panel === 'versions'} onClick={() => open(panel === 'versions' ? null : 'versions')}>Versions</Button>}
          <Button className="jc-share-open" icon={<ShareIcon size={13} />} aria-haspopup="dialog" aria-expanded={menu === 'share'} onClick={() => setMenu(menu === 'share' ? null : 'share')}>Share</Button>
          {!playing && !wide && <Button icon={<SidebarAltIcon size={13} />} aria-label="Details" title="Details" on={over && !panel} onClick={() => { setPanel(null); setOver(panel ? true : !over); }} />}
          {/* The same place starts and stops. A double click only starts. */}
          {playing ? <Button kind="play" data-stop icon={<StopIcon size={11} />} aria-label="Stop playing" title="Stop playing (Esc)" onClick={(e) => { if (e.detail < 2) stop(); }}>Stop</Button>
            : <Button kind="play" icon={<PlayIcon size={11} />} disabled={!journey.screens.length} onClick={() => play()}>Play</Button>}
        </div>
      )}
    </header>
  );

  return (
    <div className="jc" ref={page} tabIndex={-1} style={vars} data-dark={dark || undefined} onKeyDown={key} onFocus={focused} onBlur={blurred}>
      <style>{styles}</style>
      {bar}
      <div className="jc-body" ref={body}>
        <main className="jc-main">
          {data.problem ? <Blank title="Journeys can’t load"><p>{data.problem}</p></Blank>
            : !data.ready ? <Blank title=""><p>Loading your journeys</p></Blank>
              : slug && data.broken[slug] ? <Blank title="This journey can’t be opened"><p><code>{slug}.journey.json</code></p><p>{data.broken[slug]}</p><p>Fix the file and it opens here by itself.</p></Blank>
                : lost ? <NotHere asked={asked} name={names.current.get(asked)} journeys={journeys} slugs={slugs} onOpen={go} readOnly={readOnly} />
                : !journey ? (readOnly ? <Blank title="No journeys yet"><p>Open Storybook on your computer to make the first one.</p></Blank> : (
                  <Welcome stories={stories} onCreate={create} onAgents={() => open('agents')} />
                )) : playing ? (
                  <Play
                    journey={journey} stories={stories} at={step} readOnly={readOnly} mayComment={mayComment} commenting={commenting} activeComment={activeComment} draftPin={pin}
                    onAt={(id) => { start.did('play'); go(slug!, `/play/${id}`); }} onClose={stop} onCommenting={setCommenting} onPin={startPin} onComment={pressComment} onReview={() => setPanel('approval')}
                  />
                ) : (
                  <>
                    <Tools
                      tool={tool} onTool={setTool} readOnly={readOnly} mayComment={mayComment} empty={!journey.screens.length} adding={panel === 'add'} onAdd={() => open(panel === 'add' ? null : 'add')}
                      zoom={zoom.at} chosen={!!selection && 'screens' in selection} panels={wide ? aside : over} onPanels={toggleAside}
                      act={(what) => { const c = canvas.current; if (what === 'in') c?.zoom(1); else if (what === 'out') c?.zoom(-1); else if (what === 'fit') c?.fit(); else if (what === 'chosen') c?.chosen(); else c?.real(); }}
                    />
                    <Canvas
                      key={slug} ref={canvas} slug={slug!} journey={journey} stories={stories} storiesLoaded={loaded} readOnly={readOnly} mayComment={mayComment} selection={selection} tool={tool} hint={hint} pointed={pointed} activeComment={activeComment} draftPin={pin}
                      onTool={setTool} onAdd={() => open('add')} onPlay={play} onSelect={setSelection} onEdit={editCanvas} onNudge={(patch) => edit(patch, { join: true })} onPin={startPin} onUnpin={() => setPin(undefined)} onComment={pressComment} onOpenStory={(id) => api.selectStory(id)} onPickStory={pickStory} onView={setZoom} onPoint={others.point}
                      write={pin && there && <NewComment slug={slug!} pin={pin} user={data.user} shared={!!reviewing} onName={data.sign} onEdit={say} onPosted={(id) => { setPin(undefined); if (panel === 'comments') setActiveComment(id); start.did('comment'); }} />}
                    >
                      <Pointers others={others} slug={slug!} journey={journey} />
                    </Canvas>
                    {!journey.screens.length && (
                      <div className="jc-start">
                        <b>Add the first screen</b>
                        {readOnly ? <p>This journey is empty.</p> : <><p>Drag a story here from the sidebar, or pick one from the list.</p><Button kind="solid" onClick={() => open('add')}>Add screens</Button></>}
                      </div>
                    )}
                    {commenting && <p className="jc-tip">Press the spot you want to comment on <Button onClick={() => setCommenting(false)}>Cancel</Button></p>}
                    {(tool === 'connect' || hint) && <p className="jc-tip">{tool === 'connect' ? 'Press a screen, then the next one' : 'Drag the blue dot to the next screen'} <Button onClick={() => { setTool('move'); setHint(false); }}>{tool === 'connect' ? 'Cancel' : 'Got it'}</Button></p>}
                    {start.open && !(inspect && wide) && <div className="jc-corner"><GetStarted start={start} small onStep={takeStep} /></div>}
                    <Help readOnly={readOnly} mayComment={mayComment} start={start.open} onStart={start.again} keys={keys} onKeys={setKeys} />
                  </>
                )}
        </main>

        {inspect && (
          <Inspector
            journey={journey!} stories={stories} readOnly={readOnly} mayComment={mayComment} selection={selection} naming={naming} onClose={wide ? undefined : () => setOver(false)}
            onEdit={edit} onSize={(size) => { edit(resize(journey!, size)); setTimeout(() => canvas.current?.fit(), 40); }} onAdd={() => open('add')} onShow={(id) => { makeRoom(); canvas.current?.show(id, true); }} onPoint={setPointed}
            onLink={(id) => { makeRoom(); canvas.current?.line(id); }} onConnect={(id) => { makeRoom(); canvas.current?.connect(id); }} onPick={pickStory} onOpenStory={(id) => api.selectStory(id)}
            onComment={pressComment} onCommentOn={() => { makeRoom(); setTool('comment'); }} onDuplicate={() => canvas.current?.duplicate()} onRemove={() => canvas.current?.remove()}
          >{start.open && wide && <GetStarted start={start} onStep={takeStep} />}</Inspector>
        )}
        {panel && (journey || panel === 'agents') && !(playing && panel === 'add') && (
          <Panel name={panel} counts={{ fix: certain, comments: unresolved }} onOpen={open} onClose={() => open(null)}>
            {panel === 'agents' ? <Agents /> : panel === 'versions' ? versions?.panel
              : !journey ? null
                : panel === 'add' ? <AddScreens stories={stories} journey={journey} replacing={replacing && journey.screens.some((s) => s.id === replacing) ? screenName(journey.screens.find((s) => s.id === replacing)!, stories) : undefined} onAdd={addStory} onDrag={drag.start} onMissing={() => canvas.current?.addMissing()} />
                  : panel === 'fix' ? <Fix unread={unread} gaps={gaps} journey={journey} stories={stories} readOnly={readOnly} onEdit={edit} onShow={showBehind} onAdded={show} onPickStory={pickStory} />
                    : panel === 'comments' ? <Comments slug={slug!} journey={journey} stories={stories} user={data.user} onName={data.sign} readOnly={readOnly} reviewing={reviewing} active={activeComment} draftPin={there ? undefined : pin} onActive={setActiveComment} onEdit={say} onDelete={deleteComment} onPosted={(id) => { setPin(undefined); setActiveComment(id); start.did('comment'); }} onCancel={() => setPin(undefined)} onStart={() => { makeRoom(); setCommenting(true); }} onShow={show} />
                      : <Approval unread={unread} journey={journey} stories={stories} prints={data.prints} clients={clients.approvals} gaps={gaps} user={data.user} onName={data.sign} readOnly={readOnly} reviewing={reviewing} onApprove={() => data.approve(slug!, data.user).then(() => setToast({ text: `Approved. Commit ${slug}.journey.json to share it.` }))} onWithdraw={(by) => { void data.withdraw(slug!, by).catch(() => {}); }} onShow={showBehind} />}
          </Panel>
        )}

        {menu === 'journeys' && (
          <Popover x={menuAt.current} y={4} label="Journeys" onClose={() => setMenu(null)} className="jc-menu">
            <div className="jc-pop-list">
              {slugs.map((s) => <button key={s} type="button" data-row data-first={s === slug || undefined} className="jc-row" aria-current={s === slug || undefined} onClick={() => { setMenu(null); if (s === slug) setSelection(null); else go(s); }}><span>{journeys[s].name}</span><em>{many(journeys[s].screens.length, 'screen')}</em></button>)}
              {Object.keys(data.broken).map((s) => <button key={s} type="button" data-row data-first={s === slug || undefined} className="jc-row" aria-current={s === slug || undefined} onClick={() => { setMenu(null); go(s); }}><span>{s}</span><em>can’t be opened</em></button>)}
            </div>
            {!readOnly && <button type="button" data-row className="jc-row jc-row-add" onClick={() => setMenu('new')}><AddIcon size={12} /> New journey</button>}
          </Popover>
        )}
        {menu === 'new' && <Popover x={menuAt.current} y={4} label="New journey" onClose={() => setMenu(null)} className="jc-menu"><NewJourney like={nextSize(journeys, journey ? slug : lastJourney())} onCreate={create} /></Popover>}
        {menu === 'more' && journey && (
          <Popover x={menuAt.current} y={4} label="More for this journey" onClose={() => setMenu(null)} className="jc-menu">
            <div className="jc-more">
              {!playing && <button type="button" data-row data-first className="jc-row" onClick={() => { setMenu(null); setSelection(null); setPanel(null); if (wide) setAside(true); else setOver(true); setNaming(naming + 1); }}><EditIcon size={13} /> Rename</button>}
              <button type="button" data-row className="jc-row" disabled={!data.canUndo(slug!)} onClick={() => travel('undo')}><UndoIcon size={13} /> Undo <kbd>{keyText('mod Z')}</kbd></button>
              <button type="button" data-row className="jc-row jc-flip" disabled={!data.canRedo(slug!)} onClick={() => travel('redo')}><UndoIcon size={13} /> Redo <kbd>{keyText('mod shift Z')}</kbd></button>
              {!playing && <button type="button" data-row className="jc-row" disabled={journey.screens.length < 2} onClick={() => { setMenu(null); edit(arrange(journey)); setTimeout(() => canvas.current?.fit(), 40); }}><GridIcon size={13} /> Tidy up the canvas</button>}
              <button type="button" data-row className="jc-row" onClick={() => { setMenu(null); open('agents'); }}><LightningIcon size={13} /> AI agents</button>
              <p className="jc-soon"><TimeIcon size={13} /> Version history <span>Coming soon</span></p>
              <button type="button" data-row className="jc-row jc-row-danger" onClick={remove}><TrashIcon size={13} /> Delete this journey</button>
            </div>
          </Popover>
        )}
        {menu === 'share' && journey && <Share key={slug} slug={slug!} journey={journey} prints={data.prints} stories={stories} rest={along(api, playing ? `/play${step ? `/${step}` : ''}` : '')} online={data.online} project={data.project} readOnly={readOnly} onOnline={data.setOnline} onProject={data.needProject} onClose={() => setMenu(null)} />}
        <div role="status">{toast && <div className="jc-toast" data-bad={toast.bad || undefined}>{toast.text}{toast.action && <button type="button" onClick={toast.action.run}>{toast.action.label}</button>}<button type="button" aria-label="Close message" onClick={() => setToast(undefined)}><CloseIcon size={9} /></button></div>}</div>
        {drag.ghost && <Ghost {...drag.ghost} />}
      </div>
    </div>
  );
}

const Blank = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="jc-blank">{title && <h1>{title}</h1>}{children}</div>;

const Ghost = ({ story, x, y }: { story: Story; x: number; y: number }) => <div className="jc-ghost" style={{ left: x, top: y }}><WandIcon size={11} />{story.title.split('/').pop()}, {story.name}</div>;
