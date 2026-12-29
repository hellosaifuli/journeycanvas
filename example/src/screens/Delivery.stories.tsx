import preview from '#storybook/preview';
import { Delivery } from './Delivery';

const meta = preview.meta({
  title: 'Screens/Delivery',
  component: Delivery,
  args: {
    addresses: [
      { label: 'Home', street: '12 Lake Road' },
      { label: 'Work', street: '4 Mill Street' },
    ],
    times: ['Today, 15:30', 'Today, 16:00', 'Today, 16:30', 'Tomorrow, 10:00'],
  },
});

export const Default = meta.story();
