import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { SnackRow } from '../components/SnackRow';
import { DELIVERY_FEE, money, type Snack } from '../snacks';
import css from './screens.module.css';

export interface OrderPlacedProps {
  snack: Snack;
  address: string;
  time: string;
}

export function OrderPlaced({ snack, address, time }: OrderPlacedProps) {
  return (
    <Screen middle bottom={<BottomBar><Button>Track it</Button></BottomBar>}>
      <Message level={1} icon="check" tone="done" title="Order placed" text={`Your ${snack.name.toLowerCase()} arrives at ${time}`} />
      <section className={css.order} aria-label="What you ordered">
        <ul><SnackRow snack={snack} /></ul>
        <dl>
          <div><dt>Going to</dt><dd>{address}</dd></div>
          <div><dt>Paid</dt><dd>{money(snack.price + DELIVERY_FEE)}</dd></div>
        </dl>
      </section>
    </Screen>
  );
}
