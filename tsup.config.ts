import { defineConfig } from 'tsup';

const shared = { format: 'esm' as const, clean: false, splitting: false, sourcemap: false, treeshake: true };

export default defineConfig([
  // Runs in Storybook's own window, which already has React and the rest loaded.
  { ...shared, entry: ['src/manager.tsx'], platform: 'browser', target: 'es2022', external: [/^react/, /^storybook\//, '@storybook/icons'] },
  // Runs in Node: the dev server, the build, and the agent's server.
  { ...shared, entry: ['src/preset.ts', 'src/mcp.ts', 'src/journey.ts'], platform: 'node', target: 'node20', external: [/^storybook/] },
]);
