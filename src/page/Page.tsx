/** The Journeys page: the bar on top, the canvas or play mode, and one side panel at a time. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent } from 'react';
import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { AddIcon, AlertIcon, ArrowLeftIcon, ChevronSmallDownIcon, CloseIcon, CommentIcon, EllipsisIcon, GridIcon, LightningIcon, PassedIcon, PlayIcon, ShareIcon, TimeIcon, TrashIcon, UndoIcon, WandIcon, ZoomIcon, ZoomOutIcon } from './icons';
import { SIZES, approvalStatus, arrange, findGaps, screenName, undoPatch } from '../journey';
import type { Comment, Patch, Size, Story } from '../journey';
import { PAGE_URL } from '../protocol';
import { AddScreens } from './AddScreens';
import { Button, Popover, keyboard, many, stillTyping, typing } from './bits';
import { Canvas } from './Canvas';
import type { CanvasHandle, Pin, Selection } from './Canvas';
import { Agents, Approval, Comments, Fix, Panel, isReview } from './Panels';
import type { PanelName, Review } from './Panels';
import { Pointers, useOthers } from './Others';
import { NotHere, Unsaved, unreadText } from './Notices';
import { Play } from './Play';
import { Share } from './Share';
import { along, lastStory } from './entry';
import { styles } from './styles';
import { useSidebarDrag, useStoryDrag } from './useStoryDrag';
import { useJourneys, useStories } from './useJourneys';

export function Page() {
  const api = useStorybookApi() as any, { path, theme } = useStorybookState() as any;
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void }; bad?: boolean }>();
  const data = useJourneys(useCallback((text: string) => setToast({ text, bad: true }), []));
  const { stories, loaded, unread } = useStories();
  const { journeys, readOnly } = data;

  // The address says which journey is open: /journeys/order-a-snack, or /journeys/order-a-snack/play/cart.
  const [asked, mode, step] = String(path ?? '').slice(PAGE_URL.length).split('/').map((p) => { try { return decodeURIComponent(p); } catch { return ''; } });
  const slugs = Object.keys(journeys).sort((a, b) => journeys[a].name.localeCompare(journeys[b].name));
  const here = (s: string) => Object.hasOwn(journeys, s) || Object.hasOwn(data.broken, s), names = useRef(new Map<string, string>()), deleting = useRef<string>(undefined);
  // Only an address without a name opens the first journey. Another journey than the one you asked for would be mistaken for it.
  const slug = here(asked) ? asked : !asked || asked === deleting.current ? slugs[0] ?? Object.keys(data.broken)[0] : undefined, lost = !!asked && !slug && data.ready;
  const journey = slug && Object.hasOwn(journeys, slug) ? journeys[slug] : undefined;
  if (journey) names.current.set(slug!, journey.name);
  useEffect(() => { if (!asked) deleting.current = undefined; }, [asked]);
  const playing = mode === 'play' && !!journey?.screens.length;
  const go = useCallback((to: string, rest = '', replace = false) => api.navigate(along(api, `${PAGE_URL}${encodeURIComponent(to)}${rest}`), { replace }), []);

  const [panel, setPanel] = useState<PanelName | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [commenting, setCommenting] = useState(false);
  const [pin, setPin] = useState<Pin>();
  const [activeComment, setActiveComment] = useState<string>();
  const [replacing, setReplacing] = useState<string>();
  const [menu, setMenu] = useState<'journeys' | 'more' | 'new' | 'share' | null>(null);
  const [zoom, setZoom] = useState({ at: 1, all: true });
  const others = useOthers(playing ? undefined : slug, data.user, readOnly);
  const menuAt = useRef(8), canvas = useRef<CanvasHandle>(null), body = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);

  useEffect(() => { setSelection(null); setCommenting(false); setPin(undefined); setActiveComment(undefined); setReplacing(undefined); }, [slug]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(undefined), toast.action ? 9000 : 6000); return () => clearTimeout(t); } }, [toast]);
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
    const to = was.part === '.jc-panel' ? [was.part] : was.part === '.jc-play' && !playing ? ['.jc-btn-play'] : ['.jc-play', '.jc-canvas', '.jc-panel'];
    to.map((part) => page.current?.querySelector<HTMLElement>(part)).find(Boolean)?.focus({ preventScroll: true });
  });

  const gaps = useMemo(() => (!journey ? [] : loaded ? findGaps(journey, stories) : unread ? findGaps(journey, {}).filter((g) => g.kind === 'missing') : []), [journey, stories, loaded, unread]);
  // States without a story are only a suggestion, so they don't count.
  const certain = gaps.filter((g) => g.kind !== 'states').length;
  const approvals = useMemo(() => (journey ? approvalStatus(journey, data.prints, !unread) : []), [journey, data.prints, unread]);
  const unresolved = journey?.comments.filter((c) => !c.done).length ?? 0;
  const edit = (patch: Parameters<typeof data.edit>[1], options?: { undoable?: boolean }) => slug && data.edit(slug, patch, options);
  /** Undo and redo leave the work of others alone, and say so when that keeps something. */
  const travel = (way: 'undo' | 'redo') => {
    const { kept = [], stuck } = data[way](slug!) ?? {}, one = journey?.screens.find((s) => s.id === kept[0]);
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
  const show = (screen: string) => (playing ? go(slug!, `/play/${screen}`) : canvas.current?.show(screen));
  /** In a narrow window the panel lies over the canvas, so it makes room for what it points at. */
  const makeRoom = () => { if (body.current && body.current.clientWidth <= 680) setPanel(null); };
  const showBehind = (screen: string) => { makeRoom(); show(screen); };
  const open = (name: PanelName | null) => { setReplacing(undefined); setPin(undefined); setPanel(name); };

  const pickStory = (screen: string) => { setReplacing(screen); setPanel('add'); };
  const addStory = (story: string, at?: { clientX: number; clientY: number }) => {
    const target = replacing && journey?.screens.find((s) => s.id === replacing);
    if (target) {
      edit({ screens: { [target.id]: { ...target, story, missing: undefined, note: undefined } } });
      setReplacing(undefined);
      setPanel(null);
      setSelection({ screens: [target.id] });
    } else canvas.current?.add(story, at);
  };
  const overCanvas = (e: { clientX: number; clientY: number }) => !!(document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.jc-canvas');
  const drag = useStoryDrag((story, e) => { if (overCanvas(e)) canvas.current?.add(story.id, e); });
  useSidebarDrag(!!journey && !playing && !readOnly, stories, drag.start, (id) => api.selectStory(id));

  const startPin = (p: Pin) => { setPin(p); setActiveComment(undefined); setCommenting(false); setPanel('comments'); };
  const pressComment = (id: string) => { setActiveComment(id); setPin(undefined); setPanel('comments'); };

  const deleteComment = (c: Comment) => {
    edit({ comments: { [c.id]: null } }, { undoable: false });
    setToast({ text: 'The comment was deleted.', action: { label: 'Bring it back', run: () => { edit({ comments: { [c.id]: c } }, { undoable: false }); setToast(undefined); } } });
  };

  const create = async (name: string, size: Size) => { const made = await data.create(name, size); setMenu(null); go(made.slug); setPanel('add'); };
  const remove = async () => {
    if (!slug || !journey) return;
    const name = journey.name;
    setMenu(null);
    deleting.current = slug;
    try { await data.remove(slug); } catch { deleting.current = undefined; return; }
    go('');
    setToast({ text: `“${name}” was deleted.`, action: { label: 'Bring it back', run: () => { void data.restore(slug).then(() => go(slug)); setToast(undefined); } } });
  };

  const key = (e: KeyboardEvent) => {
    pressed.current = e.key;
    if (stillTyping(e)) return;
    if (typing(e) || !slug || playing) return;
    const used = () => { e.preventDefault(); e.stopPropagation(); };
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !readOnly) { used(); travel(e.shiftKey ? 'redo' : 'undo'); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'c' && !readOnly && journey?.screens.length) { used(); setCommenting((c) => !c); }
    else if (e.key === 'p' && journey?.screens.length) { used(); go(slug, '/play'); }
    else if (e.key === 'Escape' && commenting) { used(); setCommenting(false); }
  };

  const dark = theme.base === 'dark';
  const vars = {
    '--app': theme.appBg, '--surface': theme.appContentBg, '--bar': theme.barBg ?? theme.appContentBg, '--ink': theme.textColor, '--soft': theme.textMutedColor, '--edge': theme.appBorderColor,
    '--font': theme.fontBase, '--mono': theme.fontCode, '--red': dark ? '#ff6a45' : '#d92d0a', '--dot': dark ? 'rgb(255 255 255 / .11)' : 'rgb(27 26 23 / .15)', '--shade': dark ? 'rgb(0 0 0 / .5)' : 'rgb(27 26 23 / .16)',
    colorScheme: dark ? 'dark' : 'light',
  } as CSSProperties;

  // One button says where the journey stands, and opens the panel at what needs a look first.
  const status = approvals.some((a) => a.current) ? 'ok' : approvals.some((a) => a.unsure) ? 'unsure' : approvals.length ? 'old' : 'none', alert = status === 'old' || !!unread;
  const next: Review = status === 'old' || status === 'unsure' ? 'approval' : certain ? 'fix' : unresolved ? 'comments' : 'approval';
  const waiting = [unread && `Can’t be checked right now, ${unreadText(unread)!.slice(0, -1)}`, certain && `${certain} missing`, unresolved && many(unresolved, 'open comment')].filter(Boolean).join(', ');
  const openMenu = (name: 'journeys' | 'more') => (e: MouseEvent<HTMLElement>) => { menuAt.current = e.currentTarget.offsetLeft; setMenu(menu === name ? null : name); };
  const bar = (
    <header className="jc-top">
      <div className="jc-top-side">
        {!playing && <Button icon={<ArrowLeftIcon size={13} />} aria-label="Back to your stories" title="Back to your stories" onClick={() => api.navigate(along(api, lastStory()))} />}
        {slug || lost ? (
          <button type="button" className="jc-switch" aria-haspopup="dialog" aria-expanded={menu === 'journeys'} onClick={openMenu('journeys')}>
            <b>{journey?.name ?? slug ?? 'Journeys'}</b><ChevronSmallDownIcon size={10} />
          </button>
        ) : <b className="jc-title">Journeys</b>}
        {journey && !readOnly && <Button icon={<EllipsisIcon size={13} />} aria-label="More for this journey" title="Name, size, tidy up and AI agents" aria-haspopup="dialog" aria-expanded={menu === 'more'} onClick={openMenu('more')} />}
        <Unsaved why={data.unsaved} />
        {readOnly && <span className="jc-tag" title="This Storybook is built. Open Storybook on your computer to make changes.">View only</span>}
      </div>
      {journey && (
        <div className="jc-top-side">
          <Button
            className="jc-review" data-status={alert ? 'old' : status} data-open={(status === 'ok' && !!waiting) || undefined} on={isReview(panel)} count={status === 'none' || status === 'unsure' ? certain + unresolved : 0} title={waiting || 'What’s missing, comments and approval'}
            aria-label={`Review${status === 'ok' ? ', approved' : status === 'old' ? ', out of date' : ''}${waiting && `: ${waiting}`}`}
            icon={status === 'ok' ? <PassedIcon size={13} /> : alert ? <AlertIcon size={13} /> : undefined} onClick={() => open(isReview(panel) ? null : next)}
          >{status === 'ok' ? 'Approved' : status === 'old' ? 'Out of date' : 'Review'}</Button>
          <Button className="jc-share-open" icon={<ShareIcon size={13} />} aria-haspopup="dialog" aria-expanded={menu === 'share'} onClick={() => setMenu(menu === 'share' ? null : 'share')}>Share</Button>
          {!playing && <Button kind="play" icon={<PlayIcon size={11} />} disabled={!journey.screens.length} onClick={() => { setCommenting(false); go(slug!, '/play'); }}>Play</Button>}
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
                  <Blank title="Connect your screens into a journey">
                    <p>Pick the stories that are whole screens, draw lines between them, and see what’s missing.</p>
                    <NewJourney onCreate={create} />
                    <p>Or <button type="button" className="jc-link" onClick={() => open('agents')}>let your AI agent draft one</button>.</p>
                  </Blank>
                )) : playing ? (
                  <Play
                    journey={journey} stories={stories} at={step} readOnly={readOnly} commenting={commenting} activeComment={activeComment} draftPin={pin}
                    onAt={(id) => go(slug!, `/play/${id}`)} onClose={() => { setCommenting(false); setPin(undefined); go(slug!); }} onCommenting={setCommenting} onPin={startPin} onComment={pressComment} onReview={() => setPanel('approval')}
                  />
                ) : (
                  <>
                    <div className="jc-tools" role="toolbar" aria-label="Canvas tools">
                      {!readOnly && (
                        <>
                          <Button icon={<AddIcon size={13} />} title="Add screens" on={panel === 'add'} onClick={() => open(panel === 'add' ? null : 'add')}>Add screens</Button>
                          <Button icon={<CommentIcon size={13} />} title="Comment on a screen (C)" on={commenting} disabled={!journey.screens.length} onClick={() => setCommenting(!commenting)}>Comment</Button>
                          <hr />
                          <Button icon={<UndoIcon size={13} />} aria-label="Undo" title="Undo" aria-disabled={!data.canUndo(slug!)} onClick={() => travel('undo')} />
                          <Button className="jc-flip" icon={<UndoIcon size={13} />} aria-label="Redo" title="Redo" aria-disabled={!data.canRedo(slug!)} onClick={() => travel('redo')} />
                          <hr />
                        </>
                      )}
                      <Button icon={<ZoomOutIcon size={13} />} aria-label="Zoom out" title="Zoom out (-)" onClick={() => canvas.current?.zoom(-1)} />
                      <output title="100% is the real size">{Math.round(zoom.at * 100)}%</output>
                      <Button icon={<ZoomIcon size={13} />} aria-label="Zoom in" title="Zoom in (+)" onClick={() => canvas.current?.zoom(1)} />
                      <Button className="jc-whole" title={zoom.all ? 'See the screens at their real size (1)' : 'Show every screen (0)'} disabled={!journey.screens.length} onClick={() => (zoom.all ? canvas.current?.real() : canvas.current?.fit())}>{zoom.all ? 'Real size' : 'Show all'}</Button>
                    </div>
                    <Canvas
                      key={slug} ref={canvas} slug={slug!} journey={journey} stories={stories} storiesLoaded={loaded} readOnly={readOnly} selection={selection} commenting={commenting} activeComment={activeComment} draftPin={pin}
                      onSelect={setSelection} onEdit={editCanvas} onPin={startPin} onComment={pressComment} onOpenStory={(id) => api.selectStory(id)} onPickStory={pickStory} onView={setZoom} onPoint={others.point}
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
                  </>
                )}
        </main>

        {panel && (journey || panel === 'agents') && !(playing && panel === 'add') && (
          <Panel name={panel} counts={{ fix: certain, comments: unresolved }} onOpen={open} onClose={() => open(null)}>
            {panel === 'agents' ? <Agents />
              : !journey ? null
                : panel === 'add' ? <AddScreens stories={stories} journey={journey} replacing={replacing && journey.screens.some((s) => s.id === replacing) ? screenName(journey.screens.find((s) => s.id === replacing)!, stories) : undefined} onAdd={addStory} onDrag={drag.start} onMissing={() => canvas.current?.addMissing()} />
                  : panel === 'fix' ? <Fix unread={unread} gaps={gaps} journey={journey} stories={stories} readOnly={readOnly} onEdit={edit} onShow={showBehind} onAdded={show} onPickStory={pickStory} />
                    : panel === 'comments' ? <Comments slug={slug!} journey={journey} stories={stories} user={data.user} onName={data.sign} readOnly={readOnly} active={activeComment} draftPin={pin} onActive={setActiveComment} onEdit={(p) => edit(p, { undoable: false })} onDelete={deleteComment} onPosted={(id) => { setPin(undefined); setActiveComment(id); }} onCancel={() => setPin(undefined)} onStart={() => { makeRoom(); setCommenting(true); }} onShow={show} />
                      : <Approval unread={unread} journey={journey} stories={stories} prints={data.prints} gaps={gaps} user={data.user} onName={data.sign} readOnly={readOnly} onApprove={() => data.approve(slug!, data.user).then(() => setToast({ text: 'Approved. Commit the journey file to share it.' }))} onWithdraw={(by) => { void data.withdraw(slug!, by).catch(() => {}); }} onShow={showBehind} />}
          </Panel>
        )}

        {menu === 'journeys' && (
          <Popover x={menuAt.current} y={4} label="Journeys" onClose={() => setMenu(null)} className="jc-menu">
            <div className="jc-pop-list">
              {slugs.map((s) => <button key={s} type="button" data-row data-first={s === slug || undefined} className="jc-row" aria-current={s === slug || undefined} onClick={() => { setMenu(null); go(s); }}><span>{journeys[s].name}</span><em>{many(journeys[s].screens.length, 'screen')}</em></button>)}
              {Object.keys(data.broken).map((s) => <button key={s} type="button" data-row data-first={s === slug || undefined} className="jc-row" aria-current={s === slug || undefined} onClick={() => { setMenu(null); go(s); }}><span>{s}</span><em>can’t be opened</em></button>)}
            </div>
            {!readOnly && <button type="button" data-row className="jc-row jc-row-add" onClick={() => setMenu('new')}><AddIcon size={12} /> New journey</button>}
          </Popover>
        )}
        {menu === 'new' && <Popover x={menuAt.current} y={4} label="New journey" onClose={() => setMenu(null)} className="jc-menu"><NewJourney onCreate={create} /></Popover>}
        {menu === 'more' && journey && (
          <Popover x={menuAt.current} y={4} label="More for this journey" onClose={() => setMenu(null)} className="jc-menu">
            <Rename key={slug} name={journey.name} onName={(name) => edit({ name })} />
            <label className="jc-field"><span>Screen size</span><select value={journey.size} onChange={(e) => { edit({ size: e.target.value as Size }); setTimeout(() => canvas.current?.fit(), 40); }}>{(Object.keys(SIZES) as Size[]).map((k) => <option key={k} value={k}>{SIZES[k].label}, {SIZES[k].width} × {SIZES[k].height}</option>)}</select></label>
            <div className="jc-more">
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

function Rename({ name, onName }: { name: string; onName: (name: string) => void }) {
  const [text, setText] = useState(name);
  /** What this box last knew the name to be. Somebody else can change it in the meantime, and then only a name typed here replaces theirs. */
  const known = useRef(name);
  const save = () => { const now = text.trim(); if (now && now !== known.current) { known.current = now; onName(now); } };
  // A press beside the menu closes it before the box can say that it was left. Escape means never mind.
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const drop = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') latest.current = () => {}; };
    window.addEventListener('keydown', drop, true);
    return () => { window.removeEventListener('keydown', drop, true); latest.current(); };
  }, []);
  return <label className="jc-field"><span>Name</span><input data-first value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} /></label>;
}

function NewJourney({ onCreate }: { onCreate: (name: string, size: Size) => Promise<void> }) {
  const [name, setName] = useState(''), [size, setSize] = useState<Size>('desktop'), [busy, setBusy] = useState(false);
  return (
    <form className="jc-new" onSubmit={(e) => { e.preventDefault(); if (!name.trim() || busy) return; setBusy(true); onCreate(name.trim(), size).catch(() => setBusy(false)); }}>
      <label className="jc-field"><span>Journey name</span><input data-first value={name} placeholder="Order a snack" onChange={(e) => setName(e.target.value)} /></label>
      <fieldset className="jc-sizes"><legend>Screens are for</legend>{(Object.keys(SIZES) as Size[]).map((k) => <label key={k}><input type="radio" name="jc-size" value={k} checked={size === k} onChange={() => setSize(k)} /><span>{SIZES[k].label}</span></label>)}</fieldset>
      <Button kind="solid" type="submit" disabled={!name.trim() || busy}>Create journey</Button>
    </form>
  );
}
