/** The boxes on the right: add screens, what's missing, comments, approval and AI agents. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { AddIcon, CheckIcon, CloseIcon, PassedIcon, SearchIcon } from './icons';
import { AGENTS, STARTERS } from '../agents';
import { STATES, approvalStatus, freeSpot, holderOf, newId, orList, screenName, stateOf } from '../journey';
import type { Comment, Gap, Journey, Patch, Prints, Reply, Screen, State, Stories, Story } from '../journey';
import { Button, Copy, arrows, many, when } from './bits';
import type { Pin } from './Canvas';

export type PanelName = 'add' | 'fix' | 'comments' | 'approval' | 'agents';

export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside className="jc-panel" aria-label={title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header><h2>{title}</h2><Button icon={<CloseIcon size={11} />} aria-label={`Close ${title.toLowerCase()}`} onClick={onClose} /></header>
      <div className="jc-panel-body" onKeyDown={arrows}>{children}</div>
    </aside>
  );
}

/* ---------- Add screens ---------- */

/** Whole screens usually live under one of these names, so they come first. */
const SCREENS = /(^|\/)(screens?|pages?|views?|templates?|routes?|flows?|layouts?)(\/|$)/i;

export function AddScreens({ stories, journey, replacing, onAdd, onDrag, onMissing }: { stories: Stories; journey: Journey; replacing?: string; onAdd: (story: string) => void; onDrag: (story: Story, e: ReactPointerEvent) => void; onMissing: () => void }) {
  const [find, setFind] = useState('');
  const used = new Set(journey.screens.map((s) => s.story));
  const groups = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const by = new Map<string, Story[]>();
    for (const s of Object.values(stories)) if (words.every((w) => `${s.title} ${s.name}`.toLowerCase().includes(w))) by.set(s.title, [...(by.get(s.title) ?? []), s]);
    return [...by].sort(([a], [b]) => Number(SCREENS.test(b)) - Number(SCREENS.test(a)));
  }, [stories, find]);
  const shown = groups.slice(0, 80);
  return (
    <>
      <label className="jc-search"><SearchIcon size={13} /><input type="search" autoFocus value={find} placeholder="Find a story" aria-label="Find a story" onChange={(e) => setFind(e.target.value)} /></label>
      <p className="jc-hint">{replacing ? <>Pick the story for <b>{replacing}</b>.</> : 'Press a story to add it, or drag it onto the canvas.'}</p>
      {shown.map(([title, list]) => {
        const path = title.split('/'), last = path.pop();
        return (
          <section key={title} className="jc-group">
            <h3>{path.length > 0 && <small>{path.join(' / ')}</small>}{last}</h3>
            {list.map((s) => (
              <button key={s.id} type="button" data-row className="jc-row" onClick={() => onAdd(s.id)} onPointerDown={(e) => { if (!replacing) onDrag(s, e); }}>
                <span>{s.name}</span>{stateOf(s) && <i data-state={stateOf(s)}>{stateOf(s)}</i>}{used.has(s.id) && <em>Added</em>}
              </button>
            ))}
          </section>
        );
      })}
      {groups.length > shown.length && <p className="jc-hint">{many(groups.length - shown.length, 'more component')}. Type a name to find them.</p>}
      {!groups.length && <p className="jc-none">{find ? `No story matches “${find}”.` : 'This Storybook has no stories yet.'}</p>}
      {!replacing && <div className="jc-foot"><Button kind="line" onClick={onMissing}>Add a screen that isn’t built yet</Button></div>}
    </>
  );
}

/* ---------- Missing ---------- */

export function Fix({ gaps, journey: j, stories, readOnly, onEdit, onShow, onPickStory }: { gaps: Gap[]; journey: Journey; stories: Stories; readOnly: boolean; onEdit: (p: Patch) => void; onShow: (screen: string) => void; onPickStory: (screen: string) => void }) {
  const at = (id: string) => j.screens.find((s) => s.id === id)!;
  const beside = (screen: Screen, more: Pick<Screen, 'story' | 'missing'>) => {
    const id = newId(), link = newId();
    onEdit({ screens: { [id]: { id, ...freeSpot(j, screen.size ?? j.size, screen), size: screen.size, ...more } }, links: { [link]: { id: link, from: screen.id, to: id } } });
    // The new card has to be on the canvas before it can be shown.
    setTimeout(() => onShow(id), 60);
  };
  const skip = (screen: Screen, states: State[]) => onEdit({ screens: { [screen.id]: { ...screen, skip: [...new Set([...(screen.skip ?? []), ...states])] } } });
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

  if (!j.screens.length) return <p className="jc-none">Add a few screens first. Then this list shows what the journey is missing.</p>;
  if (!gaps.length) return <div className="jc-done"><PassedIcon size={22} /><b>Nothing is missing</b><p>Every screen is built and connected, and its loading, empty and error states are covered.</p></div>;

  const missing = gaps.filter((g) => g.kind === 'missing' || g.kind === 'gone' || g.kind === 'alone');
  const states = gaps.filter((g) => g.kind === 'unused' || g.kind === 'states');
  const byScreen = new Map<string, typeof states>();
  for (const g of states) byScreen.set(g.screen, [...(byScreen.get(g.screen) ?? []), g]);
  const skipped = j.screens.filter((s) => s.skip?.length);

  return (
    <>
      {missing.length > 0 && (
        <section className="jc-group">
          <h3>Screens</h3>
          {missing.map((g) => (
            <div key={`${g.kind}${g.screen}`} className="jc-gap">
              <p><b>{g.name}</b> {g.kind === 'missing' ? 'isn’t built yet.' : g.kind === 'gone' ? 'points to a story that no longer exists.' : 'isn’t connected to anything.'}</p>
              <div className="jc-acts">
                <Button kind="line" onClick={() => onShow(g.screen)}>Show</Button>
                {!readOnly && g.kind !== 'alone' && <Button kind="line" onClick={() => onPickStory(g.screen)}>{g.kind === 'missing' ? 'It’s built, pick its story' : 'Pick another story'}</Button>}
              </div>
            </div>
          ))}
        </section>
      )}
      {byScreen.size > 0 && (
        <section className="jc-group">
          <h3>States people can end up in</h3>
          {[...byScreen].map(([id, list]) => {
            const screen = at(id);
            return (
              <div key={id} className="jc-gap">
                <p><button type="button" className="jc-link" onClick={() => onShow(id)}>{list[0].name}</button></p>
                {list.map((g) => (g.kind === 'unused' ? (
                  <div key={g.state} className="jc-state">
                    <span>{cap(g.state)}<small>has a story, but isn’t in this journey</small></span>
                    {!readOnly && <><Button kind="line" onClick={() => beside(screen, { story: g.story })}>Add it</Button><Button onClick={() => skip(screen, [g.state])}>Skip</Button></>}
                  </div>
                ) : g.kind === 'states' && (readOnly ? <p key="none" className="jc-hint">No story for {orList(g.states)}</p> : (
                  <div key="none" className="jc-state jc-plan">
                    <span><small>No story yet. Add the ones it needs:</small></span>
                    {g.states.map((state) => <button key={state} type="button" className="jc-chip" onClick={() => beside(screen, { missing: `${list[0].name}, ${STATES[state].label}` })}><AddIcon size={9} /> {cap(state)}</button>)}
                    <Button onClick={() => skip(screen, g.states)}>None</Button>
                  </div>
                ))))}
              </div>
            );
          })}
        </section>
      )}
      {skipped.length > 0 && !readOnly && (
        <section className="jc-group">
          <h3>Marked as not needed</h3>
          {skipped.map((s) => <div key={s.id} className="jc-state"><span>{screenName(s, stories)}<small>{orList(s.skip!)}</small></span><Button onClick={() => onEdit({ screens: { [s.id]: { ...s, skip: undefined } } })}>Check again</Button></div>)}
        </section>
      )}
    </>
  );
}

/* ---------- Comments ---------- */

const Who = ({ by, agent, at }: { by: string; agent?: boolean; at: string }) => <p className="jc-who"><b>{by}</b>{agent && <i className="jc-ai">AI</i>}<time dateTime={at}>{when(at)}</time></p>;

function Write({ placeholder, send, onSend, onCancel, focus }: { placeholder: string; send: string; onSend: (text: string) => void; onCancel?: () => void; focus?: boolean }) {
  const [text, setText] = useState('');
  const go = () => { if (text.trim()) { onSend(text.trim()); setText(''); } };
  return (
    <form className="jc-write" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <textarea autoFocus={focus} rows={focus ? 3 : 1} value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
        if (e.key === 'Escape' && onCancel) { e.stopPropagation(); onCancel(); }
      }} />
      {(text || focus) && <div className="jc-acts"><Button kind="solid" type="submit" disabled={!text.trim()}>{send}</Button>{onCancel && <Button onClick={onCancel}>Cancel</Button>}</div>}
    </form>
  );
}

export function Comments({ journey: j, stories, user, readOnly, active, draftPin, onActive, onEdit, onPosted, onCancel, onStart, onShow }: {
  journey: Journey; stories: Stories; user: string; readOnly: boolean; active?: string; draftPin?: Pin;
  onActive: (id: string) => void; onEdit: (p: Patch) => void; onPosted: (id: string) => void; onCancel: () => void; onStart: () => void; onShow: (screen: string) => void;
}) {
  const [all, setAll] = useState(false);
  const open = j.comments.filter((c) => !c.done), done = j.comments.filter((c) => c.done);
  const refs = useRef(new Map<string, HTMLElement>());
  useEffect(() => { if (active) refs.current.get(active)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [active]);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };
  const sign = (text: string): Reply => ({ text, by: user || 'Someone', at: new Date().toISOString() });
  const put = (c: Comment) => onEdit({ comments: { [c.id]: c } });

  const thread = (c: Comment) => {
    const holder = holderOf(c), number = j.comments.indexOf(c) + 1;
    return (
      <article key={c.id} ref={(el) => { if (el) refs.current.set(c.id, el); }} className="jc-thread" data-on={c.id === active || undefined} data-done={!!c.done || undefined}>
        <button type="button" className="jc-thread-top" onClick={() => { onActive(c.id); onShow(c.screen); }}><span className="jc-num">{c.done ? <CheckIcon size={10} /> : number}</span>{name(c.screen)}</button>
        <Who {...c} /><p>{c.text}</p>
        {c.replies?.map((r, i) => <div key={i} className="jc-reply"><Who {...r} /><p>{r.text}</p></div>)}
        {holder && <p className="jc-busy">{holder.by} is working on this</p>}
        {c.done && <p className="jc-hint">Resolved by {c.done.by}{c.done.agent ? ' (AI)' : ''}, {when(c.done.at)}</p>}
        {!readOnly && (c.done
          ? <div className="jc-acts"><Button onClick={() => put({ ...c, done: undefined })}>Open again</Button></div>
          : (
            <>
              <Write placeholder="Reply" send="Reply" onSend={(text) => put({ ...c, replies: [...(c.replies ?? []), sign(text)] })} />
              <div className="jc-acts"><Button onClick={() => put({ ...c, taken: undefined, done: { by: user || 'Someone', at: new Date().toISOString() } })}>Resolve</Button><Button onClick={() => onEdit({ comments: { [c.id]: null } })}>Delete</Button></div>
            </>
          ))}
      </article>
    );
  };

  return (
    <>
      {draftPin && (
        <div className="jc-thread" data-on>
          <p className="jc-who"><b>{name(draftPin.screen)}</b></p>
          <Write key={`${draftPin.screen}${draftPin.x}${draftPin.y}`} focus placeholder="What should change here?" send="Comment" onCancel={onCancel} onSend={(text) => {
            const id = newId();
            put({ id, ...draftPin, ...sign(text) });
            onPosted(id);
          }} />
        </div>
      )}
      {open.map(thread)}
      {!open.length && !draftPin && <p className="jc-none">{done.length ? 'Every comment is resolved.' : 'No comments yet.'}</p>}
      {!readOnly && !draftPin && <div className="jc-foot"><Button kind="line" onClick={onStart}>Comment on a screen</Button>{user && <p className="jc-hint">You’re signed as {user}, from git.</p>}</div>}
      {done.length > 0 && <section className="jc-group"><h3><button type="button" className="jc-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show'} {many(done.length, 'resolved comment')}</button></h3>{all && done.map(thread)}</section>}
    </>
  );
}

/* ---------- Approval ---------- */

export function Approval({ journey: j, stories, prints, gaps, user, readOnly, onApprove, onWithdraw, onShow }: { journey: Journey; stories: Stories; prints: Prints; gaps: Gap[]; user: string; readOnly: boolean; onApprove: () => Promise<unknown>; onWithdraw: (by: string) => void; onShow: (screen: string) => void }) {
  const [busy, setBusy] = useState(false);
  const list = approvalStatus(j, prints);
  const mine = list.find((a) => a.by === user);
  const open = j.comments.filter((c) => !c.done).length;
  const missing = gaps.filter((g) => g.kind === 'missing' || g.kind === 'gone').length;
  const left = [missing && `${many(missing, 'screen')} ${missing === 1 ? 'isn’t' : 'aren’t'} built`, open && `${many(open, 'comment')} ${open === 1 ? 'is' : 'are'} open`].filter(Boolean);
  const name = (id: string) => { const s = j.screens.find((o) => o.id === id); return s ? screenName(s, stories) : ''; };
  const names = (ids: string[]) => ids.map((id, i) => <span key={id}>{i > 0 && ', '}<button type="button" className="jc-link" onClick={() => onShow(id)}>{name(id)}</button></span>);

  return (
    <>
      <p className="jc-hint">An approval covers the screens and connections as they are right now. If the code behind a screen changes later, it shows here as out of date.</p>
      {list.map((a) => (
        <div key={a.by} className="jc-approval" data-current={a.current || undefined}>
          <Who by={a.by} at={a.at} />
          {a.current ? <p className="jc-ok"><CheckIcon size={12} /> Approved, and nothing has changed since</p> : (
            <>
              <p className="jc-old">Out of date</p>
              <ul>
                {a.changed.length > 0 && <li>Changed: {names(a.changed)}</li>}
                {a.added.length > 0 && <li>Added: {names(a.added)}</li>}
                {a.removed > 0 && <li>{many(a.removed, 'screen')} removed</li>}
                {a.linksChanged && <li>Connections changed</li>}
              </ul>
            </>
          )}
          {!readOnly && a.by === user && <div className="jc-acts"><Button onClick={() => onWithdraw(a.by)}>Take back approval</Button></div>}
        </div>
      ))}
      {!list.length && <p className="jc-none">Nobody has approved this journey yet.</p>}
      {!readOnly && !mine?.current && (
        <div className="jc-foot">
          {left.length > 0 && <p className="jc-warn">{left.join(' and ')}.</p>}
          <Button kind="play" disabled={busy || !j.screens.length} onClick={() => { setBusy(true); onApprove().catch(() => {}).finally(() => setBusy(false)); }}>{mine ? 'Approve again' : 'Approve this journey'}</Button>
          <p className="jc-hint">Signed as {user}, from git. It’s saved in the journey file, so commit it to share it.</p>
        </div>
      )}
      {readOnly && <p className="jc-hint">To approve, open Storybook on your computer.</p>}
    </>
  );
}

/* ---------- AI agents ---------- */

export function Agents() {
  const [id, setId] = useState(AGENTS[0].id);
  const agent = AGENTS.find((a) => a.id === id)!;
  return (
    <>
      <p className="jc-hint">Connect the AI agent you already use. It can draft journeys, find missing screens and work through comments. It can’t approve.</p>
      <label className="jc-field"><span>Your agent</span>
        <select value={id} onChange={(e) => setId(e.target.value)}>{AGENTS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </label>
      <p>{agent.how}</p>
      <div className="jc-code">{agent.file && <small>{agent.file}</small>}<pre tabIndex={0}>{agent.code}</pre><Copy text={agent.code} /></div>
      <section className="jc-group">
        <h3>Then ask it</h3>
        {STARTERS.map((s) => <div key={s} className="jc-ask"><p>{s}</p><Copy text={s} /></div>)}
      </section>
      <p className="jc-hint">Using several agents? Connect each one. An agent takes a comment before it starts, so two agents don’t do the same work.</p>
    </>
  );
}
