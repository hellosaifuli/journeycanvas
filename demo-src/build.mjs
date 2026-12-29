/* Builds site/addon.js: the Journey Canvas addon's own page, with a small stand-in for Storybook around it.
   npm install && npm run build
   ADDON=/path/to/another/checkout npm run build   uses the addon from there instead of this repo's src/. */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Turn this on once the addon is on npm. Until then the AI agents panel doesn't say the package's name, so nobody can take it. */
const ON_NPM = false;

const here = dirname(fileURLToPath(import.meta.url)), addon = resolve(process.env.ADDON ?? join(here, '..')), out = join(here, '../site/addon.js');
let commit = 'unknown';
try { commit = execFileSync('git', ['-C', addon, 'log', '-1', '--format=%h', '--', 'src'], { encoding: 'utf8' }).trim(); } catch { /* not a git checkout */ }

const made = await build({
  metafile: true,
  entryPoints: [join(here, 'main.tsx')], outfile: out, bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none',
  jsx: 'transform', jsxFactory: 'createElement', jsxFragment: 'Fragment', inject: [join(addon, 'src/jsx.ts')],
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { 'storybook/manager-api': join(here, 'manager-api.ts') },
  plugins: [{
    name: 'addon',
    setup(b) {
      b.onResolve({ filter: /^addon\// }, ({ path }) => b.resolve(`./${path.slice(6)}`, { resolveDir: join(addon, 'src'), kind: 'import-statement' }));
      // One React and one set of icons, from this folder, wherever the addon's code is.
      b.onResolve({ filter: /^(react|react-dom|@storybook\/icons)(\/|$)/ }, ({ path, pluginData, kind }) => (pluginData === 'here' ? undefined : b.resolve(path, { resolveDir: here, kind, pluginData: 'here' })));
      // The demo plays a Storybook on the visitor's own computer.
      b.onResolve({ filter: /\/where$/ }, () => ({ path: join(here, 'where.ts') }));
      // server.ts borrows one function from the addon's file storage, and the rest of that file needs Node.
      b.onLoad({ filter: /src\/store\.ts$/ }, ({ path }) => ({ loader: 'ts', contents: readFileSync(path, 'utf8').match(/export function cleanAddress[^]+?\n}\n/)[0] }));
      // Leaves the package's name out of the file itself, not only out of what the panel shows.
      if (!ON_NPM) b.onLoad({ filter: /src\/agents\.ts$/ }, ({ path }) => ({ loader: 'ts', contents: readFileSync(path, 'utf8').replaceAll('storybook-addon-journey-canvas', '(name shown once it’s on npm)') }));
    },
  }],
  banner: { js: `/* Journey Canvas demo. Built by demo-src/build.mjs from the addon's own code (src/page, commit ${commit}). Don't edit. With React (MIT) and Storybook's icons (MIT). */` },
});
console.log(`site/addon.js, ${Math.round(statSync(out).size / 1024)} KB, addon ${commit}`);
if (process.argv.includes('--sizes')) for (const [file, { bytesInOutput }] of Object.entries(Object.values(made.metafile.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput).slice(0, 12)) console.log(Math.round(bytesInOutput / 1024), file);
