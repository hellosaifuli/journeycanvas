/** Stands in for 'storybook/manager-api': the parts of it that the addon's page uses, and nothing else. */
import { useSyncExternalStore } from 'react';

type Listener = (payload?: any) => void;

/** What Storybook 11 gives in its light theme. */
const theme = {
  base: 'light', appBg: '#F6F9FC', appContentBg: '#FFFFFF', barBg: '#FFFFFF', textColor: '#2E3338', textMutedColor: '#5C6570', appBorderColor: 'hsl(212 50% 30% / 0.15)',
  fontBase: '"Nunito Sans", -apple-system, ".SFNSText-Regular", "San Francisco", BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif',
  fontCode: 'ui-monospace, Menlo, Monaco, "Roboto Mono", "Oxygen Mono", "Ubuntu Monospace", "Source Code Pro", "Droid Sans Mono", "Courier New", monospace',
};
export interface Entry { type: 'story'; id: string; title: string; name: string; importPath: string; tags?: string[] }
let state = { path: '/', theme, internal_index: { entries: {} as Record<string, Entry> } };
const watching = new Set<() => void>();
export const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
export const read = () => state;
export const change = (part: Partial<typeof state>) => { state = { ...state, ...part }; watching.forEach((f) => f()); };

export const api = {
  /** Storybook opens the first story for an address without one. */
  navigate: (path: string, _options?: unknown) => change({ path: path === '/' ? `/story/${Object.keys(state.internal_index.entries)[0]}` : path }),
  selectStory: (id: string) => change({ path: `/story/${id}` }),
  /** The demo has no toolbar to choose a theme in. */
  getQueryParam: (_key: string) => undefined,
  getUrlState: () => { const [, viewMode, storyId] = state.path.split('/'); return { path: state.path, viewMode, storyId }; },
};
export const useStorybookApi = () => api;
export const useStorybookState = () => useSyncExternalStore(watch, read);

/** In Storybook this channel runs to the dev server and to every other open window. Here it only runs to server.ts. */
function makeChannel() {
  const all = new Map<string, Set<Listener>>();
  return {
    on(event: string, f: Listener) { all.set(event, (all.get(event) ?? new Set()).add(f)); },
    off(event: string, f: Listener) { all.get(event)?.delete(f); },
    emit(event: string, payload?: any) { const sent = payload && JSON.parse(JSON.stringify(payload)); setTimeout(() => all.get(event)?.forEach((f) => f(sent))); },
  };
}
const channel = makeChannel();
export const addons = { getChannel: () => channel, add() {}, register() {} };
export const types = {};
