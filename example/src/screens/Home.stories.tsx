import preview from '#storybook/preview';
import { Home } from './Home';

const meta = preview.meta({
  title: 'Screens/Home',
  component: Home,
});

export const Default = meta.story();

export const Loading = meta.story({ args: { loading: true } });
