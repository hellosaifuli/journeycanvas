import { useState } from 'react';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { Skeleton } from '../components/Skeleton';
import { SnackCard } from '../components/SnackCard';
import { SnackRow } from '../components/SnackRow';
import { Tabs } from '../components/Tabs';
import { CUPCAKE, DONUT, FRUIT, MACARONS, PRETZELS } from '../snacks';
import css from './screens.module.css';

const FILTERS = ['Organic', 'Gluten-free', 'Dairy-free', 'Sweet', 'Salty'];
const PICKS = [
  { snack: CUPCAKE, tint: 'linear-gradient(90deg, #7059f5, #7fb5f8)' },
  { snack: DONUT, tint: 'linear-gradient(90deg, #7fc4f9, #86f7fa 55%, #7fc4f9)' },
  { snack: PRETZELS, tint: 'linear-gradient(90deg, #7fb5f8, #7059f5)' },
];
const POPULAR = [MACARONS, FRUIT, PRETZELS];

export interface HomeProps {
  loading?: boolean;
}

export function Home({ loading }: HomeProps) {
  return (
    <Screen
      busy={loading}
      top={
        <header className={css.address}>
          <h1>Delivery to 12 Lake Road</h1>
          <button type="button" aria-label="Change address"><Icon name="down" /></button>
        </header>
      }
      bottom={<Tabs current="Home" />}
    >
      {loading ? <HomeBones /> : <HomeSnacks />}
    </Screen>
  );
}

function HomeSnacks() {
  const [on, setOn] = useState<string[]>([]);
  const toggle = (name: string) => setOn(on.includes(name) ? on.filter((n) => n !== name) : [...on, name]);
  return (
    <>
      <div className={`${css.strip} ${css.filters}`} role="group" aria-label="Filters">
        <button type="button" className={css.round} aria-label="All filters"><Icon name="filter" size={20} /></button>
        {FILTERS.map((name) => <Button key={name} look="small" aria-pressed={on.includes(name)} onClick={() => toggle(name)}>{name}</Button>)}
      </div>
      <section aria-labelledby="picks">
        <div className={css.titled}>
          <h2 id="picks" className={css.heading}>Today’s picks</h2>
          <button type="button" aria-label="See all of today’s picks"><Icon name="forward" /></button>
        </div>
        <ul className={`${css.strip} ${css.picks}`}>
          {PICKS.map((pick) => <li key={pick.snack.name}><SnackCard {...pick} /></li>)}
        </ul>
      </section>
      <section aria-labelledby="popular" className={css.section} style={{ marginTop: 0 }}>
        <div className={css.titled}>
          <h2 id="popular" className={css.heading}>Popular on Jetsnack</h2>
          <button type="button" aria-label="See everything popular"><Icon name="forward" /></button>
        </div>
        <ul>{POPULAR.map((snack) => <SnackRow key={snack.name} snack={snack} />)}</ul>
      </section>
    </>
  );
}

function HomeBones() {
  return (
    <>
      <p className="sr-only" role="status">Loading snacks</p>
      <div className={`${css.strip} ${css.filters}`}>
        {[36, 92, 112, 104, 80].map((width) => <Skeleton key={width} width={width} height={36} radius={18} />)}
      </div>
      <div className={css.heading}><Skeleton width={140} height={24} /></div>
      <div className={`${css.strip} ${css.picks}`}>
        {[1, 2, 3].map((n) => (
          <div key={n} className={css.boneCard} style={{ flex: 'none' }}>
            <Skeleton width={116} height={116} radius="50%" />
            <Skeleton width={96} height={18} />
            <Skeleton width={120} height={14} />
          </div>
        ))}
      </div>
      <div className={css.section} style={{ marginTop: 0 }}>
        <div className={css.heading}><Skeleton width={190} height={24} /></div>
        {[1, 2, 3].map((n) => (
          <div key={n} className={css.boneRow}>
            <Skeleton width={72} height={72} radius="50%" />
            <div><Skeleton width="55%" height={18} /><Skeleton width="75%" height={14} /></div>
          </div>
        ))}
      </div>
    </>
  );
}
