import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { TopBar } from '../components/TopBar';
import { Totals } from '../components/Totals';
import css from './screens.module.css';

export interface PaymentProps {
  /** The last four digits of the card. */
  card: string;
  /** In cents, without delivery. */
  subtotal: number;
  /** The bank said no. */
  declined?: boolean;
}

export function Payment({ card, subtotal, declined }: PaymentProps) {
  if (declined) {
    return (
      <Screen middle top={<TopBar title="Payment" back />} bottom={<BottomBar><Button>Use another card</Button></BottomBar>}>
        <Message icon="cross" tone="bad" title="Card declined" text="You haven’t been charged" />
      </Screen>
    );
  }
  return (
    <Screen top={<TopBar title="Payment" back />} bottom={<BottomBar><Button>Pay now</Button></BottomBar>}>
      <div className={css.card} role="img" aria-label={`Card ending in ${card}`}>
        <span>Card</span>
        <span>•••• {card}</span>
      </div>
      <div className={`${css.group} ${css.pair}`}>
        <Field label="Expires" inputMode="numeric" autoComplete="cc-exp" defaultValue="08 / 29" />
        <Field label="Security code" type="password" inputMode="numeric" autoComplete="cc-csc" defaultValue="123" />
      </div>
      <div className={css.links}><Button look="quiet">Pay another way</Button></div>
      <section className={css.section}>
        <h2 className={css.heading}>Summary</h2>
        <Totals subtotal={subtotal} />
      </section>
    </Screen>
  );
}
