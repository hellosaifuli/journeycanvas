/** Small things that the toolbar button needs, kept apart from the page. */
import type { CSSProperties } from 'react';
import { ADDON, PAGE_URL } from '../protocol';

const KEY = `${ADDON}/from`;

/** Notes which story the person came from, so that closing the page takes them back. */
export const rememberStory = (api: any) => {
  const story = api.getUrlState?.();
  try { if (story?.storyId && /^(story|docs)$/.test(story.viewMode)) sessionStorage.setItem(KEY, story.path); } catch { /* private window */ }
};
/** And which journey was open last, so that coming back leads there. */
export const rememberJourney = (slug: string) => { try { sessionStorage.setItem(`${KEY}/journey`, slug); } catch { /* private window */ } };
export const lastJourney = () => { try { return sessionStorage.getItem(`${KEY}/journey`) ?? ''; } catch { return ''; } };
export const lastStory = () => { try { return sessionStorage.getItem(KEY) ?? '/'; } catch { return '/'; } };

/** What is chosen in Storybook's toolbar, such as a theme or a language, as Storybook writes it in its own address: "theme:dark;locale:nl". Empty while nothing is changed. */
export const globalsOf = (api: any): string => api.getQueryParam('globals') ?? '';
/** Storybook leaves these choices out of the address when an addon's page opens, so they go along here. Then a reload keeps them, and so does a link. */
export const along = (api: any, path: string) => { const chosen = globalsOf(api); return chosen ? `${path}&globals=${encodeURIComponent(chosen).replace(/%3A/g, ':').replace(/%3B/g, ';')}` : path; };

/** Opens the journey you had open last, and from inside a journey goes back to the story you came from. */
export const turn = (api: any) => {
  if (String(api.getUrlState().path ?? '').startsWith(PAGE_URL)) return api.navigate(along(api, lastStory()));
  rememberStory(api);
  api.navigate(along(api, PAGE_URL));
};

export const toolStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 7px', border: 0, borderRadius: 4,
  background: 'none', color: 'inherit', font: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
};
