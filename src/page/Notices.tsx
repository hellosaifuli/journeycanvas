/** Short lines that say when something can't be saved, found or checked. */
import { AlertIcon } from './icons';
import { Button } from './bits';
import type { Journeys } from './useJourneys';

const WHY = { stopped: 'Storybook has stopped', slow: 'Storybook isn’t answering', back: '' };

/** Stays until everything is saved. The edits are in this tab, and a reload sends them. */
export const Unsaved = ({ why }: { why: Journeys['unsaved'] }) => (
  <div className="jc-unsaved" role="status">
    {why && <span title="Your changes stay in this tab, and are saved when Storybook runs again."><AlertIcon size={12} /><b>Not saved yet</b><small>{WHY[why]}</small></span>}
    {why === 'back' && <Button kind="line" onClick={() => location.reload()}>Reload to save</Button>}
  </div>
);
