import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { SearchField } from '../components/Field';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { SnackRow } from '../components/SnackRow';
import { Tabs } from '../components/Tabs';
import { CUPCAKE, DONUT, FRUIT, MACARONS, PRETZELS } from '../snacks';
import css from './screens.module.css';

const CATEGORIES = [
  { name: 'Donuts', photo: DONUT.photo },
  { name: 'Fruit snacks', photo: FRUIT.photo },
  { name: 'Desserts', photo: MACARONS.photo },
  { name: 'Pretzels', photo: PRETZELS.photo },
];

export interface SearchProps {
  /** A search that found nothing. */
  nothingFor?: string;
  /** What the person may have meant. */
  suggestion?: string;
}

export function Search({ nothingFor, suggestion }: SearchProps) {
  const field = <header className={css.searchBar}><h1 className="sr-only">Search</h1><SearchField key={nothingFor} defaultValue={nothingFor} /></header>;

  if (nothingFor) {
    return (
      <Screen middle top={field} bottom={suggestion ? <BottomBar><Button>Search {suggestion}</Button></BottomBar> : <Tabs current="Search" />}>
        <Message icon="search" title="No snacks found" text={suggestion ? `Did you mean ${suggestion}?` : 'Try another word'} />
      </Screen>
    );
  }
  return (
    <Screen top={field} bottom={<Tabs current="Search" />}>
      <h2 className={css.heading}>Categories</h2>
      <ul className={css.tiles}>
        {CATEGORIES.map(({ name, photo }) => (
          <li key={name}><button type="button" className={css.tile}>{name}<img src={photo} alt="" /></button></li>
        ))}
      </ul>
      <h2 className={css.heading}>Popular searches</h2>
      <ul>{[DONUT, CUPCAKE, PRETZELS].map((snack) => <SnackRow key={snack.name} snack={snack} opens />)}</ul>
    </Screen>
  );
}
