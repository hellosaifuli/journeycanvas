import { Icon } from './Icon';
import css from './Screen.module.css';

export interface TopBarProps {
  title: string;
  back?: boolean;
}

export function TopBar({ title, back }: TopBarProps) {
  return (
    <header className={css.top}>
      {back && <button type="button" className={css.back} aria-label="Back"><Icon name="back" /></button>}
      <h1>{title}</h1>
    </header>
  );
}
