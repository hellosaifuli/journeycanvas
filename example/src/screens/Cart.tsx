import { useState } from 'react';
import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { SnackRow } from '../components/SnackRow';
import { Stepper } from '../components/Stepper';
import { TopBar } from '../components/TopBar';
import { Totals } from '../components/Totals';
import { CUPCAKE, PRETZELS, type Snack } from '../snacks';
import css from './screens.module.css';

export interface CartLine {
  snack: Snack;
  count: number;
}

export interface CartProps {
  lines: CartLine[];
}

export function Cart({ lines: start }: CartProps) {
  const [lines, setLines] = useState(start);
  const setCount = (name: string, count: number) =>
    setLines(lines.map((l) => (l.snack.name === name ? { ...l, count } : l)).filter((l) => l.count > 0));

  if (!lines.length) {
    return (
      <Screen middle top={<TopBar title="Your cart" />} bottom={<BottomBar><Button>Find a snack</Button></BottomBar>}>
        <Message icon="cart" title="Your cart is empty" text="Snacks you add will show up here" />
      </Screen>
    );
  }
  return (
    <Screen top={<TopBar title="Your cart" />} bottom={<BottomBar><Button>Checkout</Button></BottomBar>}>
      <ul className={css.lines}>
        {lines.map(({ snack, count }) => (
          <SnackRow key={snack.name} snack={snack} big action={<Stepper value={count} of={snack.name} min={0} onChange={(n) => setCount(snack.name, n)} />} />
        ))}
      </ul>
      <section className={css.section} style={{ marginTop: 4 }}>
        <h2 className={css.heading}>Summary</h2>
        <Totals subtotal={lines.reduce((sum, l) => sum + l.snack.price * l.count, 0)} />
      </section>
      <section className={css.section}>
        <h2 className={css.heading}>Add something else?</h2>
        <ul>
          {[CUPCAKE, PRETZELS].map((snack) => (
            <SnackRow key={snack.name} snack={snack} action={<Button look="small">Add<span className="sr-only"> {snack.name}</span></Button>} />
          ))}
        </ul>
      </section>
    </Screen>
  );
}
