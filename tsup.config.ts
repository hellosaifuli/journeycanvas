import { defineConfig } from 'tsup';

const shared = { format: 'esm' as const, clean: false, splitting: false, sourcemap: false, treeshake: true };

export default defineConfig([
  // Runs in Storybook's own window, which already has React and the rest loaded.
  // It shares 'react' but not 'react/jsx-runtime', and a runtime from another React version crashes there. So JSX becomes createElement.
  {
    ...shared, entry: ['src/manager.tsx'], platform: 'browser', target: 'es2022', external: [/^react/, /^storybook\//, '@storybook/icons'],
    tsconfig: 'tsconfig.page.json', esbuildOptions: (o) => { o.inject = ['src/jsx.ts']; },
  },
  // Runs in Node: the dev server, the build, and the agent's server.
  { ...shared, entry: ['src/preset.ts', 'src/mcp.ts', 'src/journey.ts'], platform: 'node', target: 'node20', external: [/^storybook/] },
]);
