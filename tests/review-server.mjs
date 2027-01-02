/**
 * A link as a client and a teammate meet it: the pages of site/ with the real server (tests/real.mjs) behind them.
 * Three versions are online one after the other, in a team that paid, and one link of somebody on the free plan.
 */
import { gzipSync } from 'node:zlib';
import { makeBundle, startServer } from './pages-server.mjs';
import { start } from './real.mjs';

export const PASSWORD = 'donuts for all', FILES = 'https://wobuklmwuoxwewnruevo.supabase.co/storage/v1/object/sign/bundles/';
const pack = (b) => gzipSync(JSON.stringify(b));

/** What the journey looked like: first without Delivery and with an older Cart, then with a screen that is gone by now. */
function history() {
  const now = makeBundle(), second = structuredClone(now), first = structuredClone(now);
  const edit = (b, id, from, to) => { if (!b.screens[id].includes(from)) throw new Error(`${id} has no ${from}`); b.screens[id] = b.screens[id].replace(from, to); };
  edit(second, 'screens-cart--default', 'Your cart', 'Cart');
  edit(second, 'screens-cart--default', '<button class="go">', `${'<p>A longer page</p>'.repeat(30)}<button class="go">`);
  second.journey.screens.push({ id: 'coupon', story: 'screens-coupon--default', x: 1200, y: 900 });
  second.stories['screens-coupon--default'] = { id: 'screens-coupon--default', title: 'Screens/Coupon', name: 'Default' };
  second.screens['screens-coupon--default'] = second.screens['screens-delivery--default'].replace('Where to?', 'Add a coupon');
  edit(first, 'screens-home--default', 'Hungry?', 'Welcome');
  first.journey.screens = first.journey.screens.filter((s) => s.id !== 'delivery');
  first.journey.links = first.journey.links.filter((l) => l.from !== 'delivery' && l.to !== 'delivery');
  return [first, second, now];
}

export async function startReview(port) {
  const { world, close } = await startServer(port, makeBundle());
  const real = await start({ site: `http://localhost:${port}`, fileUrl: (f) => `${FILES}${f}` }), { ask } = real;
  world.real = real;
  /** A token has no spaces, and a name does. */
  const person = (name) => { const token = `signed-in-${real.people.size}`; real.people.set(token, real.people.get(real.person(name))); return token; };
  const robin = person('Robin Doe'), { team } = await ask('GET', '/me', { as: robin }), storybook = await real.addon(robin), mia = person('Mia Lund');
  await real.pay(team.id, 27);
  const { url } = await ask('POST', '/team/invite', { as: robin });
  await ask('POST', '/invite/join', { as: mia, body: { invite: url.split('#join=')[1] } });
  const packed = history().map(pack);
  const { id } = await real.publish(storybook, packed[0], { password: PASSWORD, screens: 8 });
  const sam = person('Sam Free'), { id: free } = await real.publish(await real.addon(sam), packed[2], { screens: 9 });
  let online = 1;
  return {
    world, real, ask, close, id, free, packed,
    /** Puts the next version online. After the third, that one again. */
    next: async () => { await real.publish(storybook, packed[Math.min(online++, 2)], { id, screens: 9 }); return online; },
    /** A teammate's key, as the account page gets it. */
    key: async (as = robin) => (await ask('POST', `/shares/${id}/enter`, { as })).guest,
    people: { robin, mia },
    /** Somebody who calls the server without a page. */
    async client(name) {
      const { pass } = await ask('POST', `/view/${id}`, { body: { password: PASSWORD } }), { guest } = await ask('POST', `/view/${id}/name`, { body: { pass, name } });
      return (act, body) => ask('POST', `/view/${id}/${act}`, { body: { pass, guest, ...body } });
    },
  };
}
