import type { ReactNode } from 'react';
import css from './Screen.module.css';

export interface BottomBarProps {
  children: ReactNode;
}

/** Holds the main button of a screen. */
export function BottomBar({ children }: BottomBarProps) {
  return <footer className={css.bottom}>{children}</footer>;
}
