import preview from '#storybook/preview';
import { TrackOrder } from './TrackOrder';

const meta = preview.meta({
  title: 'Screens/Track order',
  component: TrackOrder,
  args: {
    minutes: 9,
    rider: 'Mira',
    steps: [
      { name: 'Order placed', time: '15:02', past: true },
      { name: 'Picked up', time: '15:18', past: true },
      { name: 'At your door', time: '15:30', past: false },
    ],
  },
});

export const Default = meta.story();

export const Loading = meta.story({ args: { loading: true } });
