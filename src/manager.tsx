/** Runs in Storybook's own window. Adds the Journeys page and two ways to reach it. */
import { createElement, useEffect } from 'react';
import { ShareAltIcon } from '@storybook/icons';
import { addons, types, useStorybookApi } from 'storybook/manager-api';
import { Route } from 'storybook/internal/router';
import { ADDON, PAGE_URL } from './protocol';
import { Page } from './page/Page';
import { lastJourney, lastStory, rememberStory, toolStyle } from './page/entry';

/** Opens the journey you had open last, and from inside a journey goes back to the story you came from. */
const turn = (api: any) => {
  if (String(api.getUrlState().path ?? '').startsWith(PAGE_URL)) return api.navigate(lastStory());
  rememberStory(api);
  api.navigate(`${PAGE_URL}${lastJourney()}`);
};

/** The keys work as soon as the page opens, without a click on it first. */
function Journeys() {
  useEffect(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('.jc')?.focus({ preventScroll: true }); }, []);
  return <Page />;
}

function Tool() {
  const api = useStorybookApi();
  return (
    <button type="button" style={toolStyle} title="Open your journeys (J)" onClick={() => turn(api)}>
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
  void api.setAddonShortcut(ADDON, { label: 'Journeys', defaultShortcut: ['J'], actionName: 'open', showInMenu: true, action: () => turn(api) });
});
