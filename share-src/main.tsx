/** The page behind a link: the password if there is one, then the addon's own page with the journey, to comment on and approve. */
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Page } from 'addon/page/Page';
import { use } from './bundle';
import { Compare, Versions } from './Versions';
import type { Chosen } from './Versions';
import { start, toVersions } from './manager-api';
import { Trouble, enter, keepBundle, listen, now, open, pass, useServer } from './server';
import type { Why } from './server';

const NOTE: Partial<Record<Why, string>> = {
  wrong: 'That isn’t the password. Try again.',
  again: 'Type the password once more.',
  many: 'Too many tries. Try again later.',
};
const STOP: Partial<Record<Why, [title: string, text: string]>> = {
  gone: ['This link doesn’t work', 'Ask the person who sent it to you.'],
  damaged: ['This journey can’t be opened', 'Its file is damaged. Ask the person who sent the link to update it.'],
  offline: ['You’re offline', 'Check your connection, then try again.'],
  down: ['This isn’t working right now', 'Try again in a minute.'],
};
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;

/** Without this, a file that the page trips over would leave it blank. */
class Safe extends Component<{ children: ReactNode }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() { return this.state.broken ? <><Top /><main className="gate" data-line="cut"><h1>{STOP.damaged![0]}</h1><p className="block end">{STOP.damaged![1]}</p></main></> : this.props.children; }
}
const Top = () => <header className="bar"><a className="logo" href="/"><Mark />Journey Canvas</a></header>;

/** What stands before the journey. `again`: the page is open behind it, and only the password is missing. */
function Gate({ again, onOpen }: { again: boolean; onOpen: () => void }) {
  /** At first nobody knows whether there is a password. Most of the time that is over before there is something to read. */
  const [state, setState] = useState<'first' | 'ask' | 'busy' | 'through'>(again ? 'ask' : 'first'), [slow, setSlow] = useState(!!pass.get());
  const [why, setWhy] = useState<Why | undefined>(again ? 'again' : undefined), [tries, setTries] = useState(0), [see, setSee] = useState(false), [typed, setTyped] = useState('');
  const box = useRef<HTMLInputElement>(null), title = useRef<HTMLHeadingElement>(null);
  /** Nothing has to be typed, or not yet. */
  const silent = useRef(!again);

  const go = async (password?: string) => {
    setState(silent.current ? 'first' : 'busy');
    setWhy(undefined);
    try {
      if (again) await enter(password);
      else {
        const b = await open(password);
        use(b);
        keepBundle(now().version, b);
        start(b.slug, b.stories);
        listen();
        document.title = `${b.journey.name}, Journey Canvas`;
      }
      setTyped('');
      if (!still && !silent.current) { setState('through'); await new Promise((r) => setTimeout(r, 480)); }
      onOpen();
    } catch (e) {
      const reason = e instanceof Trouble ? e.why : 'down';
      if (!STOP[reason]) silent.current = false;
      flushSync(() => { setWhy(reason === 'ask' ? undefined : reason); setTries((n) => n + 1); setState('ask'); });
      if (STOP[reason]) title.current?.focus(); else { box.current?.focus(); box.current?.select(); }
    }
  };
  useEffect(() => {
    if (again) { box.current?.focus(); return; }
    void go();
    const t = setTimeout(() => setSlow(true), 700);
    return () => clearTimeout(t);
  }, []);

  const stop = why && STOP[why], busy = state === 'busy' || state === 'through';
  return (
    <>
      <Top />
      <main className="gate" data-line={stop ? 'cut' : state === 'through' ? 'through' : 'in'}>
        {stop ? (
          <>
            <h1 ref={title} tabIndex={-1}>{stop[0]}</h1>
            <p className="block end">{stop[1]}</p>
            {(why === 'offline' || why === 'down') && <button type="button" className="btn" onClick={() => void go(typed)}>Try again</button>}
          </>
        ) : state === 'first' ? (
          slow && <><h1>Opening</h1><p className="block end" role="status">Getting the screens</p></>
        ) : (
          <>
            <h1><label htmlFor="password">Type the password</label></h1>
            <form key={tries} className="block" data-no={why ? '' : undefined} onSubmit={(e: FormEvent) => { e.preventDefault(); if (typed && !busy) void go(typed); }}>
              <input id="password" ref={box} type={see ? 'text' : 'password'} value={typed} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} readOnly={busy} aria-invalid={why === 'wrong' || undefined} aria-describedby="note" onChange={(e) => { setTyped(e.target.value); setWhy(undefined); }} />
              <button type="button" className="see" aria-label="Show the password" aria-pressed={see} onClick={() => { setSee(!see); box.current?.focus(); }}><Eye shut={see} /></button>
              <button type="submit" className="go" aria-disabled={busy || undefined}>{busy ? 'Opening' : 'Open'}</button>
            </form>
            <p id="note" className="note" role="alert">{why && NOTE[why]}</p>
          </>
        )}
      </main>
    </>
  );
}

function Shared() {
  const [opened, setOpened] = useState(false), [chosen, setChosen] = useState<Chosen>(), { locked, newer, history } = useServer();
  // The password went out of date while somebody was here. Their page waits behind it, with all they typed, and the keys go back to where they were.
  const shut = opened && locked, before = useRef<HTMLElement>(null), [through, setThrough] = useState(true);
  useLayoutEffect(() => {
    if (shut) { before.current = lastFocus; setThrough(false); }
  }, [shut]);
  const waiting = opened && (locked || !through);
  useLayoutEffect(() => { if (!waiting && before.current) { before.current.focus({ preventScroll: true }); before.current = null; } }, [waiting]);
  const pick = useCallback((c: Chosen) => setChosen(c), []);
  return (
    <>
      {opened && (
        <Safe>
          <div className="journey" inert={waiting}>
            <div role="status">{newer && <p className="newer">There’s a newer version<button type="button" onClick={() => location.reload()}>Open</button></p>}</div>
            <div inert={!!chosen}><Page versions={history ? { panel: <Versions onPick={pick} />, open: toVersions } : undefined} /></div>
            {chosen && <Compare {...chosen} onClose={() => { flushSync(() => setChosen(undefined)); chosen.from.focus({ preventScroll: true }); }} />}
          </div>
        </Safe>
      )}
      {(!opened || waiting) && <Gate key={String(opened)} again={opened} onOpen={() => { setOpened(true); setThrough(true); }} />}
    </>
  );
}
/** Where the keys were last in the journey. */
let lastFocus: HTMLElement | null = null;
addEventListener('focusin', (e) => { if ((e.target as Element).closest?.('.journey')) lastFocus = e.target as HTMLElement; });

const Mark = () => <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0d3b33" /><g fill="none" strokeWidth="4"><path d="M4 9h10a7 7 0 0 1 7 7v12" stroke="#ff6fae" /><path d="M4 13h10a3 3 0 0 1 3 3v12" stroke="#ffc933" /><path d="M4 5h10a11 11 0 0 1 11 11v12" stroke="#3d8bff" /></g></svg>;
const Eye = ({ shut }: { shut: boolean }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" />{shut && <path d="M4 4l16 16" />}</svg>;

createRoot(document.getElementById('root')!).render(<Shared />);
