import { DELIVERY_FEE, money } from '../snacks';
import css from './Totals.module.css';

export interface TotalsProps {
  /** In cents, without delivery. */
  subtotal: number;
}

export function Totals({ subtotal }: TotalsProps) {
  return (
    <dl className={css.totals}>
      <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
      <div><dt>Delivery</dt><dd>{money(DELIVERY_FEE)}</dd></div>
      <div className={css.total}><dt>Total</dt><dd>{money(subtotal + DELIVERY_FEE)}</dd></div>
    </dl>
  );
}
