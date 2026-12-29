import type { ButtonHTMLAttributes } from 'react';
import css from './Button.module.css';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** main: the one thing to do next. quiet: text only. small: outlined, for filters and rows. */
  look?: 'main' | 'quiet' | 'small';
}

export function Button({ look = 'main', type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={css[look]} {...rest} />;
}
