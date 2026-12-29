import css from './Stepper.module.css';

export interface StepperProps {
  value: number;
  /** What is being counted, for people who can't see the row it sits in. */
  of: string;
  /** 0 lets the last one be taken away. */
  min?: 0 | 1;
  onChange: (value: number) => void;
}

export function Stepper({ value, of, min = 1, onChange }: StepperProps) {
  return (
    <div className={css.stepper} role="group" aria-label={`How many: ${of}`}>
      <button type="button" aria-label={value === 1 && min === 0 ? `Remove ${of}` : 'One less'} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <i><svg viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M1 6h10" /></svg></i>
      </button>
      <output>{value}</output>
      <button type="button" aria-label="One more" onClick={() => onChange(value + 1)}>
        <i><svg viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M1 6h10M6 1v10" /></svg></i>
      </button>
    </div>
  );
}
