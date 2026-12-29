import preview from '#storybook/preview';
import { CUPCAKE, DONUT, FRUIT, MACARONS, PRETZELS } from '../snacks';
import { Orders } from './Orders';

const meta = preview.meta({
  title: 'Screens/Orders',
  component: Orders,
  args: {
    orders: [
      { snack: DONUT, day: 'Today' },
      { snack: CUPCAKE, day: 'Monday' },
      { snack: PRETZELS, day: 'Friday' },
      { snack: MACARONS, day: '12 June' },
      { snack: FRUIT, day: '3 June' },
    ],
  },
});

export const Default = meta.story();

export const Empty = meta.story({ args: { orders: [] } });
