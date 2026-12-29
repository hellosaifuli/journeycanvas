import { definePreview } from '@storybook/react-vite';
import '../src/base.css';

export default definePreview({
  addons: [],
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone: { name: 'Phone', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        smallPhone: { name: 'Small phone', styles: { width: '320px', height: '640px' }, type: 'mobile' },
      },
    },
  },
  initialGlobals: { viewport: { value: 'phone' } },
});
