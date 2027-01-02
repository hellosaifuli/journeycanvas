/** The boxes on the right: what's missing, comments, approval and AI agents. Adding screens has its own file. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { AlertIcon, ArrowUpIcon, BookmarkHollowIcon, BranchIcon, CheckIcon, ChevronSmallDownIcon, ChevronSmallRightIcon, CloseIcon, CopyIcon } from './icons';
import { AGENTS, STARTERS } from '../agents';
import { STATES, approvalStatus, freeSpot, holderOf, newId, orList, screenName } from '../journey';
import type { ApprovalStatus, Comment, Gap, Journey, Patch, Prints, Reply, Screen, State, Stories } from '../journey';
import { Button, Copy, Words, arrows, copyText, keyboard, many, when } from './bits';
import type { Pin } from './Canvas';
import { draftOf, useDraft } from './drafts';
import { Unchecked } from './Notices';
import type { Reviewing } from './useJourneys';

/** Three ways to look at the same journey share one panel, as tabs. */
const REVIEW = { fix: 'Missing', comments: 'Comments', approval: 'Approval' };
const TITLES = { add: 'Add screens', agents: 'AI agents', versions: 'Versions' };
export type Review = keyof typeof REVIEW;
export type PanelName = Review | keyof typeof TITLES;
export const isReview = (name: PanelName | null): name is Review => !!name && name in REVIEW;

export function Panel({ name, counts, onOpen, onClose, children }: { name: PanelName; counts: Partial<Record<Review, number>>; onOpen: (name: Review) => void; onClose: () => void; children: ReactNode }) {
  const tabs = isReview(name) ? (Object.keys(REVIEW) as Review[]) : [], title = isReview(name) ? 'Review' : TITLES[name];
  // From the keyboard, Review leads into its panel, and closing any panel leads back to what opened it.
  const box = useRef<HTMLElement>(null), [from] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    if (from?.matches('.jc-review') && document.activeElement === from) box.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus({ preventScroll: true });
    if (name === 'agents') (keyboard.used ? box.current?.querySelector<HTMLElement>('select') : box.current)?.focus({ preventScroll: true });
    return () => { if (document.activeElement === document.body) (from?.isConnected && from !== document.body ? from : document.querySelector<HTMLElement>('.jc-play') ?? document.querySelector<HTMLElement>('.jc-top [aria-haspopup]:not(.jc-switch)'))?.focus({ preventScroll: true }); };
  }, []);
  const turn = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by || !isReview(name)) return;
    e.preventDefault();
    e.stopPropagation();
    const to = tabs[(tabs.indexOf(name) + by + tabs.length) % tabs.length];
    onOpen(to);
    e.currentTarget.querySelector<HTMLElement>(`#jc-tab-${to}`)?.focus();
  };
  return (
    <aside ref={box} className="jc-panel" tabIndex={-1} aria-label={title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header>
        {isReview(name) ? (
          <div className="jc-tabs" role="tablist" aria-label="Review" onKeyDown={turn}>
            {tabs.map((t) => <button key={t} type="button" role="tab" id={`jc-tab-${t}`} className="jc-tab" aria-selected={t === name} aria-controls="jc-review" tabIndex={t === name ? 0 : -1} onClick={() => { if (t !== name) onOpen(t); }}>{REVIEW[t]}{counts[t] ? <span>{counts[t]}</span> : null}</button>)}
          </div>
        ) : <h2>{title}</h2>}
        <Button icon={<CloseIcon size={11} />} aria-label={`Close ${title.toLowerCase()}`} onClick={onClose} />
      </header>
      <div key={name} className="jc-panel-body" {...(isReview(name) ? { role: 'tabpanel', id: 'jc-review', 'aria-labelledby': `jc-tab-${name}` } : {})} onKeyDown={arrows}>{children}</div>
    </aside>
  );
}

/* ---------- Missing ---------- */

/** A state is only an idea, also when it has a story. The rest does keep people from getting through the journey. */
export const isCertain = (g: Gap) => g.kind === 'missing' || g.kind === 'gone' || g.kind === 'alone';

type Why = 'missing' | 'alone' | 'state';
const ICONS = { missing: AlertIcon, alone: BranchIcon, state: BookmarkHollowIcon };

/** One thing to look at: an icon, a name, a few words on why, and what to do about it. */
const Item = ({ kind, name, why, title, children }: { kind: Why; name: ReactNode; why: string; title?: string; children?: ReactNode }) => {
  const Icon = ICONS[kind];
  return <div className="jc-item" title={title}><span className="jc-tile" data-kind={kind}><Icon size={14} /></span><p>{name}<small>{why}</small></p>{children}</div>;
};

const Skip = ({ name, onClick }: { name: string; onClick: () => void }) => <Button className="jc-skip" icon={<CloseIcon size={9} />} aria-label={`${name} isn’t needed`} title="Not needed" onClick={onClick} />;

export function Fix({ unread, gaps, journey: j, stories, readOnly, onEdit, onShow, onAdded, onPickStory }: { unread?: string[]; gaps: Gap[]; journey: Journey; stories: Stories; readOnly: boolean; onEdit: (p: Patch) => void; onShow: (screen: string) => void; onAdded: (screen: string) => void; onPickStory: (screen: string) => void }) {
  const [more, setMore] = useState(false);
  const at = (id: string) => j.screens.find((s) => s.id === id)!;
  const beside = (screen: Screen, add: Pick<Screen, 'story' | 'missing'>) => {
    const id = newId(), link = newId();
    onEdit({ screens: { [id]: { id, ...freeSpot(j, screen.size ?? j.size, screen), size: screen.size, ...add } }, links: { [link]: { id: link, from: screen.id, to: id } } });
    // The new card has to be on the canvas before it can be shown.
    setTimeout(() => onAdded(id), 60);
  };
  const skip = (screen: Screen, states: State[]) => onEdit({ screens: { [screen.id]: { ...screen, skip: [...new Set([...(screen.skip ?? []), ...states])] } } });

  if (!j.screens.length) return <p className="jc-hint">Add a few screens first.</p>;

  // A state that no story covers is only an idea, so those stay folded away.
  const ideas = gaps.filter((g) => g.kind === 'states'), skipped = j.screens.filter((s) => s.skip?.length);
  const sure = gaps.filter(isCertain), others = gaps.filter((g) => g.kind === 'unused');

  return (
    <>
      <Unchecked files={unread} />
      {!sure.length && !unread && j.screens.length > 1 && !j.links.length && <p className="jc-hint">Connect your screens, and this shows which ones are missing.</p>}
      {!sure.length && !unread && !(j.screens.length > 1 && !j.links.length) && <p className="jc-ok"><CheckIcon size={12} /> Nothing is missing</p>}
      {sure.map((g) => {
        const show = <Button kind="line" aria-label={`Show ${g.name}`} onClick={() => onShow(g.screen)}>Show</Button>;
        if (g.kind === 'missing') return <Item key={g.screen} kind="missing" name={g.name} why="Not built yet">{show}</Item>;
        if (g.kind === 'alone') return <Item key={`${g.screen} alone`} kind="alone" name={g.name} why="Not connected">{show}</Item>;
        if (g.kind === 'gone') return <Item key={g.screen} kind="missing" name={g.name} why="Its story is gone">{readOnly ? show : <Button kind="line" aria-label={`Replace ${g.name}`} onClick={() => onPickStory(g.screen)}>Replace</Button>}</Item>;
        return null;
      })}
      {others.length > 0 && (
        <section className="jc-others">
          <h3>States you could add</h3>
          {others.map((g) => {
            if (g.kind !== 'unused') return null;
            const name = `${g.name}, ${g.state}`;
            return (
              <Item key={`${g.screen} ${g.state}`} kind="state" name={g.name} why={STATES[g.state].label} title={`Adds the story “${stories[g.story].name}”, from ${stories[g.story].title}`}>
                {!readOnly && <><Skip name={name} onClick={() => skip(at(g.screen), [g.state])} /><Button kind="line" aria-label={`Add ${name}`} onClick={() => beside(at(g.screen), { story: g.story })}>Add</Button></>}
              </Item>
            );
          })}
        </section>
      )}
      {!readOnly && ideas.length + skipped.length > 0 && (
        <section className="jc-ideas">
          <Button className="jc-fold" icon={more ? <ChevronSmallDownIcon size={8} /> : <ChevronSmallRightIcon size={8} />} aria-expanded={more} onClick={() => setMore(!more)}>States without a story</Button>
          {more && ideas.map((g) => g.kind === 'states' && (
            <div key={g.screen} className="jc-idea">
              <p>{g.name}</p>
              {g.states.map((state) => <button key={state} type="button" className="jc-chip" aria-label={`Plan ${g.name}, ${state}`} title="Plan this screen" onClick={() => beside(at(g.screen), { missing: `${g.name}, ${STATES[state].label}` })}>{state}</button>)}
              <Skip name={`${g.name}, ${orList(g.states)}`} onClick={() => skip(at(g.screen), g.states)} />
            </div>
          ))}
          {more && skipped.map((s) => <div key={s.id} className="jc-idea" data-off><p>{screenName(s, stories)}, {orList(s.skip!)}</p><Button aria-label={`Undo, ${screenName(s, stories)} may need ${orList(s.skip!)}`} onClick={() => onEdit({ screens: { [s.id]: { ...s, skip: undefined } } })}>Undo</Button></div>)}
        </section>
      )}
    </>
  );
}

/* ---------- Comments ---------- */

const Who = ({ by, agent, client, at, on }: { by: string; agent?: boolean; client?: boolean; at: string; on?: string }) => <p className="jc-who"><b>{by}</b>{agent && <i className="jc-ai">AI</i>}{client && <i className="jc-ai">Client</i>}{on && <span>{on}</span>}<time dateTime={at}>{when(at)}</time></p>;

/** What came of one change. On a shared page the server answers a moment later, and a new comment gets its id there. */
type Sent = void | Promise<string | undefined>;
const then = (sent: Sent, id: string, done: (id: string) => void): Sent => (sent ? sent.then((made) => { done(made ?? id); return made; }) : done(id));
/** Whoever asked has been told what went wrong. */
const quietly = (sent: Sent) => { if (sent) sent.catch(() => {}); };

function Write({ draft, placeholder, send, onSend, onName, onCancel, onClear, focus, small }: { draft: string; placeholder: string; send: string; onSend: (text: string) => Sent; /** Asks for a name too, which goes along with the text. */ onName?: (name: string) => void; onCancel?: () => void; onClear?: () => void; focus?: boolean; /** One line that grows, with a round button beside it. */ small?: boolean }) {
  const [text, setText] = useDraft(draft), [name, setName] = useState(''), [busy, setBusy] = useState(false), who = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!text) onClear?.(); }, [!text]);
  const go = () => {
    if (!text.trim() || busy) return;
    if (onName && !name.trim()) return who.current?.focus();
    onName?.(name);
    const sent = onSend(text.trim());
    if (!sent) return setText('');
    // It stays in the box until it has arrived.
    setBusy(true);
    sent.then(() => setText(''), () => {}).finally(() => setBusy(false));
  };
  return (
    <form className="jc-write" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <textarea ref={useCallback((el: HTMLTextAreaElement | null) => el?.setSelectionRange(el.value.length, el.value.length), [])} autoFocus={focus} data-first={small || undefined} rows={small ? text.split('\n').reduce((n, l) => n + Math.ceil((l.length || 1) / 28), 0) : focus ? 3 : 1} value={text} readOnly={busy} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
        // The first Escape only leaves the box, so that a half written answer is still there.
        if (e.key === 'Escape' && text.trim()) { e.stopPropagation(); e.currentTarget.closest<HTMLElement>('.jc-panel')?.focus({ preventScroll: true }); }
        else if (e.key === 'Escape' && onCancel) { e.stopPropagation(); onCancel(); }
      }} />
      {onName && (small || text || focus) && <NameToo box={who} value={name} onChange={setName} />}
      {small ? <Button kind="solid" type="submit" className="jc-send" icon={<ArrowUpIcon size={12} />} aria-label={send} title={send} disabled={!text.trim()} aria-disabled={busy || undefined} /> : (text || focus) && <div className="jc-acts"><Button kind="solid" type="submit" disabled={!text.trim()} aria-disabled={busy || undefined}>{send}</Button>{onCancel && <Button onClick={() => { setText(''); onCancel(); }}>Cancel</Button>}</div>}
    </form>
  );
}

/** Asked once, of a colleague who opens this Storybook from another computer. */
function YourName({ onName }: { onName: (name: string) => void }) {
  const [text, setText] = useState('');
  const save = () => { if (text.trim()) onName(text); };
  return <label className="jc-field"><span>Your name</span><input value={text} autoComplete="name" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} /></label>;
}

/** The same question on a shared page. There the name goes along with the first thing that somebody sends. */
const NameToo = ({ box, value, onChange }: { box: RefObject<HTMLInputElement | null>; value: string; onChange: (name: string) => void }) => <label className="jc-field"><span>Your name</span><input ref={box} value={value} autoComplete="name" maxLength={120} onChange={(e) => onChange(e.target.value)} /></label>;

/** Writes a comment for the pin that was just put on a screen, in a small box beside it. */
export function NewComment({ slug, pin, user, shared, onName, onEdit, onPosted }: { slug: string; pin: Pin; user: string; /** On a shared page. */ shared: boolean; onName: (name: string) => void; onEdit: (p: Patch) => Sent; onPosted: (id: string) => void }) {
  // The field for the name goes away once there is one, and the next thing is the comment.
  useEffect(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('.jc-note textarea')?.focus(); }, [user]);
  return (
    <>
      {!user && !shared && <YourName onName={onName} />}
      <Write draft={`${slug}/new:${pin.screen}`} small onName={user || !shared ? undefined : onName} placeholder="What should change here?" send="Comment" onSend={(text) => {
        const id = newId();
        return then(onEdit({ comments: { [id]: { id, ...pin, text, by: user || 'Someone', at: new Date().toISOString() } } }), id, onPosted);
      }} />
    </>
  );
}

/** What is deleted on a shared page can't be brought back, so this asks once more. */
function Sure({ children, onClick }: { children: string; onClick: () => void }) {
  const [sure, setSure] = useState(false);
  return <Button className={sure ? 'jc-sure' : ''} onBlur={() => setSure(false)} onClick={(e) => { if (!sure) setSure(true); else if (e.detail < 2) onClick(); }}>{sure ? `${children} for good` : children}</Button>;
}

export function Comments({ slug, journey: j, stories, user, onName, readOnly, reviewing, active, draftPin, onActive, onEdit, onDelete, onPosted, onCancel, onStart, onShow }: {
  slug: string; journey: Journey; stories: Stories; user: string; onName: (name: string) => void; readOnly: boolean; reviewing?: Reviewing; active?: string; draftPin?: Pin;
  onActive: (id: string) => void; onEdit: (p: Patch) => Sent; onDelete: (c: Comment) => void; onPosted: (id: string) => void; onCancel: () => void; onStart: () => void; onShow: (screen: string) => void;
}) {
  const [all, setAll] = useState(false), [, look] = useState(0);
  const may = (c: Comment): ReturnType<Reviewing['of']> => (reviewing ? reviewing.of(c) : readOnly ? {} : { reply: true, resolve: true, /* Only whoever wrote it on the link takes it away there. */ remove: !c.link }), ask = reviewing && !user ? onName : undefined;
  // Somebody else can resolve the comment that you are answering. It stays where it is until you have posted or cleared your answer.
  const replyTo = (c: Comment) => `${slug}/reply:${c.id}`, held = (c: Comment) => !!c.done && may(c).reply && c.done.by !== user && !!draftOf(replyTo(c)).trim();
  const open = j.comments.filter((c) => !c.done), done = j.comments.filter((c) => c.done && !held(c)), shown = j.comments.filter((c) => !c.done || held(c));
  const refs = useRef(new Map<string, HTMLElement>());
  useEffect(() => { if (active) refs.current.get(active)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [active]);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };
  const sign = (text: string): Reply => ({ text, by: user || 'Someone', at: new Date().toISOString() });
  const put = (c: Comment) => onEdit({ comments: { [c.id]: c } });

  const thread = (c: Comment) => {
    const holder = holderOf(c), number = j.comments.indexOf(c) + 1, can = may(c), where = name(c.screen);
    // The box to reply in only shows on the comment you're reading.
    const on = c.id === active || (open.length === 1 && !c.done && !draftPin) || held(c);
    // Its screen may be gone from the version that is open.
    const read = () => { onActive(c.id); if (j.screens.some((s) => s.id === c.screen)) onShow(c.screen); };
    return (
      <article key={c.id} ref={(el) => { if (el) refs.current.set(c.id, el); }} className="jc-thread" data-on={on || undefined} data-done={!!c.done || undefined} onClick={(e) => { if (c.id !== active && !(e.target as Element).closest('button, textarea, a')) read(); }}>
        <button type="button" className="jc-num" aria-label={`Comment ${number}${where && `, on ${where}`}`} aria-expanded={on} onClick={read}>{c.done ? <CheckIcon size={10} /> : number}</button>
        <Who {...c} on={where} /><Words text={c.text} />{can.on && <small className="jc-about">{can.on}</small>}
        {c.replies?.map((r, i) => <div key={i} className="jc-reply"><Who {...r} /><Words text={r.text} /></div>)}
        {holder && <p className="jc-busy">{holder.by} is working on this</p>}
        {held(c) && <p className="jc-hint">Resolved by {c.done!.by}</p>}
        {on && can.reply && (!c.done || held(c)) && <Write key={replyTo(c)} onName={ask} draft={replyTo(c)} onClear={() => { if (c.done) look((n) => n + 1); }} placeholder="Reply" send="Reply" onSend={(text) => put({ ...c, replies: [...(c.replies ?? []), sign(text)] })} />}
        {on && (can.resolve || can.remove) && (
          <div className="jc-acts jc-quiet">
            {can.resolve && (c.done ? <Button onClick={() => quietly(put({ ...c, done: undefined }))}>Open again</Button> : <Button onClick={() => quietly(put({ ...c, taken: undefined, done: { by: user || 'Someone', at: new Date().toISOString() } }))}>Resolve</Button>)}
            {can.remove && !c.done && (reviewing ? <Sure onClick={() => onDelete(c)}>Delete</Sure> : <Button onClick={() => onDelete(c)}>Delete</Button>)}
          </div>
        )}
      </article>
    );
  };

  return (
    <>
      {!user && !readOnly && <YourName onName={onName} />}
      {draftPin && (
        <div className="jc-thread" data-new>
          <p className="jc-who"><b>{name(draftPin.screen)}</b></p>
          <Write key={`${draftPin.screen}${draftPin.x}${draftPin.y}`} draft={`${slug}/new:${draftPin.screen}`} focus onName={ask} placeholder="What should change here?" send="Comment" onCancel={onCancel} onSend={(text) => {
            const id = newId();
            return then(put({ id, ...draftPin, ...sign(text) }), id, onPosted);
          }} />
        </div>
      )}
      {shown.map(thread)}
      {!shown.length && !draftPin && <p className="jc-hint">{done.length ? 'Every comment is resolved.' : 'No comments yet.'}</p>}
      {(reviewing || !readOnly) && !draftPin && j.screens.length > 0 && <div><Button kind="line" onClick={onStart}>Comment on a screen</Button></div>}
      {done.length > 0 && <section><Button className="jc-fold" icon={all ? <ChevronSmallDownIcon size={8} /> : <ChevronSmallRightIcon size={8} />} aria-expanded={all} onClick={() => setAll(!all)}>Resolved</Button></section>}
      {all && done.map(thread)}
    </>
  );
}

/* ---------- Approval ---------- */

const When = ({ at }: { at: string }) => <time className="jc-when" dateTime={at} title={new Date(at).toLocaleString()}>{when(at)}</time>;

/** What changed besides the screens that have a name. "Styles for all screens, connections" */
const others = (a: ApprovalStatus) => [a.stylesChanged && 'styles for all screens', a.sizeChanged && 'screen size', a.linksChanged && 'connections', a.removed > 0 && `${many(a.removed, 'screen')} removed`].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());

export function Approval({ unread, journey: j, stories, prints, clients = [], gaps, user, onName, readOnly, reviewing, onApprove, onWithdraw, onShow }: { unread?: string[]; journey: Journey; stories: Stories; prints: Prints; /** Who approved on the client link. */ clients?: { name: string; at: string; old: boolean }[]; gaps: Gap[]; user: string; onName: (name: string) => void; readOnly: boolean; reviewing?: Reviewing; onApprove: () => Promise<unknown>; onWithdraw: (by: string) => void; onShow: (screen: string) => void }) {
  const [busy, setBusy] = useState(false);
  const list = approvalStatus(j, prints, !unread);
  const mine = list.find((a) => a.by === user);
  const open = j.comments.filter((c) => !c.done).length;
  // The same number as on the Missing tab.
  const missing = gaps.filter(isCertain).length;
  const left = [missing && `${many(missing, 'thing')} ${missing === 1 ? 'is' : 'are'} missing`, open && `${many(open, 'comment')} ${open === 1 ? 'is' : 'are'} open`].filter(Boolean);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };

  return (
    <>
      <Unchecked files={unread} />
      {list.map((a) => (a.current || a.unsure ? (
        <div key={a.by} className="jc-approval">
          <div><p className={a.current ? 'jc-ok' : undefined}>{a.current && <CheckIcon size={12} />} Approved by {a.by}</p><When at={a.at} /></div>
          {!readOnly && a.by === user && <Button kind="line" onClick={() => onWithdraw(a.by)}>Take back</Button>}
        </div>
      ) : (
        <div key={a.by} className="jc-approval" data-old>
          <p className="jc-warn">Changed since {a.by} approved it</p><When at={a.at} />
          <p className="jc-changes">
            {[...a.changed, ...a.added].map((id) => <button key={id} type="button" className="jc-chip" onClick={() => onShow(id)}>{name(id)}</button>)}
            {others(a) && <span>{others(a)}</span>}
          </p>
        </div>
      )))}
      {clients.map((a) => (
        <div key={`${a.name} ${a.at}`} className="jc-approval">
          <div><p className={a.old ? undefined : 'jc-ok'}>{!a.old && <CheckIcon size={12} />} Approved by {a.name}</p><time className="jc-when" dateTime={a.at} title={new Date(a.at).toLocaleString()}>{a.old ? 'An older version, on' : 'On'} the link, {when(a.at)}</time></div>
        </div>
      ))}
      {reviewing?.approvals.map((a) => (
        <div key={a.id} className="jc-approval">
          <div><p className="jc-ok"><CheckIcon size={12} /> Approved by {a.by}{a.client && <i className="jc-ai">Client</i>}</p><When at={a.at} /></div>
          {a.mine && <Button kind="line" onClick={() => { void reviewing.withdraw().catch(() => {}); }}>Take back</Button>}
        </div>
      ))}
      {!list.length && !unread && !left.length && !readOnly && (j.links.length ? <p className="jc-hint">Nothing is missing.</p> : !j.screens.length && <p className="jc-hint">Add a few screens first.</p>)}
      {left.length > 0 && <p className={list.length || reviewing?.approvals.length ? 'jc-hint' : 'jc-warn'}>{left.join(' and ')}.</p>}
      {!readOnly && !mine?.current && !mine?.unsure && (
        <>
          {!user && <YourName onName={onName} />}
          <div><Button kind="play" disabled={busy || !user || !j.screens.length || !!unread} onClick={() => { setBusy(true); onApprove().catch(() => {}).finally(() => setBusy(false)); }}>{mine ? 'Approve again' : 'Approve this journey'}</Button></div>
        </>
      )}
      {readOnly && !list.length && !reviewing?.approvals.length && <p className="jc-hint">Not approved yet.</p>}
      {reviewing && j.screens.length > 0 && !reviewing.approvals.some((a) => a.mine) && <ApproveHere reviewing={reviewing} user={user} onName={onName} />}
    </>
  );
}

/** On a shared page it is about the version that is open. */
function ApproveHere({ reviewing, user, onName }: { reviewing: Reviewing; user: string; onName: (name: string) => void }) {
  const [name, setName] = useState(''), [busy, setBusy] = useState(false), who = useRef<HTMLInputElement>(null);
  if (reviewing.newer) return <><p className="jc-hint">There’s a newer version.</p><div><Button kind="line" onClick={reviewing.newer}>Open it</Button></div></>;
  const go = () => {
    if (busy) return;
    if (!user && !name.trim()) return who.current?.focus();
    if (!user) onName(name);
    setBusy(true);
    reviewing.approve().catch(() => {}).finally(() => setBusy(false));
  };
  return <form className="jc-form" onSubmit={(e) => { e.preventDefault(); go(); }}>{!user && <NameToo box={who} value={name} onChange={setName} />}<div><Button kind="play" type="submit" aria-disabled={busy || undefined}>Approve this journey</Button></div></form>;
}

/* ---------- AI agents ---------- */

export function Agents() {
  const [id, setId] = useState(AGENTS[0].id);
  const [copied, setCopied] = useState('');
  const agent = AGENTS.find((a) => a.id === id)!;
  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(''), 1800); return () => clearTimeout(t); } }, [copied]);
  return (
    <>
      <label className="jc-select jc-select-wide">
        <select value={id} aria-label="Your agent" onChange={(e) => setId(e.target.value)}>{AGENTS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><ChevronSmallDownIcon size={10} />
      </label>
      <div className="jc-code"><pre tabIndex={0}>{agent.code}</pre><Copy text={agent.code} /></div>
      <p className="jc-hint">{agent.how}</p>
      <section>
        <h3>Then ask it</h3>
        {STARTERS.map((s) => <button key={s} type="button" data-row className="jc-ask" title="Copy" onClick={() => { void copyText(s); setCopied(s); }}><span>{s}</span>{copied === s ? <CheckIcon size={12} /> : <CopyIcon size={12} />}<b className="jc-sr" role="status">{copied === s ? 'Copied' : ''}</b></button>)}
      </section>
    </>
  );
}
