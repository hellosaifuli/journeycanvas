import preview from '#storybook/preview';
import { DONUT } from '../snacks';
import { Snack } from './Snack';

const meta = preview.meta({
  title: 'Screens/Snack',
  component: Snack,
  args: {
    snack: DONUT,
    details: 'A soft ring donut with a thick chocolate glaze and rainbow sprinkles. Fried this morning.',
    ingredients: 'Wheat flour, sugar, cocoa, milk, egg, butter. May contain nuts.',
  },
});

export const Default = meta.story();
