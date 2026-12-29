import preview from '#storybook/preview';
import { Search } from './Search';

const meta = preview.meta({
  title: 'Screens/Search',
  component: Search,
});

export const Default = meta.story();

export const NoResults = meta.story({
  name: 'No results',
  args: { nothingFor: 'waffels', suggestion: 'waffles' },
});
