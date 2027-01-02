import { expect, test } from 'vitest';
import { follows } from '../src/page/press';

/** Presses something with these names, where the arrows are written as "Screen" or "Screen: its text". Says which screens it can lead to. */
const press = (names: string | string[], ...arrows: string[]) => {
  const links = arrows.map((a) => { const [to, label] = a.split(': '); return { to, label }; });
  return follows([names].flat(), links, (l) => l.to).map((l) => l.to);
};

test('the exact text wins, whatever else comes close', () => {
  expect(press('Add to cart', 'Wishlist: Add', 'Cart: Add to cart')).toEqual(['Cart']);
  expect(press('add  to Cart', 'Cart: Add to cart')).toEqual(['Cart']);
  expect(press('Search', 'Search', 'Results: Search')).toEqual(['Results']);
  expect(press('Sign in', 'Home: Sign in', 'Verify: Sign in')).toEqual(['Home', 'Verify']);
});

test('an arrow without a text is followed by the name of its screen', () => {
  expect(press('search', 'Search')).toEqual(['Search']);
  expect(press(['Your basket', 'Cart!'], 'Cart, empty', 'Home')).toEqual(['Cart, empty']);
  expect(press('Sign-in', 'Sign in')).toEqual(['Sign in']);
  expect(press('Cart', 'Cart', 'Cart, empty')).toEqual(['Cart', 'Cart, empty']);
  expect(press('Cart', 'Your cart')).toEqual([]);
  expect(press('→', 'Home', '…')).toEqual([]);
});

test('a text that is nearly the name counts when it can only be one arrow', () => {
  expect(press('Jazz Night', 'Event: Harbour Jazz Night')).toEqual(['Event']);
  expect(press('Purchase a ticket, from AUD 49', 'Tickets: Purchase ticket')).toEqual(['Tickets']);
  expect(press('Night', 'Jazz: Jazz Night', 'Blues: Blues Night')).toEqual([]);
  expect(press('Night Jazz', 'Event: Jazz Night')).toEqual([]);
  expect(press('Jazz Nights', 'Event: Jazz Night')).toEqual([]);
  expect(press('Go', 'Home: Go home')).toEqual([]);
  expect(press('Blossom Festival', 'Event: Harbour Jazz Night')).toEqual([]);
});
