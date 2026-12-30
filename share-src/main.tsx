/** The page behind a link with a password: first only the password, then the addon's own page with the journey. */
import { Component, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Page } from 'addon/page/Page';
import { use } from './bundle';
import { start } from './manager-api';
import { Trouble, pass, view } from './view';
import type { Why } from './view';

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

function Shared() {
  const [state, setState] = useState<'ask' | 'busy' | 'through' | 'open'>(pass.get() ? 'busy' : 'ask');
  const [why, setWhy] = useState<Why>(), [tries, setTries] = useState(0), [see, setSee] = useState(false), [typed, setTyped] = useState('');
  const box = useRef<HTMLInputElement>(null), title = useRef<HTMLHeadingElement>(null);
  const kept = useRef(!!pass.get());

  const open = async (by: Parameters<typeof view>[0]) => {
    setState('busy');
    setWhy(undefined);
    try {
      const b = await view(by);
      use(b);
      start(b.slug, b.stories);
      setTyped('');
      setState('through');
      if (!still) await new Promise((r) => setTimeout(r, 480));
      document.title = `${b.journey.name}, Journey Canvas`;
      setState('open');
    } catch (e) {
      const reason = e instanceof Trouble ? e.why : 'down';
      if (NOTE[reason]) kept.current = false;
      flushSync(() => { setWhy(reason); setTries((n) => n + 1); setState('ask'); });
      if (NOTE[reason]) { box.current?.focus(); box.current?.select(); } else title.current?.focus();
    }
  };
  const retry = () => { const p = pass.get(); if (p) void open({ pass: p }); else if (typed) void open({ password: typed }); else location.reload(); };
  useEffect(() => { const p = pass.get(); if (p) void open({ pass: p }); else box.current?.focus(); }, []);

  if (state === 'open') return <Safe><div className="journey"><Page /></div></Safe>;

  const stop = why && STOP[why], busy = state !== 'ask';
  return (
    <>
      <Top />
      <main className="gate" data-line={stop ? 'cut' : state === 'through' ? 'through' : 'in'}>
        {stop ? (
          <>
            <h1 ref={title} tabIndex={-1}>{stop[0]}</h1>
            <p className="block end">{stop[1]}</p>
            {(why === 'offline' || why === 'down') && <button type="button" className="btn" onClick={retry}>Try again</button>}
          </>
        ) : kept.current ? (
          <><h1>Opening</h1><p className="block end" role="status">Getting the screens</p></>
        ) : (
          <>
            <h1><label htmlFor="password">Type the password</label></h1>
            <form key={tries} className="block" data-no={why ? '' : undefined} onSubmit={(e: FormEvent) => { e.preventDefault(); if (typed && !busy) void open({ password: typed }); }}>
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

const Mark = () => <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0d3b33" /><g fill="none" strokeWidth="4"><path d="M4 9h10a7 7 0 0 1 7 7v12" stroke="#ff6fae" /><path d="M4 13h10a3 3 0 0 1 3 3v12" stroke="#ffc933" /><path d="M4 5h10a11 11 0 0 1 11 11v12" stroke="#3d8bff" /></g></svg>;
const Eye = ({ shut }: { shut: boolean }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" />{shut && <path d="M4 4l16 16" />}</svg>;

createRoot(document.getElementById('root')!).render(<Shared />);
