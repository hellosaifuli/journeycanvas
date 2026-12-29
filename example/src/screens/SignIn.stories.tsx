import preview from '#storybook/preview';
import { SignIn } from './SignIn';

const meta = preview.meta({
  title: 'Screens/Sign in',
  component: SignIn,
});

export const Default = meta.story();

export const Error = meta.story({ args: { error: 'Wrong password' } });
