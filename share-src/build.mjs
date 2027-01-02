/* Builds site/s/app.js: the page behind a link. It is the addon's own page (src/page), with only one journey in it.
   npm install && npm run build */
import { build } from 'esbuild';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '../src'), out = join(here, '../site/s/app.js');

await build({
  entryPoints: [join(here, 'main.tsx')], outfile: out, bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none',
  jsx: 'transform', jsxFactory: 'createElement', jsxFragment: 'Fragment', inject: [join(here, 'swap.ts')],
  // Without this, esbuild follows the "jsx" setting in tsconfig.json and swap.ts is passed by.
  tsconfigRaw: { compilerOptions: { jsx: 'react' } },
  // A built Storybook is view only and reads its journeys from a file. This page is the same thing.
  define: { 'process.env.NODE_ENV': '"production"', 'globalThis.CONFIG_TYPE': '"PRODUCTION"' },
  alias: { 'storybook/manager-api': join(here, 'manager-api.ts') },
  plugins: [{
    name: 'addon',
    setup(b) {
      b.onResolve({ filter: /^addon\// }, ({ path }) => b.resolve(`./${path.slice(6)}`, { resolveDir: src, kind: 'import-statement' }));
      // One React and one set of icons, from this folder.
      b.onResolve({ filter: /^(react|react-dom|@storybook\/icons)(\/|$)/ }, ({ path, pluginData, kind }) => (pluginData === 'here' ? undefined : b.resolve(path, { resolveDir: here, kind, pluginData: 'here' })));
      // Whoever opens a link can't share it from here, so the Share panel, its sign-in, and what brings comments into Storybook stay out.
      // The journeys are the same ones, with what people said on this link and a way to answer.
      b.onResolve({ filter: /^\.\/(Share|useClients|useJourneys)$/ }, ({ path }) => ({ path: join(here, `${path}.ts`) }));
    },
  }],
  banner: { js: "/* Built by share-src/build.mjs from the addon's own code (src/page). Don't edit. With React (MIT) and Storybook's icons (MIT). */" },
});
console.log(`site/s/app.js, ${Math.round(statSync(out).size / 1024)} KB`);
