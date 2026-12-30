/** Runs in Storybook's own window. Adds the Journeys page and two ways to reach it. */
import { createElement, useEffect } from 'react';
import { ShareAltIcon } from '@storybook/icons';
import { addons, types, useStorybookApi } from 'storybook/manager-api';
import { Route } from 'storybook/internal/router';
import { ADDON, PAGE_URL } from './protocol';
import { Page } from './page/Page';
import { along, rememberStory, toolStyle } from './page/entry';

// From inside a journey the key does nothing, instead of leading to the first one.
const open = (api: any) => { if (String(api.getUrlState().path ?? '').startsWith(PAGE_URL)) return; rememberStory(api); api.navigate(along(api, PAGE_URL)); };

/** The keys work as soon as the page opens, without a click on it first. */
function Journeys() {
  useEffect(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('.jc')?.focus({ preventScroll: true }); }, []);
  return <Page />;
}

function Tool() {
  const api = useStorybookApi();
  return (
    <button type="button" style={toolStyle} title="Open your journeys (J)" onClick={() => open(api)}>
      <ShareAltIcon /> Journeys
    </button>
  );
}

addons.register(ADDON, (api) => {
  addons.add(`${ADDON}/page`, {
    type: types.experimental_PAGE,
    title: 'Journeys',
    url: PAGE_URL,
    render: () => createElement(Route as any, { path: PAGE_URL, startsWith: true }, <Journeys />),
  } as any);

  addons.add(`${ADDON}/tool`, {
    type: types.TOOL,
    title: 'Journeys',
    match: ({ viewMode }) => viewMode === 'story' || viewMode === 'docs',
    render: () => <Tool />,
  });

  // Also puts "Journeys" in Storybook's main menu, where people can change the key.
  void api.setAddonShortcut(ADDON, { label: 'Journeys', defaultShortcut: ['J'], actionName: 'open', showInMenu: true, action: () => open(api) });
});
