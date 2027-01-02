/** The tools at the bottom of the canvas, the zoom beside them, and help in the corner. They work as they do in design tools. */
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AddIcon, ChevronSmallDownIcon, CommentIcon, PointerDefaultIcon, PointerHandIcon, QuestionIcon } from './icons';
import { Button, Popover, keyText } from './bits';

/** What a press on the canvas does. */
export type Tool = 'move' | 'hand' | 'connect' | 'comment';

const ConnectIcon = ({ size = 14 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true"><circle cx="2.75" cy="3" r="1.95" /><circle cx="11.25" cy="11" r="1.95" /><path d="M4.7 3H5.5A1.5 1.5 0 0 1 7 4.5v5A1.5 1.5 0 0 0 8.5 11h.8" /></svg>;

/** One line in a menu: what it does on the left, its key on the right. */
export const Do = ({ children, keys, icon, danger, first, ...rest }: { children: ReactNode; keys?: string; icon?: ReactNode; danger?: boolean; first?: boolean; disabled?: boolean; onClick: () => void }) => (
  <button type="button" data-row data-first={first || undefined} className={`jc-row ${danger ? 'jc-row-danger' : ''}`} {...rest}>{icon}<span>{children}</span>{keys && <kbd>{keyText(keys)}</kbd>}</button>
);

interface ToolsProps {
  tool: Tool; onTool: (t: Tool) => void; readOnly: boolean; mayComment: boolean; empty: boolean; adding: boolean; onAdd: () => void;
  zoom: number; act: (what: 'in' | 'out' | 'fit' | 'chosen' | 'real') => void; chosen: boolean; panels: boolean; onPanels: () => void;
}

export function Tools({ tool, onTool, readOnly, mayComment, empty, adding, onAdd, zoom, act, chosen, panels, onPanels }: ToolsProps) {
  const [open, setOpen] = useState(false), at = useRef<HTMLButtonElement>(null);
  const pick = (t: Tool, label: string, key: string, icon: ReactNode) => <Button className="jc-tool" icon={icon} aria-label={label} data-tip={label} data-key={key} aria-keyshortcuts={key} on={tool === t && !adding} disabled={empty && (t === 'connect' || t === 'comment')} onClick={() => onTool(tool === t ? 'move' : t)} />;
  const go = (what: Parameters<typeof act>[0]) => () => { setOpen(false); act(what); };
  return (
    <>
      <div className="jc-tools" role="toolbar" aria-label="Canvas tools">
        {pick('move', 'Move', 'V', <PointerDefaultIcon size={14} />)}
        {pick('hand', 'Hand', 'H', <PointerHandIcon size={14} />)}
        {!readOnly && pick('connect', 'Connect', 'X', <ConnectIcon />)}
        {mayComment && pick('comment', 'Comment', 'C', <CommentIcon size={14} />)}
        {!readOnly && <Button className="jc-tool jc-tool-add" icon={<AddIcon size={14} />} aria-label="Add screens" data-tip="Add screens" data-key="F" aria-keyshortcuts="F" title={undefined} on={adding} onClick={onAdd}>Add screens</Button>}
        <button ref={at} type="button" className="jc-zoom" aria-haspopup="dialog" aria-expanded={open} aria-label={`Zoom, ${Math.round(zoom * 100)}%`} onClick={() => setOpen(!open)}><output>{Math.round(zoom * 100)}%</output><ChevronSmallDownIcon size={8} /></button>
      </div>
      {open && (
        <Popover x={(at.current?.offsetParent as HTMLElement).offsetLeft - (at.current?.offsetParent as HTMLElement).offsetWidth / 2 + at.current!.offsetLeft + at.current!.offsetWidth - 224} y={(at.current?.offsetParent as HTMLElement).offsetTop - 8} above label="Zoom" className="jc-menu jc-zoom-menu" onClose={() => setOpen(false)}>
          <Do first keys="+" onClick={() => act('in')}>Zoom in</Do>
          <Do keys="-" onClick={() => act('out')}>Zoom out</Do>
          <Do keys="shift 1" disabled={empty} onClick={go('fit')}>Show every screen</Do>
          <Do keys="shift 2" disabled={!chosen} onClick={go('chosen')}>Zoom to what is chosen</Do>
          <Do keys="shift 0" disabled={empty} onClick={go('real')}>Real size, 100%</Do>
          <Do keys="mod \" onClick={() => { setOpen(false); onPanels(); }}>{panels ? 'Hide the panels' : 'Show the panels'}</Do>
        </Popover>
      )}
    </>
  );
}

/* ---------- Help ---------- */

const KEYS: [string, [keys: string, what: string, /** Only for somebody who may do that. */ needs?: true | 'comments'][]][] = [
  ['Tools', [['V', 'Move'], ['H', 'Hand'], ['X', 'Connect', true], ['C', 'Comment', 'comments'], ['F', 'Add screens', true], ['P', 'Play'], ['J', 'Open and close Journeys']]],
  ['Move around', [['scroll', 'Move the canvas'], ['mod scroll', 'Zoom'], ['+ / -', 'Zoom in and out'], ['space drag', 'Move from anywhere'], ['shift 1', 'Show every screen'], ['shift 2', 'Zoom to what is chosen'], ['shift 0', 'Real size'], ['N', 'Next screen'], ['mod \\', 'Hide the panels']]],
  ['Edit', [['alt drag', 'Copy a screen', true], ['mod D', 'Duplicate', true], ['mod C', 'Copy', true], ['mod V', 'Paste', true], ['mod A', 'Choose every screen'], ['arrows', 'Move a little', true], ['delete', 'Remove', true], ['mod Z', 'Undo', true], ['mod shift Z', 'Redo', true]]],
];

export function Help({ readOnly, mayComment, start, onStart, keys, onKeys }: { readOnly: boolean; mayComment: boolean; start: boolean; onStart: () => void; keys: boolean; onKeys: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="jc-help" icon={<QuestionIcon size={14} />} aria-label="Help" aria-haspopup="dialog" aria-expanded={open || keys} onClick={() => { if (keys) onKeys(false); else setOpen(!open); }} />
      {open && (
        <Popover x={99999} y={99999} label="Help" className="jc-menu jc-help-menu" onClose={() => setOpen(false)}>
          {!start && <Do first onClick={() => { setOpen(false); onStart(); }}>Get started</Do>}
          <Do first={start} keys="?" onClick={() => { setOpen(false); onKeys(true); }}>Keyboard shortcuts</Do>
          <a data-row className="jc-row" href="https://github.com/hellosaifuli/journeycanvas#readme" target="_blank" rel="noreferrer">Guide</a>
        </Popover>
      )}
      {keys && (
        <Popover x={99999} y={99999} label="Keyboard shortcuts" className="jc-keys" onClose={() => onKeys(false)}>
          {KEYS.map(([group, list]) => (
            <section key={group}>
              <h3>{group}</h3>
              <dl>{list.filter(([, , needs]) => (needs === 'comments' ? mayComment : !(needs && readOnly))).map(([k, what]) => <div key={k}><dt>{what}</dt><dd><kbd>{keyText(k)}</kbd></dd></div>)}</dl>
            </section>
          ))}
        </Popover>
      )}
    </>
  );
}
