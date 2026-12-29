import { useId, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { Icon } from './Icon';
import css from './Field.module.css';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** What went wrong, in a few words. */
  error?: string;
}

export function Field({ label, error, ...rest }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label className={error ? `${css.box} ${css.wrong}` : css.box}>
        <span className={css.label}>{label}</span>
        <input className={css.input} aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} {...rest} />
      </label>
      {error && <p className={css.error} id={id} role="alert"><Icon name="alert" size={20} />{error}</p>}
    </div>
  );
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: string[];
}

export function SelectField({ label, options, ...rest }: SelectFieldProps) {
  return (
    <label className={css.box}>
      <span className={css.label}>{label}</span>
      <select className={css.input} {...rest}>{options.map((o) => <option key={o}>{o}</option>)}</select>
      <span className={css.chevron}><Icon name="down" /></span>
    </label>
  );
}

export interface ChoiceProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  detail: string;
}

/** One of a few options to pick from. Give the options in a group the same name. */
export function Choice({ label, detail, ...rest }: ChoiceProps) {
  return (
    <label className={`${css.box} ${css.choice}`}>
      <input type="radio" {...rest} />
      <span className={css.label}>{label}</span>
      <b>{detail}</b>
      <span className={css.tick}><Icon name="check" weight={2.5} /></span>
    </label>
  );
}

export function SearchField(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div role="search">
      <label className={css.search}>
        <Icon name="search" />
        <span className="sr-only">Search Jetsnack</span>
        <input type="search" className={css.input} placeholder="Search Jetsnack" {...props} />
      </label>
    </div>
  );
}
