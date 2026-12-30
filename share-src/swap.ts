/**
 * Added to every file by build.mjs, so that the addon's page runs here unchanged.
 * It takes the place of two things that the page uses: how elements are made, and fetch.
 */
import { createElement as make } from 'react';
import { STATIC_FILE } from 'addon/protocol';
import { restore } from 'addon/share/clean';
import { sandboxed, snapshot, urlOfScreen } from './bundle';

export { Fragment } from 'react';

export function createElement(type: any, props: any, ...kids: any[]) {
  // The frames that the page points at Storybook show the frozen copies instead. The sandbox has to be set before the address.
  if (type === 'iframe') {
    const onLoad = (e: any) => { try { restore(e.currentTarget.contentDocument); } catch { /* it only scrolls */ } props.onLoad?.(e); };
    return make(type, { ...(sandboxed() && { sandbox: 'allow-same-origin' }), ...props, src: urlOfScreen(props.src), onLoad });
  }
  const name = props?.className;
  // There are no stories to go back to, nothing to share and only one journey to choose from.
  if (props?.['aria-label'] === 'Back to your stories' || name === 'jc-share-open') return null;
  if (name === 'jc-switch') return make('h1', { className: 'jc-title' }, kids[0]?.props.children);
  if (name === 'jc-tag' && kids[0] === 'View only') return make(type, { className: name }, ...kids);
  // Approving happens in the team's own Storybook.
  if (kids[0] === 'Review and approve') return make(type, props, 'Review');
  return make(type, props, ...kids);
}

export const fetch: typeof window.fetch = (from, how) => (String(from).endsWith(STATIC_FILE) ? Promise.resolve(Response.json(snapshot())) : window.fetch(from, how));
