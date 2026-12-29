import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { Skeleton } from '../components/Skeleton';
import css from './screens.module.css';

export interface TrackOrderProps {
  loading?: boolean;
  minutes: number;
  rider: string;
  steps: { name: string; time: string; past: boolean }[];
}

export function TrackOrder({ loading, minutes, rider, steps }: TrackOrderProps) {
  if (loading) {
    return (
      <Screen busy top={<Skeleton height="clamp(260px, 47vh, 420px)" radius={0} />} bottom={<BottomBar><Button>Get help</Button></BottomBar>}>
        <div className={css.away} role="status">
          <h1>Finding your rider</h1>
          <p>This takes a few seconds</p>
        </div>
        <div className={css.steps} style={{ display: 'grid', gap: 14 }}>
          {['82%', '64%', '73%'].map((width) => <Skeleton key={width} width={width} />)}
        </div>
      </Screen>
    );
  }
  return (
    <Screen top={<Map />} bottom={<BottomBar><Button>Call rider</Button></BottomBar>}>
      <div className={css.away}>
        <h1>{minutes} minutes away</h1>
        <p>Rider: {rider}</p>
      </div>
      <ol className={css.steps}>
        {steps.map(({ name, time, past }) => (
          <li key={name} className={past ? css.past : undefined}><span>{name}{past && <span className="sr-only">, done</span>}</span><time>{time}</time></li>
        ))}
      </ol>
    </Screen>
  );
}

function Map() {
  return (
    <svg className={css.map} viewBox="0 0 420 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map with the way from your rider to you">
      <path d="M-200 100H620M-200 240H620M-200 372H620M110 0V420M290 0V420" stroke="#fff" strokeWidth="22" />
      <path d="M62 330V240H290V100H356" stroke="#4b30ed" strokeWidth="9" fill="none" strokeLinejoin="round" />
      <circle cx="62" cy="330" r="15" fill="#4b30ed" />
      <circle cx="356" cy="100" r="19" fill="#fff" stroke="#4b30ed" strokeWidth="9" />
    </svg>
  );
}
