import { Icon, type IconName } from './Icon';
import css from './Message.module.css';

export interface MessageProps {
  icon: IconName;
  tone?: 'done' | 'quiet' | 'bad';
  title: string;
  text: string;
  /** 1 when the screen has no other title. */
  level?: 1 | 2;
}

/** One big message in the middle of a screen. */
export function Message({ icon, tone = 'quiet', title, text, level = 2 }: MessageProps) {
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <div className={css.message}>
      <div className={`${css.icon} ${css[tone]}`}><Icon name={icon} size={76} weight={2.3} /></div>
      <Title>{title}</Title>
      <p>{text}</p>
    </div>
  );
}
