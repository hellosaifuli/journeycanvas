/** Puts Storybook with the addon's page in it on the website, and gives the website's own script a way to follow and change the journey. */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Storybook } from './Storybook';
import { api, change, read, watch } from './manager-api';
import type { Entry } from './manager-api';
import { agents, journey, load, onChange, patch, pointer, sendPrints } from './server';

type Journeys = Parameters<typeof load>[0];
interface Start { journeys: Journeys; stories: [title: string, names: string[]][]; path: string }

const idOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const entriesOf = (list: Start['stories']): Record<string, Entry> => Object.fromEntries(list.flatMap(([title, names]) => names.map((name) => {
  const id = `${idOf(title)}--${idOf(name)}`;
  return [id, { type: 'story' as const, id, title, name, importPath: `./src/${title.split('/').pop()!.replace(/ (\w)/g, (_, c) => c.toUpperCase())}.stories.tsx` }];
})));

function mount(host: HTMLElement, start: () => Start) {
  const root = createRoot(host);
  let round = 0;
  const draw = () => flushSync(() => root.render(<Storybook round={round} />));
  const begin = () => { const s = start(); change({ path: s.path, internal_index: { entries: entriesOf(s.stories) } }); load(s.journeys); };
  begin();
  draw();
  return {
    journey, patch, pointer, agents,
    path: () => read().path,
    navigate: api.navigate,
    stories: () => Object.keys(read().internal_index.entries),
    /** The list of stories, as it is after somebody wrote or removed one. */
    setStories(list: Start['stories']) { change({ internal_index: { entries: entriesOf(list) } }); sendPrints(); },
    /** Calls back after any change to the journey or to where the person is. */
    follow(f: () => void) { onChange(f); watch(f); },
    /** Everything as it was at the start, with an empty undo list. */
    reset() { round++; begin(); draw(); },
  };
}
export type Demo = ReturnType<typeof mount>;
(window as any).JCAddon = { mount };
