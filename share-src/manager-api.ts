/** Stands in for 'storybook/manager-api': the parts of it that the addon's page uses. */
import { useSyncExternalStore } from 'react';
import type { Stories } from 'addon/journey';
import { PAGE_URL } from 'addon/protocol';

const font = 'Parkinsans, "Avenir Next", system-ui, sans-serif';
const theme = {
  base: 'light', appBg: '#eef6f2', appContentBg: '#ffffff', barBg: '#ffffff', textColor: '#0d3b33', textMutedColor: '#4a6a63', appBorderColor: '#dbe8e3', fontBase: font, fontCode: 'ui-monospace, Menlo, Consolas, monospace',
};
let home = PAGE_URL, state = { path: home, theme, internal_index: { entries: {} as Record<string, unknown> } };
const watching = new Set<() => void>();
const change = (part: Partial<typeof state>) => { state = { ...state, ...part }; watching.forEach((f) => f()); };

/** The account page leads to /s/<id>#versions, for the panel with the older versions. That isn't a place in the journey. */
export const toVersions = location.hash === '#versions';
/** What is after the # says which screen plays, so that Back in the browser and a reload work. */
const follow = () => { let rest = ''; try { rest = decodeURI(location.hash.slice(1)); } catch { /* not ours */ } change({ path: home + rest }); };
export function start(slug: string, stories: Stories) {
  home = PAGE_URL + slug;
  change({ internal_index: { entries: Object.fromEntries(Object.values(stories).map((s) => [s.id, { ...s, type: 'story' }])) } });
  if (toVersions) history.replaceState(null, '', location.pathname);
  follow();
  addEventListener('popstate', follow);
}

const api = {
  navigate(path: string, { replace = false } = {}) {
    if (!path.startsWith(home) || path === state.path) return;
    const rest = path.slice(home.length);
    history[replace ? 'replaceState' : 'pushState'](null, '', location.pathname + (rest && `#${rest}`));
    change({ path });
  },
  selectStory() {},
  /** The screens were copied with the theme they had. */
  getQueryParam: (_key: string) => undefined,
  getUrlState: () => ({ path: state.path }),
};
export const useStorybookApi = () => api;
export const useStorybookState = () => useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => state);

/** There is no dev server to talk to. */
const channel = { on() {}, off() {}, emit() {} };
export const addons = { getChannel: () => channel, add() {}, register() {} };
export const types = {};
