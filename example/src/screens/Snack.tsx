import { useState } from 'react';
import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { Stepper } from '../components/Stepper';
import { money, type Snack as SnackType } from '../snacks';
import css from './screens.module.css';

export interface SnackProps {
  snack: SnackType;
  details: string;
  ingredients: string;
}

export function Snack({ snack, details, ingredients }: SnackProps) {
  const [count, setCount] = useState(1);
  return (
    <Screen
      bottom={
        <BottomBar>
          <div className={css.count}><span>Qty</span><Stepper value={count} of={snack.name} onChange={setCount} /></div>
          <Button>Add to cart</Button>
        </BottomBar>
      }
    >
      <div className={css.hero}>
        <button type="button" aria-label="Back"><Icon name="back" /></button>
        <img src={snack.photo} alt="" />
      </div>
      <div className={css.about}>
        <h1>{snack.name}</h1>
        <p className={css.tagline}>{snack.tagline}</p>
        <p className={css.price}>{money(snack.price)}</p>
        <h2>Details</h2>
        <p>{details}</p>
        <h2>Ingredients</h2>
        <p>{ingredients}</p>
      </div>
    </Screen>
  );
}
