/** The Supabase function `api`. It only connects server.ts to the real things. Deploy it with verify_jwt off. */
import { createServer } from './server.ts';
import { openShop } from './billing.ts';
import { connect, secretKey } from './supabase.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): unknown };
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;

const env = (name: string) => Deno.env.get(name);
const url = env('SUPABASE_URL');
if (!url) throw new Error('SUPABASE_URL is missing.');

const { handle } = createServer({
  ...connect(url, secretKey(env)),
  shop: openShop(env),
  site: (env('SITE_URL') || 'https://journeycanvas.hellosaiful.com').replace(/\/+$/, ''),
  later: (work) => { if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); },
  log: (line) => console.error(line),
});
Deno.serve(handle);
