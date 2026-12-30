/* Connects a Storybook: sign in, compare the code, press once.
   It never connects by itself. Whoever has the code gets into the account, so somebody could send this link with their own code in it. */
import { CODE, api, comeBack, door, el, gate, note, says, show, bar, signOut, signedIn } from './auth.js';

/* The code waits in the tab while the person is at GitHub or Google. */
const KEPT = 'journey-canvas/code';
const keep = c => { try { if (c) sessionStorage.setItem(KEPT, c); else sessionStorage.removeItem(KEPT); } catch { /* private window */ } };
const kept = () => { try { return sessionStorage.getItem(KEPT); } catch { return null; } };

const gone = () => { keep(); gate('cut', 'This code has run out', says('Press Sign in in your Storybook to get a new one.')); };
const stuck = e => gate('cut', 'This isn’t working right now', says(e.message), el('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, 'Try again'));
const failed = e => (e.code === 'code_gone' ? gone() : e.code === 'signed_out' ? ask() : stuck(e));
const ask = wrong => door('Connect your Storybook', 'Sign in, and you can send journeys from your Storybook to clients as links with a password.', wrong);

async function confirm(code) {
  const [info, me] = await Promise.all([api('/connect/info', { method: 'POST', body: { code } }), api('/me')]);
  const said = note();
  let busy = false;
  const yes = el('button', { type: 'button', class: 'btn', onclick: async () => {
    if (busy) return;
    busy = true;
    yes.setAttribute('aria-disabled', 'true');
    said.textContent = '';
    try {
      await api('/connect/approve', { method: 'POST', body: { code } });
      keep();
      gate('in', 'Connected', says('You can close this tab.'));
      // On the next frame, so the line is seen running on.
      requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector('.gate').dataset.line = 'through'; }));
    } catch (e) {
      busy = false;
      yes.removeAttribute('aria-disabled');
      if (e.code === 'code_gone' || e.code === 'signed_out') failed(e); else said.textContent = e.message;
    }
  } }, 'Yes, connect');
  gate('in', 'Does your Storybook show this code?', el('p', { class: 'block' }, el('span', { class: 'code' }, info.code)),
    el('p', {}, el('b', {}, 'Did somebody send you this link? Close this tab.'), ' If you connect, they get into your account.'),
    yes, said,
    el('p', { class: 'fine' }, `You’re signed in as ${me.user.name}. `, el('button', { type: 'button', class: 'text', onclick: async () => { await signOut(); ask(); } }, 'Use another account')));
}

(async () => {
  show(bar());
  const given = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase();
  if (CODE.test(given)) keep(given);
  const back = await comeBack().catch(() => false), code = kept();
  if (!code) return gate('cut', 'Start in your Storybook', says('Open a journey there, press Share, then Sign in.'));
  // Takes the sign-in code out of the address and out of the browser's history.
  history.replaceState(null, '', `${location.pathname}?code=${code}`);
  if (!signedIn()) return ask(back === false);
  await confirm(code).catch(failed);
})();
