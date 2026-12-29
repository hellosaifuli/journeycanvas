import preview from '#storybook/preview';
import { DONUT } from '../snacks';
import { Cart } from './Cart';

const meta = preview.meta({
  title: 'Screens/Cart',
  component: Cart,
  args: { lines: [{ snack: DONUT, count: 1 }] },
});

export const Default = meta.story();

export const Empty = meta.story({ args: { lines: [] } });
