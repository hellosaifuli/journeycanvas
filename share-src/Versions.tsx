/** For teammates: every version of a link, and two of them side by side. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useStorybookState } from 'storybook/manager-api';
import { SIZES, screenName, sizeOf } from 'addon/journey';
import type { Screen } from 'addon/journey';
import { Button, many, when } from 'addon/page/bits';
import { ArrowLeftIcon, CheckIcon, ChevronSmallDownIcon, ChevronSmallRightIcon } from 'addon/page/icons';
import { colorsIn } from 'addon/page/styles';
import type { Version } from 'addon/share/api';
import { shelf } from './bundle';
import type { Shelf } from './bundle';
import { compare } from './compare';
import type { Kind } from './compare';
import { Trouble, bundleOf, useServer, versions } from './server';

/** The two to compare, and the row that somebody pressed. */
export interface Chosen { list: Version[]; left: number; right: number; from: HTMLElement }

const wrong = (e: unknown) => (e instanceof Trouble && e.why === 'offline' ? 'You’re offline.' : e instanceof Trouble && e.why === 'damaged' ? 'This version can’t be opened.' : (e instanceof Trouble && e.says) || 'That didn’t work.');

/* ---------- The list ---------- */

export function Versions({ onPick }: { onPick: (c: Chosen) => void }) {
  const { feedback } = useServer(), [list, setList] = useState<Version[]>(), [bad, setBad] = useState(''), [again, setAgain] = useState(0);
  // A new version or approval shows here too.
  const news = feedback && `${feedback.version} ${feedback.approvals.map((a) => `${a.name} ${a.at}`)}`;
  useEffect(() => {
    let here = true;
    versions().then((all) => { if (here) { setList(all); setBad(''); } }, (e) => { if (here) setBad(wrong(e)); });
    return () => { here = false; };
  }, [news, again]);

  if (!list) return bad ? <><p className="jc-hint">{bad}</p><div><Button kind="line" onClick={() => setAgain(again + 1)}>Try again</Button></div></> : <p className="jc-hint" role="status">Loading</p>;
  const online = feedback?.version ?? list[0]?.n, kept = list.filter((v) => v.kept);
  return (
    <ol className="vers">
      {list.map((v) => {
        // The one online is compared with the one before it, and any other with the one online.
        const other = v.n === online ? kept.find((o) => o.n < v.n) : kept.find((o) => o.n === online), can = v.kept && !!other;
        const about = (
          <>
            <span className="ver-top"><b>Version {v.n}</b>{v.n === online && <i>Online now</i>}<time dateTime={v.at}>{when(v.at)}</time></span>
            <span className="ver-by">{[v.by, many(v.screens, 'screen'), !v.kept && 'pictures not kept'].filter(Boolean).join(', ')}</span>
            {v.approvals.map((a) => (a.takenBackAt
              ? <span key={`${a.name} ${a.at}`} className="ver-by"><span>{a.name} took their approval back</span>{!a.team && <i className="jc-ai">Client</i>}</span>
              : <span key={`${a.name} ${a.at}`} className="ver-ok"><CheckIcon size={11} /><span>Approved by {a.name}</span>{!a.team && <i className="jc-ai">Client</i>}</span>))}
          </>
        );
        return (
          <li key={v.n}>
            {can ? <button type="button" data-row className="ver" title="Compare" onClick={(e) => onPick({ list, left: Math.min(v.n, other.n), right: Math.max(v.n, other.n), from: e.currentTarget })}>{about}</button> : <div className="ver">{about}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Two side by side ---------- */

const TAGS: Record<Kind, string> = { changed: 'Changed', added: 'Added', removed: 'Removed', same: '' };
/** How wide a picture is when there is room. */
const WIDTHS = { phone: 300, tablet: 420, desktop: 620 }, GAP = 16;

export function Compare({ list, left: was, right: is, onClose }: Chosen & { onClose: () => void }) {
  const { theme } = useStorybookState() as any, { feedback } = useServer();
  const [left, setLeft] = useState(was), [right, setRight] = useState(is), [both, setBoth] = useState<{ left: Shelf; right: Shelf; l: number; r: number }>();
  const [bad, setBad] = useState(''), [again, setAgain] = useState(0), [all, setAll] = useState(false), [room, setRoom] = useState(0), /* On a phone one of the two shows at a time. */ [first, setFirst] = useState(false);
  const root = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), kept = list.filter((v) => v.kept);

  // Also when the button that had the keys is gone, such as Try again.
  useEffect(() => { if (!root.current!.contains(document.activeElement)) root.current!.focus({ preventScroll: true }); });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    watch.observe(body.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    let here = true;
    setBad('');
    Promise.all([bundleOf(left), bundleOf(right)]).then(([a, b]) => { if (here) { setBoth({ left: shelf(a), right: shelf(b), l: left, r: right }); body.current?.scrollTo(0, 0); } }, (e) => { if (here) { setBoth(undefined); setBad(wrong(e)); } });
    return () => { here = false; };
  }, [left, right, again]);
  // The pictures of the versions that were here before give their memory back.
  useEffect(() => () => { both?.left.release(); both?.right.release(); }, [both]);

  const pairs = useMemo(() => (both ? compare(both.left.bundle, both.right.bundle) : []), [both]), ready = both?.l === left && both.r === right;
  const count = (k: Kind) => pairs.filter((p) => p.kind === k).length, same = count('same');
  const sum = [count('changed') && `${count('changed')} changed`, count('added') && `${count('added')} added`, count('removed') && `${count('removed')} removed`].filter(Boolean).join(', ') || 'Nothing changed';
  const narrow = room > 0 && room < 620, online = feedback?.version;

  const pick = (label: string, value: number, other: number, set: (n: number) => void) => (
    <label className="jc-select"><select aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>{kept.map((v) => <option key={v.n} value={v.n} disabled={v.n === other}>Version {v.n}{v.n === online && !narrow ? ', online now' : ''}</option>)}</select><ChevronSmallDownIcon size={9} /></label>
  );
  const show = (p: (typeof pairs)[number]) => {
    const at = (p.after ?? p.before)!, from = p.after ? both!.right.bundle : both!.left.bundle, name = screenName(at, from.stories);
    // Two that are next to each other have the same width, also when one of them is for a phone.
    const size = [p.before && sizeOf(both!.left.bundle.journey, p.before), p.after && sizeOf(both!.right.bundle.journey, p.after)].flatMap((s) => s ?? []).sort((a, b) => SIZES[b].width - SIZES[a].width)[0];
    const width = Math.floor(Math.min(WIDTHS[size] * (narrow ? 1.2 : 1), narrow || p.kind === 'same' ? room : (room - GAP) / 2));
    const one = (s: Screen | undefined, side: 'l' | 'r') => <Shot key={`${both![side]} ${side}`} version={both![side]} shelf={side === 'l' ? both!.left : both!.right} screen={s} name={name} width={width} size={size} off={narrow && p.kind !== 'same' && first !== (side === 'l')} />;
    return (
      <section key={`${both!.l} ${both!.r} ${at.id} ${p.kind}`} className="pair" aria-label={`${name}${TAGS[p.kind] && `, ${TAGS[p.kind].toLowerCase()}`}`}>
        <h3>{name}{TAGS[p.kind] && <i data-kind={p.kind}>{TAGS[p.kind]}</i>}</h3>
        <div className="shots">{p.kind === 'same' ? one(p.after, 'r') : <>{one(p.before, 'l')}{one(p.after, 'r')}</>}</div>
      </section>
    );
  };

  return (
    <div ref={root} className="jc compare" role="dialog" aria-modal="true" aria-label="Compare versions" tabIndex={-1} style={colorsIn(theme)} data-narrow={narrow || undefined} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header className="jc-top">
        <Button icon={<ArrowLeftIcon size={13} />} aria-label="Back to the journey" title="Back to the journey" onClick={onClose} />
        {pick('The older version', left, right, setLeft)}<span aria-hidden="true">and</span>{pick('The newer version', right, left, setRight)}
        <p role="status">{bad ? '' : ready ? sum : 'Loading'}</p>
      </header>
      <div ref={body} className="compare-body" tabIndex={-1} data-wait={!ready || undefined}>
        {bad && <div className="compare-bad"><p>{bad}</p><Button kind="line" onClick={() => setAgain(again + 1)}>Try again</Button></div>}
        {both && room > 0 && !bad && (
          <>
            <div className="pairs">{pairs.filter((p) => p.kind !== 'same').map(show)}</div>
            {same > 0 && <Button className="jc-fold" icon={all ? <ChevronSmallDownIcon size={8} /> : <ChevronSmallRightIcon size={8} />} aria-expanded={all} onClick={() => setAll(!all)}>{many(same, 'screen')} the same</Button>}
            {all && <div className="pairs">{pairs.filter((p) => p.kind === 'same').map(show)}</div>}
          </>
        )}
      </div>
      {narrow && ready && pairs.length > same && <div className="flip" role="group" aria-label="Which version to show"><button type="button" aria-pressed={first} onClick={() => setFirst(true)}>Version {left}</button><button type="button" aria-pressed={!first} onClick={() => setFirst(false)}>Version {right}</button></div>}
    </div>
  );
}

/** The frozen screen of one version. It is made once it comes near, and shows all of its page, so that nothing that changed is out of sight. */
function Shot({ version, shelf: from, screen: s, name, width, size, off }: { version: number; shelf: Shelf; screen?: Screen; name: string; width: number; size: keyof typeof SIZES; off: boolean }) {
  const [near, setNear] = useState(false), [tall, setTall] = useState(0), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver((news) => { if (news.some((e) => e.isIntersecting)) { watch.disconnect(); setNear(true); } }, { rootMargin: '400px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const real = SIZES[s ? sizeOf(from.bundle.journey, s) : size], k = width / SIZES[size].width, height = tall || real.height;
  const story = s?.story && Object.hasOwn(from.bundle.screens, s.story) ? s.story : undefined;
  const loaded = useCallback((e: { currentTarget: HTMLIFrameElement }) => { const h = e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 0; if (h > real.height + 1) setTall(Math.min(h, 6000)); }, [real.height]);
  return (
    <figure data-off={off || undefined} style={{ width } as CSSProperties}>
      <figcaption>Version {version}</figcaption>
      <div ref={box} className="shot" data-none={!story || undefined} style={{ width: real.width * k, height: story || s ? height * k : Math.min(real.height * k, 240) }}>
        {story ? near && <iframe src={from.urlOf(story)} title={`${name}, version ${version}`} tabIndex={-1} onLoad={loaded} style={{ width: real.width, height, transform: `scale(${k})` }} />
          : <p>{!s ? 'Not in this version' : s.missing ? <><b>{s.missing}</b>Not built yet{s.note && <small>{s.note}</small>}</> : 'Its story is gone'}</p>}
      </div>
    </figure>
  );
}
