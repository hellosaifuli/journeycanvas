import preview from '#storybook/preview';
import { DONUT } from '../snacks';
import { OrderPlaced } from './OrderPlaced';

const meta = preview.meta({
  title: 'Screens/Order placed',
  component: OrderPlaced,
  args: { snack: DONUT, address: '12 Lake Road', time: '15:30' },
});

export const Default = meta.story();
