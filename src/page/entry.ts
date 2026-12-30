/** Small things that the toolbar button needs, kept apart from the page. */
import type { CSSProperties } from 'react';
import { ADDON } from '../protocol';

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

export const toolStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 7px', border: 0, borderRadius: 4,
  background: 'none', color: 'inherit', font: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
};
