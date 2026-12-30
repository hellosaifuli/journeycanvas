/** Short lines that say when something can't be saved, found or checked. */
import { AlertIcon } from './icons';
import { Button, many } from './bits';
import type { Journey } from '../journey';
import type { Journeys } from './useJourneys';

const WHY = { stopped: 'Storybook has stopped', slow: 'Storybook isn’t answering', back: '' };

/** Stays until everything is saved. The edits are in this tab, and a reload sends them. */
export const Unsaved = ({ why }: { why: Journeys['unsaved'] }) => (
  <div className="jc-unsaved" role="status">
    {why && <span title="Your changes stay in this tab, and are saved when Storybook runs again."><AlertIcon size={12} /><b>Not saved yet</b><small>{WHY[why]}</small></span>}
    {why === 'back' && <Button kind="line" aria-label="Reload to save" title="Reload to save" onClick={() => location.reload()}>Reload<i> to save</i></Button>}
  </div>
);

/** What keeps Storybook from reading its stories, or nothing while it can. */
export const unreadText = (files?: string[]) => files && (files.length === 1 ? `${files[0]} has an error.` : files.length ? `${files[0]} and ${many(files.length - 1, 'other file')} have errors.` : 'Storybook can’t read its stories.');

export const Unchecked = ({ files }: { files?: string[] }) => files ? <div className="jc-unchecked" role="status"><p className="jc-warn">Can’t be checked right now</p><p>{unreadText(files)}</p></div> : null;

/** The address names a journey that isn't here, or somebody deleted the one that was open. */
export const NotHere = ({ asked, name, journeys, slugs, onOpen, readOnly }: { asked: string; name?: string; journeys: Record<string, Journey>; slugs: string[]; onOpen: (slug: string) => void; readOnly: boolean }) => (
  <div className="jc-blank">
    <h1>{name ? `“${name}” isn’t here any more` : 'This journey isn’t in this Storybook'}</h1>
    <p><code>{asked}</code></p>
    <p>{name ? 'Its file was deleted, or somebody switched to another branch.' : 'It may be newer than this Storybook, or somebody deleted it.'}</p>
    {slugs.length ? <div className="jc-else">{slugs.map((s) => <button key={s} type="button" data-row className="jc-row" onClick={() => onOpen(s)}><span>{journeys[s].name}</span><em>{many(journeys[s].screens.length, 'screen')}</em></button>)}</div>
      : !readOnly && <Button kind="line" onClick={() => onOpen('')}>Make a journey</Button>}
  </div>
);
