/** The Share button's box: one link that opens this journey for somebody else. */
import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { LinkIcon } from './icons';
import { PAGE_URL } from '../protocol';
import { Button, Popover, copyText } from './bits';
import { LOCAL } from './where';

export const linkTo = (address: string, slug: string, rest = '') => `${address}?path=${PAGE_URL}${slug}${rest}`;

export function Share({ slug, rest, online = '', readOnly, onOnline, onClose }: { slug: string; rest?: string; online?: string; readOnly: boolean; onOnline: (address: string) => Promise<unknown>; onClose: () => void }) {
  const [text, setText] = useState(online), [copied, setCopied] = useState(false), [wrong, setWrong] = useState('');
  useEffect(() => setText(online), [online]);
  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); } }, [copied]);
  const ask = LOCAL && !readOnly;

  const copy = async () => {
    let address = location.origin + location.pathname;
    if (ask) {
      const late = () => new Promise<never>((_, no) => setTimeout(() => no('Storybook isn’t answering. Check that it is still running in the terminal.'), 5000));
      try { address = text.trim() === online ? online : (await Promise.race([onOnline(text), late()]) as { online?: string }).online ?? ''; } catch (e) { return setWrong(String(e)); }
      if (!address) return;
    }
    await copyText(linkTo(address, slug, rest));
    setCopied(true);
  };

  return (
    <Popover x={99999} y={4} label="Share this journey" className="jc-share" onClose={onClose}>
      <p className="jc-pop-title">Share this journey</p>
      {ask && (
        <label className="jc-field">
          <span>Where your Storybook is online</span>
          <input data-first type="url" inputMode="url" spellCheck={false} value={text} placeholder="storybook.example.com" aria-invalid={!!wrong || undefined} onChange={(e) => { setText(e.target.value); setWrong(''); }} onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' && text.trim()) void copy(); }} />
        </label>
      )}
      {wrong && <p className="jc-warn" role="alert">{wrong}</p>}
      <Button kind="solid" icon={<LinkIcon size={12} />} disabled={ask && !text.trim()} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</Button>
      {ask && <p className="jc-soon">Client link with a password <span className="jc-tag">Coming soon</span></p>}
      <b className="jc-sr" role="status">{copied ? 'Copied' : ''}</b>
    </Popover>
  );
}
