import { Icon, type IconName } from './Icon';
import css from './Screen.module.css';

const TABS = [
  { name: 'Home', icon: 'home' },
  { name: 'Search', icon: 'search' },
  { name: 'Cart', icon: 'cart' },
  { name: 'Account', icon: 'account' },
] as const satisfies { name: string; icon: IconName }[];

export interface TabsProps {
  current: (typeof TABS)[number]['name'];
}

export function Tabs({ current }: TabsProps) {
  return (
    <nav className={css.tabs} aria-label="Main">
      <ul>
        {TABS.map(({ name, icon }) => (
          <li key={name}>
            <button type="button" className={css.tab} aria-current={name === current ? 'page' : undefined}>
              <Icon name={icon} />
              <span className={name === current ? undefined : 'sr-only'}>{name}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
