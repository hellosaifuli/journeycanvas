/** Puts Storybook with the addon's page in it on the website, and gives the website's own script a way to follow and change the journey. */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Storybook } from './Storybook';
import { addons, api, change, read, watch } from './manager-api';
import type { Entry } from './manager-api';
import { agents, changeCode, everything, freePlace, journey, load, onChange, patch, pointer, sendPrints } from './server';
import { reset as resetLinks } from './client';
import type { Shared } from './client';
import { forgetSteps } from 'addon/page/useJourneys';
import { ADDON, EVENT, PAGE_URL } from 'addon/protocol';

type Journeys = Parameters<typeof load>[0];
interface Start { journeys: Journeys; stories: [title: string, names: string[], tags?: string[]][]; path: string; /** The links that are there, and whether the team paid. */ shared?: Shared }

const idOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const entriesOf = (list: Start['stories']): Record<string, Entry> => Object.fromEntries(list.flatMap(([title, names, tags]) => names.map((name) => {
  const id = `${idOf(title)}--${idOf(name)}`;
  return [id, { type: 'story' as const, id, title, name, tags, importPath: `./src/${title.split('/').pop()!.replace(/ (\w)/g, (_, c) => c.toUpperCase())}.stories.tsx` }];
})));

/**
 * The addon listens on the whole window for a few single keys, because in Storybook it is the whole window. This page goes on around it, so a
 * key only gets there when it was pressed with the keyboard or the mouse in the demo. Where it was pressed also decides where it's let go.
 */
function keepKeys(host: HTMLElement) {
  const inside = new Set<string>();
  const pass = (e: KeyboardEvent) => {
    if (!/^[ 0-9+=-]$/.test(e.key)) return;
    if (e.type === 'keydown' && !e.repeat) inside[(e.target instanceof Node && host.contains(e.target)) || host.matches(':hover') ? 'add' : 'delete'](e.key);
    if (!inside.has(e.key)) e.stopImmediatePropagation(); else if (e.type === 'keyup') inside.delete(e.key);
  };
  addEventListener('keydown', pass, true);
  addEventListener('keyup', pass, true);
}

/** `sidebar: false` hides Storybook's sidebar, as S does in Storybook. */
function mount(host: HTMLElement, start: () => Start, { sidebar = true } = {}) {
  keepKeys(host);
  const root = createRoot(host);
  let round = 0;
  const draw = () => flushSync(() => root.render(<Storybook round={round} sidebar={sidebar} />));
  const begin = () => {
    // Close leads to the story somebody came from, and that one may not be there at the start.
    try { sessionStorage.removeItem(`${ADDON}/from`); } catch { /* private window */ }
    const s = start(); change({ path: s.path, internal_index: { entries: entriesOf(s.stories) } });
    resetLinks(s.shared);
    load(s.journeys);
  };
  // The one part of the dev server that only links with a password need. The page never has to ask for it.
  addons.getChannel().on(EVENT.STATE, () => addons.getChannel().emit(EVENT.PROJECT, { project: 'sample-project-id' }));
  begin();
  draw();
  return {
    journey, patch, pointer, agents,
    path: () => read().path,
    /** The journey that shows. As in Page.tsx: the one in the address, or the first by name when it has none. */
    open: () => {
      const { path } = read(), all = everything(), asked = path.split('/')[2];
      if (path.startsWith(PAGE_URL)) return asked ? (all[asked] ? asked : undefined) : Object.keys(all).sort((a, b) => all[a].name.localeCompare(all[b].name))[0];
    },
    freePlace,
    navigate: api.navigate,
    stories: () => Object.keys(read().internal_index.entries),
    /** The list of stories, as it is after somebody wrote or removed one. */
    setStories(list: Start['stories']) { change({ internal_index: { entries: entriesOf(list) } }); sendPrints(); },
    /** What the page hears when somebody saves the code of a story. */
    changeCode,
    /** Calls back after any change to the journey or to where the person is. */
    follow(f: () => void) { onChange(f); watch(f); },
    /** Everything as it was at the start, with an empty undo list. */
    reset() { round++; forgetSteps(); begin(); draw(); },
  };
}
export type Demo = ReturnType<typeof mount>;
(window as any).JCAddon = { mount };
