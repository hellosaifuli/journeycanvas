/** For somebody who is new here: the first page, and a short list that ticks itself while they work. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckIcon, ChevronSmallDownIcon, CloseIcon, SearchIcon } from './icons';
import { SIZES } from '../journey';
import type { Size, Stories } from '../journey';
import { Button, keyText, many, touch } from './bits';
import { likelyScreens, usualSize } from './tree';

/* ---------- The first page ---------- */

/** What the addon does, one thing at a time, on a little journey that isn't anybody's. */
const SHOWS = ['Connect your screens', 'Play them like the real app', 'See which screens are missing', 'Comment on the spot', 'Approve it and share the link'];

function Tour() {
  const [at, setAt] = useState(0), [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setAt((n) => (n + 1) % SHOWS.length), 2800);
    return () => clearInterval(t);
  }, [held]);
  const phone = (n: number, x: number, y: number, children?: ReactNode) => (
    <g className="jc-tour-screen" data-n={n} transform={`translate(${x} ${y})`}>
      <rect width="84" height="128" rx="8" />{children}
    </g>
  );
  return (
    <div className="jc-tour" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <svg viewBox="0 0 400 212" data-at={at} role="img" aria-label={SHOWS[at]}>
        <path className="jc-tour-line" pathLength="1" d="M108 86H158" /><path className="jc-tour-line" pathLength="1" d="M242 86H292" />
        <path className="jc-tour-line jc-tour-late" pathLength="1" d="M242 86H254Q266 86 266 98V156Q266 168 278 168H292" />
        {phone(1, 24, 22, <><rect className="jc-t-fill" x="10" y="12" width="64" height="44" rx="4" /><path d="M10 68H58M10 78H44" /><rect className="jc-t-button" x="10" y="100" width="64" height="16" rx="8" /></>)}
        {phone(2, 158, 22, <><path d="M10 18H50" /><rect className="jc-t-fill" x="10" y="30" width="64" height="16" rx="4" /><rect className="jc-t-fill" x="10" y="52" width="64" height="16" rx="4" /><path d="M10 82H36M56 82H74" /><rect className="jc-t-button" x="10" y="100" width="64" height="16" rx="8" /></>)}
        <g className="jc-tour-screen" data-n="3" transform="translate(292 44)"><rect width="84" height="70" rx="8" /><path className="jc-t-tick" d="M32 36L40 44L54 28" /></g>
        <g className="jc-tour-lost"><rect x="292" y="136" width="84" height="64" rx="8" /><path d="M306 158H350M306 170H336" /></g>
        <g className="jc-tour-pin"><path d="M206 44a13 13 0 1 1 13 13h-13z" /><path d="M213 41H225M213 47H221" /></g>
        <g className="jc-tour-ok"><rect x="146" y="176" width="108" height="26" rx="13" /><path d="M160 189L165 194L174 184" /><text x="182" y="193.500">Approved</text></g>
        <path className="jc-tour-hand" d="M0 0l13 6.200-5.400 1.700-2.700 5.400z" />
      </svg>
      <ol>{SHOWS.map((s, i) => <li key={s}><button type="button" aria-current={i === at || undefined} onClick={() => { setAt(i); setHeld(true); }}>{s}</button></li>)}</ol>
    </div>
  );
}

/** Above this many, choosing for somebody would be a guess. */
const FEW = 12;

/** `first`: this is the whole page and not a box that somebody opened. `like`: the size of the journeys that are here already. */
export function NewJourney({ stories, first, like, onCreate }: { stories?: Stories; first?: boolean; like?: Size; onCreate: (name: string, size: Size, stories: string[]) => Promise<void> }) {
  const [name, setName] = useState(''), [chosen, setSize] = useState<Size>(), [busy, setBusy] = useState(false), [find, setFind] = useState(''), [nameless, setNameless] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  // The page starts with the name, unless the keyboard is in use somewhere else.
  useEffect(() => { const at = document.activeElement; if (first && !touch() && (!at || at === document.body || at.matches('.jc'))) box.current?.focus({ preventScroll: true }); }, []);
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  // Most Storybooks say it themselves, with stories that are called "Mobile" or "Phone".
  const usual = useMemo(() => usualSize(stories ?? {}, innerWidth < 600 ? 'phone' : 'desktop'), [stories]), size = chosen ?? like ?? usual;
  const found = useMemo(() => (stories ? likelyScreens(stories, size) : []), [stories, size]);
  const on = (id: string) => turned[id] ?? found.length <= FEW, picked = found.filter((s) => on(s.id));
  const label = (s: (typeof found)[number]) => s.title.split('/').pop()!.trim();
  return (
    <form className="jc-new" onSubmit={(e) => {
      e.preventDefault();
      if (busy) return;
      if (!name.trim()) { setNameless(true); box.current!.focus(); return; }
      setBusy(true);
      onCreate(name.trim(), size, picked.map((s) => s.id)).catch(() => setBusy(false));
    }}>
      <label className="jc-field"><span>Journey name</span><input ref={box} data-first value={name} placeholder="Sign up" aria-invalid={nameless || undefined} aria-describedby={nameless ? 'jc-nameless' : undefined} onChange={(e) => { setName(e.target.value); setNameless(false); }} /></label>
      {nameless && <p id="jc-nameless" className="jc-sr" role="alert">Give it a name first</p>}
      <fieldset className="jc-sizes"><legend>Screens are for</legend>{(Object.keys(SIZES) as Size[]).map((k) => <label key={k}><input type="radio" name="jc-size" value={k} checked={size === k} onChange={() => setSize(k)} /><span>{SIZES[k].label}</span></label>)}</fieldset>
      {found.length > 0 && (
        <fieldset className="jc-found">
          <legend>Start with these screens</legend>
          {found.length > FEW && <label className="jc-search"><SearchIcon size={13} /><input type="search" value={find} placeholder={`Find in ${found.length} screens`} aria-label="Find a screen" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} /></label>}
          <div>{found.filter((s) => s.title.toLowerCase().includes(find.trim().toLowerCase())).map((s) => <label key={s.id} title={s.title}><input type="checkbox" checked={on(s.id)} onChange={() => setTurned({ ...turned, [s.id]: !on(s.id) })} /><span>{label(s)}</span></label>)}</div>
        </fieldset>
      )}
      <Button kind="solid" type="submit" disabled={busy}>{picked.length ? `Create with ${many(picked.length, 'screen')}` : 'Create journey'}</Button>
    </form>
  );
}

export const Welcome = ({ stories, onCreate, onAgents }: { stories: Stories; onCreate: (name: string, size: Size, stories: string[]) => Promise<void>; onAgents: () => void }) => (
  <div className="jc-blank jc-welcome">
    <div>
      <h1>Make your first journey</h1>
      <p>A journey is a map of the screens people go through, made of your own stories.</p>
      <NewJourney first stories={stories} onCreate={onCreate} />
      <p>Or <button type="button" className="jc-link" onClick={onAgents}>let your AI agent draft one</button>.</p>
    </div>
    <Tour />
  </div>
);

/* ---------- Get started ---------- */

export type Step = 'add' | 'connect' | 'play' | 'missing' | 'comment' | 'approve' | 'look' | 'read';
const STEPS: Record<Step, { name: string; how: string; /** Without a keyboard. */ touch?: string }> = {
  add: { name: 'Add your screens', how: 'Pick stories from the list, or drag them from the sidebar.' },
  connect: { name: 'Connect them', how: 'Drag the blue dot on a screen to the next one.' },
  play: { name: 'Play the journey', how: 'Press the real buttons to go from screen to screen.' },
  missing: { name: 'See what’s missing', how: 'Screens nobody built yet, and ones that lead nowhere.' },
  comment: { name: 'Comment on a screen', how: 'Press C, then the spot you mean.', touch: 'Press the comment tool, then the spot you mean.' },
  approve: { name: 'Approve it', how: 'Under Review. You’re told when an approved screen changes later.' },
  look: { name: 'Look closely', how: `Press a screen twice for its real size. ${keyText('mod scroll')} zooms.` },
  read: { name: 'Read the comments', how: 'They’re on the screens, and listed under Review.' },
};
const EDITOR: Step[] = ['add', 'connect', 'play', 'missing', 'comment', 'approve'], VIEWER: Step[] = ['play', 'look', 'read'];

const KEY = 'journey-canvas/start';
interface Kept { did: Step[]; /** Every step was done once. */ over?: boolean; shut?: boolean; small?: boolean }

/** What this person has done so far, kept in their browser. `facts` is what the open journey has already. */
export function useStart(readOnly: boolean, facts: Partial<Record<Step, boolean>>, journey?: string) {
  const [kept, setKept] = useState<Kept>(() => { try { return { did: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { did: [] }; } });
  const change = useCallback((by: (k: Kept) => Kept) => setKept((k) => { const next = by(k); if (next !== k) try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private window */ } return next; }), []);
  const steps = (readOnly ? VIEWER : EDITOR).map((id) => ({ id, ...STEPS[id], done: !!kept.over || kept.did.includes(id) || !!facts[id] })), all = steps.every((s) => s.done);
  // Once everything is done the list has nothing left to say. It only stays where the last step was done, until that journey or the page is left.
  const [ended, setEnded] = useState<string>();
  useEffect(() => setEnded(undefined), [journey]);
  useEffect(() => { if (all && !kept.over) { setEnded(journey); change((k) => ({ ...k, over: true })); } }, [all, kept.over]);
  return {
    steps, open: !kept.shut && (!kept.over || (!!journey && ended === journey)), small: !!kept.small,
    did: useCallback((step: Step) => change((k) => (k.did.includes(step) ? k : { ...k, did: [...k.did, step] })), []),
    shut: () => change((k) => ({ ...k, shut: true })),
    fold: () => change((k) => ({ ...k, small: !k.small })),
    again: () => change(() => ({ did: [] })),
  };
}

/** At the foot of the panel for what is chosen. While that is away it's a small button on the canvas, which can be opened. */
export function GetStarted({ start, small, onStep }: { start: ReturnType<typeof useStart>; small?: boolean; onStep: (step: Step) => void }) {
  const [turned, setTurned] = useState(false), folded = small ? !turned : start.small;
  const { steps } = start, left = steps.filter((s) => !s.done), next = left[0]?.id;
  return (
    <section className="jc-steps" data-small={folded || undefined} aria-label="Get started">
      <header>
        <button type="button" aria-expanded={!folded} onClick={() => (small ? setTurned(!turned) : start.fold())}><b>{left.length ? 'Get started' : 'That’s everything'}</b><span>{steps.length - left.length} of {steps.length}</span><ChevronSmallDownIcon size={8} /></button>
        <Button icon={<CloseIcon size={9} />} aria-label="Close get started" onClick={start.shut} />
      </header>
      {!folded && <ol>{steps.map((s) => <li key={s.id} data-done={s.done || undefined}><button type="button" aria-current={s.id === next ? 'step' : undefined} onClick={() => onStep(s.id)}><i>{s.done && <CheckIcon size={9} />}</i><span>{s.name}{s.id === next && <small>{(touch() && s.touch) || s.how}</small>}{s.done && <b className="jc-sr">, done</b>}</span></button></li>)}</ol>}
    </section>
  );
}
