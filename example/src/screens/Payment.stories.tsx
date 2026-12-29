import preview from '#storybook/preview';
import { DONUT } from '../snacks';
import { Payment } from './Payment';

const meta = preview.meta({
  title: 'Screens/Payment',
  component: Payment,
  args: { card: '4242', subtotal: DONUT.price },
});

export const Default = meta.story();

export const Declined = meta.story({ args: { declined: true } });
