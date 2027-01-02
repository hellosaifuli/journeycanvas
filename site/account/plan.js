/* The plan of a team: what it has, and buying a year. The money goes through Polar, and the server says whether there is anything to buy. */
import { api, el, note } from '/connect/auth.js';

const full = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DAY = 864e5;
const words = ({ paid, until }) => (paid ? `Team plan${until ? ` until ${full(until)}` : ''}` : until ? `Team plan ended ${full(until)}` : 'Free plan');
/* Renewing shows up in the last 60 days. A year that was paid early starts when this one ends, so nobody loses a day. */
const soonOver = ({ paid, until }) => paid && until && Date.parse(until) < Date.now() + 60 * DAY;

/* What the team had before it went to pay, so that coming back can tell when the payment is in. */
const BEFORE = 'journey-canvas/before-paying';
const keep = v => { try { if (v === undefined) sessionStorage.removeItem(BEFORE); else sessionStorage.setItem(BEFORE, v); } catch { /* private window */ } };
const kept = () => { try { return sessionStorage.getItem(BEFORE); } catch { return null; } };

/* `name` stands in for the team's name, for somebody who can switch to another team there. */
export function plan({ team }, { name, soon, signedOut }) {
  const { paid, until, buy } = team, owner = !team.role || team.role === 'owner';
  const said = note();
  let busy = false;
  const pay = buy && owner && (!paid || soonOver(team)) && el('button', { type: 'button', class: 'small', onclick: async () => {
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
  } }, until ? 'Add a year, $9.99' : 'Get Team, $9.99');
  // The browser can show this page again as it was, for somebody who goes back from the checkout.
  if (pay) addEventListener('pageshow', e => { if (e.persisted) { busy = false; pay.removeAttribute('aria-disabled'); } });
  return el('div', { class: 'plan' }, name || el('b', {}, team.name), el('span', { class: 'has' }, words(team)),
    pay && el('span', {}, until ? 'One more year of client links. Money back for 14 days.' : 'One payment keeps client links online for a year. Money back for 14 days.'), pay, pay && said,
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
    if (me?.team.paid && (before === null || (me.team.until ?? '') !== before)) return { me, text: `Thank you. Your Team plan runs until ${full(me.team.until)}.` };
  }
  return { text: 'Your payment isn’t in yet. It can take a few minutes, then load this page again.' };
}
