/** The Share button's box: one link that opens this journey for somebody else. */
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { LinkIcon } from './icons';
import type { Journey, Prints, Stories } from '../journey';
import { PAGE_URL } from '../protocol';
import { isOpen, linkOf } from '../share/api';
import type { Account, SharedLink } from '../share/api';
import { MIN_PASSWORD } from '../share/bundle';
import * as client from '../share/client';
import { Button, Popover, copyText, many, when } from './bits';
import { LOCAL } from './where';

export const linkTo = (address: string, slug: string, rest = '') => `${address}?path=${PAGE_URL}${slug}${rest}`;

const late = () => new Promise<never>((_, no) => setTimeout(() => no('Storybook isn’t answering. Check that it is still running in the terminal.'), 5000));

export function Share({ slug, journey, prints, stories, rest, online = '', project, readOnly, onOnline, onProject, onClose }: { slug: string; journey: Journey; prints: Prints; stories: Stories; rest?: string; online?: string; project?: string; readOnly: boolean; onOnline: (address: string) => Promise<unknown>; onProject: () => Promise<unknown>; onClose: () => void }) {
  const [text, setText] = useState(online), [copied, setCopied] = useState(false), [wrong, setWrong] = useState('');
  useEffect(() => setText(online), [online]);
  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); } }, [copied]);
  /** While screens are copied or somebody signs in, a press beside the box doesn't throw that away. */
  const held = useRef(false);
  const ask = LOCAL && !readOnly;

  const copy = async () => {
    let address = location.origin + location.pathname;
    if (ask) {
      try { address = text.trim() === online ? online : (await Promise.race([onOnline(text), late()]) as { online?: string }).online ?? ''; } catch (e) { return setWrong(String(e)); }
      if (!address) return;
    }
    await copyText(linkTo(address, slug, rest));
    setCopied(true);
  };

  return (
    <Popover x={99999} y={4} label="Share this journey" className="jc-share" onClose={() => { if (!held.current) onClose(); }}>
      <p className="jc-pop-title">Share this journey</p>
      {ask && (
        <label className="jc-field">
          <span>Where your Storybook is online</span>
          <input data-first type="url" inputMode="url" spellCheck={false} value={text} placeholder="storybook.example.com" aria-invalid={!!wrong || undefined} onChange={(e) => { setText(e.target.value); setWrong(''); }} onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' && text.trim()) void copy(); }} />
        </label>
      )}
      {wrong && <p className="jc-warn" role="alert">{wrong}</p>}
      <Button kind="solid" icon={<LinkIcon size={12} />} disabled={ask && !text.trim()} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
      <b className="jc-sr" role="status">{copied ? 'Copied' : ''}</b>
      {ask && !isOpen() && <p className="jc-soon">Client link with a password <span>Coming soon</span></p>}
      {ask && isOpen() && <Hosted slug={slug} journey={journey} prints={prints} stories={stories} project={project} onProject={onProject} onHold={(on) => { held.current = on; }} />}
    </Popover>
  );
}

type Step = 'home' | 'update' | 'password' | 'remove' | 'new' | 'other';
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

/** The client link, for somebody who can't open the team's Storybook. Asks the server nothing until this person has signed in. */
function Hosted({ slug, journey, prints, stories, project, onProject, onHold }: { slug: string; journey: Journey; prints: Prints; stories: Stories; project?: string; onProject: () => Promise<unknown>; onHold: (on: boolean) => void }) {
  /** undefined while it's being looked up, null when signed out. */
  const [account, setAccount] = useState<Account | null | undefined>(() => (client.signedIn() ? undefined : null));
  const [links, setLinks] = useState<SharedLink[]>([]), [step, setStep] = useState<Step>('home');
  const [asking, setAsking] = useState<client.Asking | true>(), [progress, setProgress] = useState<client.Progress>(), [busy, setBusy] = useState(false);
  const [password, setPassword] = useState(''), [comments, setComments] = useState(false);
  /** The password that was just set. The server only keeps a hash, so this is the one moment to copy it. */
  const [fresh, setFresh] = useState(''), [wrong, setWrong] = useState(''), [said, setSaid] = useState('');
  const box = useRef<HTMLElement>(null), job = useRef<AbortController>(undefined), shut = useRef(new AbortController());
  const mine = linkOf(links, project, slug), paid = !!account?.team.paid, off = mine?.online === false, long = !!asking || !!progress;

  // Without the Team plan there is one link at a time, and another journey can have it.
  const other = paid || (mine && !off) ? undefined : links.find((l) => l !== mine && l.online);

  const run = async (act: (signal: AbortSignal) => Promise<void>) => {
    if (job.current) return;
    const mineJob = job.current = new AbortController();
    setBusy(true); setWrong(''); setSaid('');
    try { await act(mineJob.signal); } catch (e) {
      if (mineJob.signal.aborted) return;
      const { error, message } = e as client.Refused;
      if (error === 'signed_out') { setAccount(null); setLinks([]); setStep('home'); setFresh(''); }
      if (error === 'not_paid') { setAccount((a) => a && { ...a, team: { ...a.team, paid: false } }); if (step === 'password') setStep('home'); }
      // Somebody of the team paid or made a link since this box opened.
      if (/^(not_paid|one_free|bad_request)$/.test(error)) void look(shut.current.signal).then(() => { if (error === 'one_free') { setWrong(''); setSaid('Another journey has your one free link'); } }, () => {});
      if (error === 'gone') { setLinks((all) => all.filter((l) => l !== mine)); setStep('home'); setFresh(''); }
      setWrong(message);
    } finally { if (job.current === mineJob) { job.current = undefined; setBusy(false); setAsking(undefined); setProgress(undefined); } }
  };
  const cancel = () => { job.current?.abort(); job.current = undefined; setBusy(false); setAsking(undefined); setProgress(undefined); };
  const look = async (signal: AbortSignal) => { const [who, all] = await Promise.all([client.me(signal), client.shares(signal)]); if (!signal.aborted) { setAccount(who); setLinks(all); } };

  useEffect(() => { shut.current = new AbortController(); if (client.signedIn()) void run(look); return () => { shut.current.abort(); job.current?.abort(); job.current = undefined; }; }, []);
  useEffect(() => {
    onHold(long);
    if (!long) return;
    // Escape would close the whole box. While something runs, it only stops that.
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } };
    window.addEventListener('keydown', key, true);
    return () => { onHold(false); window.removeEventListener('keydown', key, true); };
  }, [long]);
  // The button somebody pressed is gone after each step, so the keyboard goes on in what took its place. It never takes it from another field.
  const view = !account ? (asking ? 'asking' : 'out') : progress ? 'copying' : `${step} ${mine?.id} ${!!fresh}`;
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) box.current?.querySelector<HTMLElement>('[data-next]')?.focus(); }, [view]);

  const signIn = () => run(async (signal) => {
    setAsking(true);
    const who = await client.signIn({ signal, onCode: (a) => { if (!signal.aborted) { setAsking(a); setSaid(`Your code is ${a.code}. Waiting for you to sign in.`); } } });
    const all = await client.shares(signal);
    if (signal.aborted) return;
    setLinks(all); setAccount(who); setSaid('Signed in');
  });
  const publish = (to: { password?: string } | SharedLink) => run(async (signal) => {
    setProgress({ done: 0 }); setSaid('Copying the screens');
    const link = await client.publish({ project: async () => project ?? (await Promise.race([onProject(), late()]) as { project: string }).project, slug, journey, prints, stories, comments, signal, onProgress: (p) => { if (!signal.aborted) setProgress(p); } }, to);
    if (signal.aborted) return;
    // One that ran out makes room for the new one. One with a password comes back when the team pays again.
    const old = !('id' in to) && off && !mine?.password ? mine : undefined;
    if (old) void client.remove(old.id).catch(() => {});
    setLinks((all) => [link, ...all.filter((l) => l.id !== link.id && l !== old)]);
    if (!('id' in to) && to.password) setFresh(to.password);
    setPassword(''); setComments(false); setStep('home'); setSaid('id' in to ? 'The link is up to date' : 'The link is ready');
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'update' && mine) return void publish(mine);
    if (!paid) return void publish({});
    if (password.length < MIN_PASSWORD) { setWrong(`Use at least ${MIN_PASSWORD} characters.`); box.current?.querySelector<HTMLElement>('input')?.focus(); return; }
    if (!mine || step === 'new') return void publish({ password });
    void run(async (signal) => { await client.setPassword(mine.id, password, signal); setLinks((all) => all.map((l) => (l === mine ? { ...l, password: true } : l))); setFresh(password); setPassword(''); setStep('home'); setSaid('The new password works now'); });
  };
  const remove = (link: SharedLink) => run(async (signal) => { await client.remove(link.id, signal); setLinks((all) => all.filter((l) => l !== link)); setFresh(''); setStep('home'); setSaid('The link is removed'); });
  const signOut = () => { cancel(); void client.signOut(); setAccount(null); setLinks([]); setFresh(''); setPassword(''); setStep('home'); setWrong(''); setSaid('Signed out'); };
  const goTo = (to: Step) => { setStep(to); setPassword(''); setComments(false); setWrong(''); setSaid(''); };

  const yes = mine?.approvals?.filter((a) => a.version === mine.version) ?? [];
  const news = mine && [mine.comments && many(mine.comments, 'open comment'), yes.length && (yes.length === 1 ? `approved by ${yes[0].name}` : many(yes.length, 'approval'))].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
  const note = !account || progress ? '' : paid ? mine && `Updated ${when(mine.updatedAt)}` : mine && !off ? mine.until && `Online until ${day(mine.until)}` : off && step !== 'new' ? (mine!.password ? 'Team plan ended' : `Offline since ${day(mine!.until)}`) : !other && 'Online for 30 days';
  const back = <Button key="back" onClick={() => goTo('home')}>Cancel</Button>;
  const form = account && !progress && (mine ? step === 'update' || (step === 'password' && paid) || (step === 'new' && !other) : !other), problem = wrong && <p className="jc-warn" role="alert">{wrong}</p>;
  // What was said on a link is there already.
  const tick = journey.comments.some((c) => !c.link) && <label className="jc-tick"><input type="checkbox" checked={comments} onChange={(e) => setComments(e.target.checked)} />Include comments</label>;
  const field = (
    <div className="jc-fill">
      {/* Shown as text: it's made to be passed on. No spell check, because some browsers send the text away for that. */}
      <input data-next type="text" aria-label="Password" placeholder={`Password, ${MIN_PASSWORD} characters or more`} maxLength={200} autoComplete="off" autoCapitalize="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={password} aria-invalid={!!wrong || undefined} onChange={(e) => { setPassword(e.target.value); setWrong(''); }} />
      <Button aria-label="Suggest a password" onClick={() => { setPassword(client.suggest()); setWrong(''); }}>Suggest</Button>
    </div>
  );

  return (
    <section ref={box} className="jc-hosted" aria-label="Client link" aria-busy={busy || undefined}>
      <div className="jc-pair">
        <b>Client link</b>
        {account === null && !asking && <Button key="in" data-next kind="line" onClick={() => void signIn()}>Sign in</Button>}
        {note && <small>{note}</small>}
      </div>

      {asking && (
        <>
          <output className="jc-connect" aria-label="Your code">{asking === true ? '\u00a0' : asking.code}</output>
          <div className="jc-pair">
            <span className="jc-busy">Waiting</span>
            <span className="jc-acts">
              {asking !== true && asking.url && <a className="jc-btn" href={asking.url} target="_blank" rel="noopener noreferrer">Open page</a>}
              <Button key="stop" data-next onClick={cancel}>Cancel</Button>
            </span>
          </div>
        </>
      )}

      {account && progress && (
        <>
          <div className="jc-pair">
            <span>{progress.of ? `${progress.done} of ${progress.of}` : progress.done === undefined ? 'Uploading' : 'Copying'}</span>
            <Button key="stop" data-next onClick={cancel}>Cancel</Button>
          </div>
          <div className="jc-bar-fill" role="progressbar" aria-label="Copying the screens" aria-valuemin={0} aria-valuemax={progress.of} aria-valuenow={progress.of ? progress.done : undefined}><i style={{ width: `${progress.of ? (progress.done! / progress.of) * 100 : progress.done === undefined ? 100 : 0}%` }} /></div>
        </>
      )}

      {account && !progress && mine && (
        <>
          {!off && <div className="jc-fill"><a href={mine.url} target="_blank" rel="noopener noreferrer">{mine.url.replace(/^https?:\/\//, '')}</a><CopyIt key={`${mine.id} ${fresh}`} data-next={step === 'home' || undefined} text={mine.url} label="Copy" name="Copy the client link" onSay={setSaid} /></div>}
          {fresh && step === 'home' && <div className="jc-fill"><output aria-label="Password">{fresh}</output><CopyIt text={`${mine.url}\nPassword: ${fresh}`} label="Copy both" name="Copy link and password" onSay={setSaid} /></div>}
          {news && step === 'home' && !fresh && <small className="jc-when">{news}</small>}
          {step === 'home' && (
            <div className="jc-acts">
              {off ? <Button data-next onClick={() => goTo('new')}>New link</Button> : <Button onClick={() => goTo('update')}>Update</Button>}
              {paid && <Button onClick={() => goTo('password')}>{mine.password === false ? 'Add a password' : 'New password'}</Button>}
              <Button onClick={() => goTo('remove')}>Remove</Button>
            </div>
          )}
          {step === 'remove' && <div className="jc-pair"><span>Remove this link?</span><span className="jc-pair">{back}<Button data-next kind="line" className="jc-btn-danger" aria-disabled={busy || undefined} onClick={() => void remove(mine)}>Remove</Button></span></div>}
        </>
      )}

      {account && !progress && other && (!mine || step === 'new' || step === 'other') && (step === 'other'
        ? <div className="jc-pair"><span>Remove that link?</span><span className="jc-pair">{back}<Button data-next kind="line" className="jc-btn-danger" aria-disabled={busy || undefined} onClick={() => void remove(other)}>Remove</Button></span></div>
        : <><p className="jc-hint">“{other.name}”{other.project !== project && ' in another project'} has your one free link.</p><div className="jc-acts"><Button data-next onClick={() => goTo('other')}>Remove that link</Button>{mine && back}</div></>)}

      {form && (
        <form key={step} className="jc-form" onSubmit={send}>
          {step !== 'update' && paid && field}
          {step !== 'password' && tick}
          {problem}
          <div className="jc-pair">
            <Button data-next={step === 'update' || !paid || undefined} type="submit" kind="line" className="jc-wide" aria-disabled={busy || undefined}>{!mine || step === 'new' ? 'Create link' : step === 'update' ? 'Update link' : 'Save password'}</Button>
            {mine && back}
          </div>
        </form>
      )}

      {!form && problem}
      {account && !progress && step === 'home' && <div className="jc-pair jc-foot"><span>{account.team.name}</span><Button onClick={signOut}>Sign out</Button></div>}
      <b className="jc-sr" role="status">{said}</b>
    </section>
  );
}

function CopyIt({ text, label, name, onSay, ...rest }: { text: string; label: string; name: string; onSay: (text: string) => void; 'data-next'?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (done) { const t = setTimeout(() => { setDone(false); onSay(''); }, 1800); return () => clearTimeout(t); } }, [done]);
  return <Button {...rest} aria-label={done ? undefined : name} onClick={() => { void copyText(text); setDone(true); onSay('Copied'); }}>{done ? 'Copied' : label}</Button>;
}
