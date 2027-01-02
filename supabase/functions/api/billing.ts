/**
 * Paying for the Team plan, through Polar. See "Paying" in docs/hosted-links.md.
 * Polar takes the money and tells the webhook about it. Nobody gets the plan because of what a browser says.
 */
import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Cap, Person } from './server.ts';

/** What billing needs from the database. Each is one SQL function in supabase/migrations. */
export interface BillingDb {
  /** True when new, false when known, null when the team is gone. Without a team, the subscription says whose it is. `until` is the end of the month it pays. */
  markPaid(team: string | null, order: string, subscription: string, paidAt: string, until: string): Promise<boolean | null>;
  /** True when it counted, false when something newer is known, null when the team is gone. */
  saveSubscription(team: string | null, id: string, state: { renews: boolean; late: boolean; endedAt: string | null; changedAt: string }): Promise<boolean | null>;
  /** True when new, false when known, null when the order isn't here. */
  refundOrder(order: string, refundedAt: string): Promise<boolean | null>;
}
export interface Shop {
  /** Starts a checkout at Polar and gives its address. While there is an offer, the discount is in it. */
  start(team: string, back: string): Promise<string>;
  /** When the launch price ends for everybody, or null without one. */
  offer(): string | null;
  /** Where people change their card, cancel, and find receipts. */
  portal: string;
  product: string;
  /** Signs what the webhook gets. */
  secret: string;
  /** For trying it out: only this team can buy. */
  only?: string;
}

/** How many monthly payments fall before a moment, for who starts now. */
export function paymentsBefore(end: number, now: number): number {
  const start = new Date(now);
  let n = 0;
  for (; n < 36; n++) {
    // The 31st becomes the last day in a shorter month.
    const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n + 1, 0)).getUTCDate();
    if (!(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, Math.min(start.getUTCDate(), day)) + now % 86_400_000 < end)) break;
  }
  return n;
}

/** Undefined while a key is missing. Then nobody can buy, and everything else works. */
export function openShop(env: (name: string) => string | undefined, fetcher: typeof fetch = fetch, now: () => number = Date.now): Shop | undefined {
  const token = env('POLAR_TOKEN'), product = env('POLAR_PRODUCT'), secret = env('POLAR_WEBHOOK_SECRET');
  // Polar's discounts last a number of months, and the offer ends on one day. So there is one discount for each number of payments before that day.
  const over = Date.parse(env('POLAR_OFFER_UNTIL') ?? ''), discounts = (env('POLAR_DISCOUNTS') ?? '').split(',').map((d) => d.trim()).filter(Boolean);
  const discount = () => { const n = paymentsBefore(over, now()); return n ? discounts[Math.min(n, discounts.length) - 1] : undefined; };
  if (!token || !product || !secret) return undefined;
  const base = (env('POLAR_API') || 'https://api.polar.sh').replace(/\/+$/, '');
  return {
    product, secret, only: env('POLAR_ONLY_TEAM') || undefined,
    offer: () => (discount() ? new Date(over).toISOString() : null),
    portal: `${base === 'https://api.polar.sh' ? 'https://polar.sh' : 'https://sandbox.polar.sh'}/hellosaiful/portal`,
    async start(team, back) {
      const off = discount();
      const response = await fetcher(`${base}/v1/checkouts/`, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Polar-Version': '2027-01' },
        // Polar copies the metadata to the order and the subscription, which is how the webhook knows the team.
        body: JSON.stringify({ products: [product], metadata: { team }, ...(off && { discount_id: off }), success_url: `${back}?paid=1`, return_url: back }),
      }).catch((e: unknown) => { throw new Error(`Polar can't be reached: ${e instanceof Error ? e.name : 'unknown error'}`); });
      if (!response.ok) throw new Error(`Polar answered ${response.status} to a new checkout`);
      const { url } = await response.json() as { url?: unknown };
      if (typeof url !== 'string' || !/^https:\/\/([\w-]+\.)*polar\.sh\//.test(url)) throw new Error('Polar gave no address for the checkout');
      return url;
    },
  };
}

const MAX_EVENT = 512 * 1024, TOLERANCE = 5 * 60, DAY = 86_400_000;
const CHECKOUT_CAP: Cap = { max: 20, minutes: 60 };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const time = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : NaN);

/** Standard Webhooks: an HMAC over the id, the time and the exact body. */
export function signedByPolar(headers: Headers, body: string, secret: string, now: number): boolean {
  const id = headers.get('webhook-id'), at = headers.get('webhook-timestamp'), signatures = headers.get('webhook-signature');
  if (!secret || !id || !at || !signatures || !/^\d{1,12}$/.test(at) || Math.abs(now / 1000 - Number(at)) > TOLERANCE) return false;
  // Polar signs with what the secret stands for, and with the secret as it is written when it was made before September 2026.
  const keys = [Buffer.from(secret.replace(/^whsec_/, ''), 'base64'), Buffer.from(secret, 'utf8')].filter((k) => k.length);
  const right = keys.map((key) => createHmac('sha256', key).update(`${id}.${at}.${body}`).digest());
  return signatures.split(' ').slice(0, 10).some((s) => {
    const [version, value] = s.split(',', 2), mine = Buffer.from(value ?? '', 'base64');
    return version === 'v1' && right.some((r) => r.length === mine.length && timingSafeEqual(r, mine));
  });
}

async function readAll(request: Request): Promise<string | null> {
  const parts: Uint8Array[] = [], reader = request.body?.getReader();
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_EVENT) { void reader.cancel().catch(() => undefined); return null; }
    parts.push(value);
  }
  return Buffer.concat(parts).toString('utf8');
}

interface Needs {
  db: BillingDb; shop: Shop | undefined; site: string;
  byUser(request: Request): Promise<Person & { role?: string }>;
  countTry(what: string, who: string, cap: Cap): Promise<number | null>;
  refuse(status: number, code: string, message: string): Error;
  log(line: string): void;
  now(): number;
}

export function createBilling({ db, shop, site, byUser, countTry, refuse, log, now }: Needs) {
  /** Whether this team can buy now. The account page shows its button by it. */
  const open = (team: string) => !!shop && (!shop.only || shop.only === team);
  /** What the account page shows. Only the owner gets the way to Polar. */
  const about = (me: Person) => ({
    buy: open(me.team), offer: open(me.team) ? shop!.offer() : null,
    plan: me.plan && { ...me.plan, next: new Date(me.plan.next).toISOString(), ...(shop && me.role === 'owner' && { manage: shop.portal }) },
  });

  const calls: Record<string, (request: Request) => Promise<unknown>> = {
    async 'POST /checkout'(request) {
      const me = await byUser(request);
      if (!shop || !open(me.team)) throw refuse(503, 'not_open', "The Team plan isn't for sale yet.");
      if (me.role && me.role !== 'owner') throw refuse(403, 'not_owner', 'Only the owner of the team can pay for it.');
      if (me.plan) throw refuse(409, 'has_plan', 'Your team has the Team plan already. Load this page again to see it.');
      if ((await countTry('checkout', me.team, CHECKOUT_CAP)) === null) throw refuse(429, 'too_many', 'That is a lot of checkouts. Wait an hour, then try again.');
      return { url: await shop.start(me.team, `${site}/account`) };
    },

    /**
     * Polar tries again after anything but a 2xx, and switches the webhook off after ten events that kept failing.
     * So what will never work is logged and answered with ok, and only what may work later fails.
     */
    async 'POST /polar'(request) {
      if (!shop) throw refuse(503, 'not_open', 'Not connected to Polar.');
      const body = await readAll(request);
      if (body === null) throw refuse(413, 'too_big', 'That is too much to send at once.');
      if (!signedByPolar(request.headers, body, shop.secret, now())) throw refuse(403, 'not_polar', "The signature doesn't fit.");
      let event: { type?: unknown; timestamp?: unknown; data?: Record<string, any> };
      try { event = JSON.parse(body); } catch { throw refuse(400, 'bad_request', "The server couldn't read that."); }
      const type = event?.type, data = event?.data;
      if (!data || typeof data !== 'object') return { ok: true };
      // When it happened, which stays the same when Polar tells it again.
      const at = new Date(typeof event.timestamp === 'string' && !Number.isNaN(Date.parse(event.timestamp)) ? event.timestamp : now()).toISOString();

      if (type === 'dispute.created' || type === 'dispute.updated') {
        // While a dispute is open the team keeps its links. One that is lost is a refund.
        if (data.status === 'lost' && typeof data.order_id === 'string' && (await db.refundOrder(data.order_id, at)) === null) log(`polar: lost a dispute about order ${data.order_id}, which isn't here`);
        return { ok: true };
      }
      const named = data.metadata?.team ?? data.subscription?.metadata?.team, team = typeof named === 'string' && UUID.test(named) ? named : null;

      if (typeof type === 'string' && type.startsWith('subscription.')) {
        if (data.product_id !== shop.product && !team) return { ok: true };
        if (typeof data.id !== 'string') return { ok: true };
        const changedAt = Number.isNaN(time(data.modified_at)) ? at : new Date(time(data.modified_at)).toISOString(), runs = ['active', 'trialing', 'past_due'].includes(data.status);
        const endedAt = runs ? null : Number.isNaN(time(data.ended_at)) ? changedAt : new Date(time(data.ended_at)).toISOString();
        // Before the first payment there is nothing to keep about it.
        if (data.status === 'incomplete') return { ok: true };
        if ((await db.saveSubscription(team, data.id, { renews: runs && data.cancel_at_period_end !== true, late: data.status === 'past_due', endedAt, changedAt })) === null) log(`polar: the team of subscription ${data.id} is gone`);
        return { ok: true };
      }

      if (type !== 'order.paid' && type !== 'order.refunded') return { ok: true };
      const order = data.id, subscription = data.subscription_id ?? data.subscription?.id;
      if (data.product_id !== shop.product || typeof order !== 'string') return { ok: true };
      // A part of the money back, for example as an apology, doesn't end the month.
      if (type === 'order.paid' ? data.paid !== true : data.status !== 'refunded') return { ok: true };
      if (typeof subscription !== 'string') { log(`polar: order ${order} has no subscription`); return { ok: true }; }
      // Also for a refund, because it can arrive before the payment. Then the payment that comes later is known already.
      const made = Number.isNaN(time(data.created_at)) ? Date.parse(at) : time(data.created_at), end = time(data.subscription?.current_period_end);
      // A month that is paid late can arrive when the next one runs already. It pays for its own month only.
      const until = end > made && end < made + 32 * DAY ? end : made + 31 * DAY;
      if ((await db.markPaid(team, order, subscription, type === 'order.paid' ? at : new Date(made).toISOString(), new Date(until).toISOString())) === null) { log(`polar: the team of order ${order} is gone`); return { ok: true }; }
      if (type === 'order.refunded') await db.refundOrder(order, at);
      return { ok: true };
    },
  };
  return { calls, about };
}
