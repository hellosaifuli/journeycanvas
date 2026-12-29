import type { ReactNode } from 'react';
import { money, type Snack } from '../snacks';
import css from './Snack.module.css';

export interface SnackRowProps {
  snack: Snack;
  /** Replaces the tagline, such as the day it was ordered. */
  note?: string;
  /** Makes the whole row one tap target, named after the snack. */
  opens?: boolean;
  /** Shows a larger photo. */
  big?: boolean;
  /** Sits on the right in place of the price, which then moves under the name. */
  action?: ReactNode;
}

export function SnackRow({ snack, note, opens, big, action }: SnackRowProps) {
  const price = <p className={css.price}>{money(snack.price)}</p>;
  return (
    <li className={big ? `${css.row} ${css.big}` : css.row}>
      <img src={snack.photo} alt="" />
      <div className={css.text}>
        <h3>{opens ? <button type="button" className={css.open}>{snack.name}</button> : snack.name}</h3>
        <p>{note ?? snack.tagline}</p>
        {action && price}
      </div>
      {action ?? price}
    </li>
  );
}
