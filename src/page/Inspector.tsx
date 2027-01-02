/** The panel on the right while nothing else is open there: the journey, or what is chosen on the canvas. */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { ChevronSmallDownIcon, CloseIcon, OpenInNewTabIcon, PlusIcon, SyncIcon } from './icons';
import { SIZES, resize, screenName, sizeOf } from '../journey';
import type { Journey, Patch, Screen, Size, Stories } from '../journey';
import { Button, arrows, keyText, keyboard, many, toCanvas } from './bits';
import type { Selection } from './Canvas';
import { alignScreens, leftToRight, spaceScreens } from './geometry';
import type { Side } from './geometry';
import { colorsOf, iconOf } from './look';

/** A name you can change where it stands. Enter or a press elsewhere keeps it, and Escape means never mind. */
export function NameBox({ value, label, big, focus, onSave }: { value: string; label: string; big?: boolean; focus?: number; onSave: (name: string) => void }) {
  const [text, setText] = useState(value), box = useRef<HTMLInputElement>(null);
  /** What this box last knew the name to be. Somebody else can change it in the meantime, and then only a name typed here replaces theirs. */
  const known = useRef(value), dropped = useRef(false);
  useEffect(() => { if (document.activeElement !== box.current) { setText(value); known.current = value; } }, [value]);
  useEffect(() => { if (focus) { box.current?.focus(); box.current?.select(); } }, [focus]);
  const save = () => {
    const now = text.trim();
    if (dropped.current || now === known.current) { dropped.current = false; setText(known.current); return; }
    known.current = now || value;
    setText(known.current);
    onSave(now);
  };
  const latest = useRef(save);
  latest.current = save;
  // A press on the canvas can take this box away before it can say that it was left.
  useEffect(() => () => latest.current(), []);
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    dropped.current = e.key === 'Escape';
    toCanvas();
  };
  return <input ref={box} className={`jc-namebox ${big ? 'jc-namebox-big' : ''}`} value={text} aria-label={label} title={text} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={keys} />;
}

const Section = ({ title, count, add, onAdd, children }: { title: string; count?: number; add?: string; onAdd?: () => void; children?: ReactNode }) => (
  <section className="jc-sec">
    <header><h3>{title}{count ? <span>{count}</span> : null}</h3>{onAdd && <Button icon={<PlusIcon size={12} />} aria-label={add} title={add} onClick={onAdd} />}</header>
    {children}
  </section>
);

const Prop = ({ label, children }: { label: string; children: ReactNode }) => <div className="jc-prop"><span>{label}</span>{children}</div>;

/** In a dropdown each arrow key already picks something, so there Enter says that you are done. */
const done = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toCanvas(); } };
const SizeBox = ({ value, readOnly, onSize }: { value: Size; readOnly: boolean; onSize: (s: Size) => void }) => (readOnly ? <em>{SIZES[value].label}, {SIZES[value].width} × {SIZES[value].height}</em> : (
  <label className="jc-select jc-select-wide">
    <select value={value} aria-label="Screen size" onChange={(e) => { onSize(e.target.value as Size); if (!keyboard.last) toCanvas(); }} onKeyDown={done}>{(Object.keys(SIZES) as Size[]).map((k) => <option key={k} value={k}>{SIZES[k].label}, {SIZES[k].width} × {SIZES[k].height}</option>)}</select><ChevronSmallDownIcon size={9} />
  </label>
));

const SIDES: [Side, string, string][] = [
  ['left', 'Line up on the left', 'M1.5 1v12M4 4h8M4 10h5'], ['center', 'Line up the middles', 'M7 1v12M2.5 4h9M4.5 10h5'], ['right', 'Line up on the right', 'M12.5 1v12M10 4H2M10 10H5'],
  ['top', 'Line up at the top', 'M1 1.5h12M4 4v8M10 4v5'], ['middle', 'Line up the centers', 'M1 7h12M4 2.5v9M10 4.5v5'], ['bottom', 'Line up at the bottom', 'M1 12.5h12M4 10V2M10 10V5'],
];

const Arrange = ({ label, d, onClick }: { label: string; d: string; onClick: () => void }) => <Button aria-label={label} title={label} icon={<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>} onClick={() => { onClick(); if (!keyboard.last) toCanvas(); }} />;

interface Props {
  journey: Journey; stories: Stories; readOnly: boolean; mayComment: boolean; selection: Selection; naming: number;
  onEdit: (p: Patch) => void; onSize: (s: Size) => void; onAdd: () => void;
  onShow: (screen: string) => void; /** The screen of the row that somebody points at. */ onPoint: (screen?: string) => void; onLink: (link: string) => void; onConnect: (screen: string) => void; onPick: (screen: string) => void;
  onOpenStory: (story: string) => void; onComment: (id: string) => void; onCommentOn: () => void; onDuplicate: () => void; onRemove: () => void; onClose?: () => void;
  children?: ReactNode;
}

export function Inspector(p: Props) {
  const { journey: j, stories, readOnly, selection } = p;
  const link = selection && 'link' in selection ? j.links.find((l) => l.id === selection.link) : undefined;
  const chosen = link ? [link.from] : selection && 'screens' in selection ? selection.screens : [];
  const colors = colorsOf(j), find = (id: string) => j.screens.find((s) => s.id === id), name = (s: Screen) => screenName(s, stories);
  const one = chosen.length === 1 ? find(chosen[0]) : undefined;
  // A row that goes away can't say that nobody points at it any more.
  useEffect(() => () => p.onPoint(), [chosen.join()]);
  const row = (s: Screen, more: { small?: string; end?: ReactNode; on?: boolean; key?: string; onClick: () => void }) => {
    const Icon = iconOf(s, name(s), stories);
    return <button key={more.key ?? s.id} type="button" data-row className="jc-row" data-kind={s.missing ? 'missing' : undefined} aria-current={more.on || undefined} title={name(s)} onClick={more.onClick} onMouseEnter={() => p.onPoint(s.id)} onMouseLeave={() => p.onPoint()} onFocus={() => p.onPoint(s.id)} onBlur={() => p.onPoint()}><i style={{ color: colors.get(s.id) }}><Icon size={13} /></i><span>{name(s)}{more.small && <small>{more.small}</small>}</span>{more.end}</button>;
  };

  return (
    <aside className="jc-panel jc-inspect" tabIndex={-1} aria-label={one ? 'Chosen screen' : chosen.length ? 'Chosen screens' : 'Journey'} onKeyDown={arrows}>
      {p.onClose && <Button className="jc-inspect-close" icon={<CloseIcon size={11} />} aria-label="Close this panel" onClick={p.onClose} />}
      <div className="jc-panel-body" key={chosen.join()}>
        {one ? <OneScreen {...p} screen={one} link={link?.id} row={row} /> : chosen.length > 1 ? (
          <>
            <h2>{many(chosen.length, 'screen')}</h2>
            {!readOnly && (
              <>
                <div className="jc-align">
                  {SIDES.map(([side, label, d]) => <Arrange key={side} label={label} d={d} onClick={() => p.onEdit(alignScreens(j, chosen, side))} />)}
                  {chosen.length > 2 && <Arrange label="Space evenly" d="M1.5 1v12M12.5 1v12M5.25 4h3.5v6h-3.5z" onClick={() => p.onEdit(spaceScreens(j, chosen))} />}
                </div>
                <Quiet {...p} />
              </>
            )}
          </>
        ) : (
          <>
            {readOnly ? <h2>{j.name}</h2> : <NameBox big value={j.name} label="Journey name" focus={p.naming} onSave={(name) => name && p.onEdit({ name })} />}
            <Prop label="Size"><SizeBox value={j.size} readOnly={readOnly} onSize={p.onSize} /></Prop>
            <Section title="Screens" count={j.screens.length} add="Add screens" onAdd={readOnly ? undefined : p.onAdd}>
              {leftToRight(j).map((s) => {
                const open = j.comments.filter((c) => c.screen === s.id && !c.done).length;
                return row(s, { onClick: () => p.onShow(s.id), end: open ? <em className="jc-dot" aria-label={many(open, 'open comment')}>{open}</em> : undefined });
              })}
            </Section>
          </>
        )}
      </div>
      {p.children}
    </aside>
  );
}

const Quiet = ({ onDuplicate, onRemove }: Pick<Props, 'onDuplicate' | 'onRemove'>) => (
  <div className="jc-acts jc-quiet"><Button title={`Duplicate, ${keyText('mod D')}`} onClick={onDuplicate}>Duplicate</Button><Button title={`Remove, ${keyText('delete')}`} onClick={onRemove}>Remove</Button></div>
);

function OneScreen({ journey: j, stories, readOnly, mayComment, screen: s, link, row, ...p }: Props & { screen: Screen; link?: string; row: (s: Screen, more: { small?: string; end?: ReactNode; on?: boolean; key?: string; onClick: () => void }) => ReactNode }) {
  const story = s.story ? stories[s.story] : undefined, find = (id: string) => j.screens.find((o) => o.id === id)!;
  const out = j.links.filter((l) => l.from === s.id), back = j.links.filter((l) => l.to === s.id), open = j.comments.filter((c) => c.screen === s.id && !c.done);
  const own = screenName({ ...s, name: undefined }, stories), put = (change: Partial<Screen>) => p.onEdit({ screens: { [s.id]: { ...s, ...change } } });
  return (
    <>
      {readOnly ? <h2>{screenName(s, stories)}</h2> : <NameBox key={s.id} big value={screenName(s, stories)} label="Screen name" onSave={(name) => put(s.missing ? { missing: name || s.missing } : { name: !name || name === own ? undefined : name })} />}
      <Prop label="Story">
        {story ? <em title={`${story.title}, ${story.name}`}>{story.title.split('/').pop()}, {story.name}</em> : <em>{s.missing ? 'Not built yet' : 'It’s gone'}</em>}
        {story && <Button icon={<OpenInNewTabIcon size={12} />} aria-label="Open story" title="Open story" onClick={() => p.onOpenStory(story.id)} />}
        {!readOnly && (story ? <Button icon={<SyncIcon size={12} />} aria-label="Use another story" title="Use another story" onClick={() => p.onPick(s.id)} /> : <Button kind="line" onClick={() => p.onPick(s.id)}>Pick a story</Button>)}
      </Prop>
      <Prop label="Size"><SizeBox value={sizeOf(j, s)} readOnly={readOnly} onSize={(size) => p.onEdit(resize(j, size, s.id))} /></Prop>
      <Section title="Leads to" add="Connect to another screen" onAdd={readOnly ? undefined : () => p.onConnect(s.id)}>
        {out.map((l) => row(find(l.to), { key: l.id, small: l.label, on: l.id === link, onClick: () => (readOnly ? p.onShow(l.to) : p.onLink(l.id)) }))}
      </Section>
      {back.length > 0 && <Section title="Comes from">{back.map((l) => row(find(l.from), { key: l.id, small: l.label, onClick: () => p.onShow(l.from) }))}</Section>}
      {(open.length > 0 || mayComment) && (
        <Section title="Comments" add="Comment on a screen" onAdd={mayComment ? p.onCommentOn : undefined}>
          {open.map((c) => <button key={c.id} type="button" data-row className="jc-row" onClick={() => p.onComment(c.id)}><em className="jc-dot" style={{ margin: 0 } as CSSProperties}>{j.comments.indexOf(c) + 1}</em><span>{c.text}</span></button>)}
        </Section>
      )}
      {!readOnly && <Quiet {...p} />}
    </>
  );
}
