import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { SnackRow } from '../components/SnackRow';
import { TopBar } from '../components/TopBar';
import type { Snack } from '../snacks';
import css from './screens.module.css';

export interface OrdersProps {
  /** Newest first. */
  orders: { snack: Snack; day: string }[];
}

export function Orders({ orders }: OrdersProps) {
  if (!orders.length) {
    return (
      <Screen middle top={<TopBar title="Your orders" />} bottom={<BottomBar><Button>Find a snack</Button></BottomBar>}>
        <Message icon="receipt" title="No orders yet" text="What you order will show up here" />
      </Screen>
    );
  }
  const [last, ...earlier] = orders;
  return (
    <Screen top={<TopBar title="Your orders" />} bottom={<BottomBar><Button>Order again</Button></BottomBar>}>
      <h2 className={css.heading}>Last order</h2>
      <ul><SnackRow snack={last.snack} note={last.day} big /></ul>
      {earlier.length > 0 && (
        <section className={css.section}>
          <h2 className={css.heading}>Earlier</h2>
          <ul className={css.lines}>{earlier.map(({ snack, day }) => <SnackRow key={snack.name + day} snack={snack} note={day} />)}</ul>
        </section>
      )}
    </Screen>
  );
}
