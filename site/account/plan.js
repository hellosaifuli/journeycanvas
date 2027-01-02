/* The plan of a team: what it has, and buying it by the month. The money goes through Polar, and the server says whether there is anything to buy. */
import { api, el, note } from '/connect/auth.js';

/* What Polar charges. Change them there and on the website too. */
const PRICE = '$15', LAUNCH = '$12';
const full = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const words = ({ paid, until, plan }) => (plan?.late ? 'Your last payment failed'
  : paid ? (plan?.renews ? `Team plan, renews ${full(plan.next)}` : `Team plan until ${full(until)}`)
    : until ? `Team plan ended ${full(until)}` : 'Free plan');

/* What the team had before it went to pay, so that coming back can tell when the payment is in. */
const BEFORE = 'journey-canvas/before-paying';
const keep = v => { try { if (v === undefined) sessionStorage.removeItem(BEFORE); else sessionStorage.setItem(BEFORE, v); } catch { /* private window */ } };
const kept = () => { try { return sessionStorage.getItem(BEFORE); } catch { return null; } };

/* `name` stands in for the team's name, for somebody who can switch to another team there. */
export function plan({ team }, { name, soon, signedOut }) {
  const { paid, until, buy, offer, plan: has } = team, owner = !team.role || team.role === 'owner';
  const said = note();
  let busy = false;
  const pay = buy && owner && !paid && !has && el('button', { type: 'button', class: 'small', onclick: async () => {
    if (busy) return;
    busy = true;
    said.textContent = '';
    pay.setAttribute('aria-disabled', 'true');
    try {
      const { url } = await api('/checkout', { method: 'POST' });
      keep(until ?? '');
      location.assign(url);
    } catch (e) {
      if (e.code === 'signed_out') return signedOut();
      said.textContent = e.message;
      busy = false;
      pay.removeAttribute('aria-disabled');
    }
  } }, 'Get Team');
  // The browser can show this page again as it was, for somebody who goes back from the checkout.
  if (pay) addEventListener('pageshow', e => { if (e.persisted) { busy = false; pay.removeAttribute('aria-disabled'); } });
  return el('div', { class: 'plan' }, name || el('b', {}, team.name), el('span', { class: 'has' }, words(team)),
    pay && el('span', {}, `${offer ? `${LAUNCH} a month until ${full(offer)}, then ${PRICE}.` : `${PRICE} a month.`} Cancel any time. Money back for 14 days.`), pay, pay && said,
    has?.late && owner && el('span', {}, paid ? `Change your card by ${full(until)} to keep your links online.` : 'Change your card to bring your links back.'),
    has?.manage && el('a', { class: 'more-plan', href: has.manage, target: '_blank', rel: 'noopener' }, has.late ? 'Change card' : 'Manage plan'),
    !pay && !paid && !until && soon && owner && el('span', { class: 'tag' }, 'Team plan coming soon'));
}

/* Back from paying. Polar tells the server a moment later, so this asks a few times. Gives the words to show, and `me` when it changed. */
export const paying = () => new URLSearchParams(location.search).has('paid');
export async function paidNow(tries = 12, wait = 2000) {
  const before = kept();
  keep();
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise(done => setTimeout(done, wait));
    const me = await api('/me').catch(() => null);
    if (me?.team.paid && (before === null || (me.team.until ?? '') !== before)) return { me, text: 'Thank you. Your team has the Team plan now.' };
  }
  return { text: 'Your payment isn’t in yet. It can take a few minutes, then load this page again.' };
}
