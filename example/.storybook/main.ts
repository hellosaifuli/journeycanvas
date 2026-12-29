import { defineMain } from '@storybook/react-vite/node';

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: ['storybook-addon-journey-canvas'],
  core: { disableTelemetry: true },
  features: { sidebarOnboardingChecklist: false },
});
