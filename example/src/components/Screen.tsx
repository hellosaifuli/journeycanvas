import type { ReactNode } from 'react';
import css from './Screen.module.css';

export interface ScreenProps {
  /** Sits above the content, such as a TopBar. */
  top?: ReactNode;
  /** Stays in reach at the bottom, such as a BottomBar or Tabs. */
  bottom?: ReactNode;
  /** Centres the content, for screens that hold one message. */
  middle?: boolean;
  /** True while the content is still on its way. */
  busy?: boolean;
  children: ReactNode;
}

export function Screen({ top, bottom, middle, busy, children }: ScreenProps) {
  return (
    <div className={css.screen}>
      {top}
      <main className={middle ? `${css.body} ${css.middle}` : css.body} aria-busy={busy || undefined}>{children}</main>
      {bottom}
    </div>
  );
}
