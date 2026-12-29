import cupcake from './photos/cupcake.webp';
import donut from './photos/donut.webp';
import fruit from './photos/fruit.webp';
import macarons from './photos/macarons.webp';
import pretzel from './photos/pretzel.webp';

export interface Snack {
  name: string;
  tagline: string;
  /** In cents. */
  price: number;
  photo: string;
}

export const DONUT: Snack = { name: 'Glazed donut', tagline: 'With sprinkles', price: 299, photo: donut };
export const CUPCAKE: Snack = { name: 'Cupcake', tagline: 'Vanilla and mint', price: 350, photo: cupcake };
export const PRETZELS: Snack = { name: 'Pretzels', tagline: 'Dipped in yogurt', price: 199, photo: pretzel };
export const MACARONS: Snack = { name: 'Macarons', tagline: 'Box of six', price: 420, photo: macarons };
export const FRUIT: Snack = { name: 'Fruit pot', tagline: 'Berries and kiwi', price: 380, photo: fruit };

export const DELIVERY_FEE = 369;

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
