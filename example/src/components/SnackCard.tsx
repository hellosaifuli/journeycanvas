import type { Snack } from '../snacks';
import css from './Snack.module.css';

export interface SnackCardProps {
  snack: Snack;
  /** The gradient behind the photo. */
  tint?: string;
}

/** The whole card is one tap target, named after the snack. */
export function SnackCard({ snack, tint }: SnackCardProps) {
  return (
    <article className={css.card} style={tint ? { ['--tint' as string]: tint } : undefined}>
      <img src={snack.photo} alt="" />
      <h3><button type="button" className={css.open}>{snack.name}</button></h3>
      <p>{snack.tagline}</p>
    </article>
  );
}
