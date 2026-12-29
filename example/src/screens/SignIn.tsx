import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Screen } from '../components/Screen';
import css from './screens.module.css';

export interface SignInProps {
  /** Shown under the password, such as "Wrong password". */
  error?: string;
}

export function SignIn({ error }: SignInProps) {
  return (
    <Screen
      top={<header className={css.welcome}><h1>Jetsnack</h1></header>}
      bottom={<BottomBar><Button>Sign in</Button></BottomBar>}
    >
      <div className={css.form}>
        <Field label="Email" type="email" autoComplete="email" defaultValue="sam@example.com" />
        <Field label="Password" type="password" autoComplete="current-password" defaultValue="snacktime" error={error} />
      </div>
      <div className={css.links}>
        <Button look="quiet">Forgot your password?</Button>
        <Button look="quiet">Create an account</Button>
      </div>
    </Screen>
  );
}
