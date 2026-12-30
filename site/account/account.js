/* The links with a password that somebody made: open one, change its password, delete it. */
import { api, bar, comeBack, doors, el, gate, note, says, show, signOut, signedIn } from '/connect/auth.js';

const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const full = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/* Without the year when it's this year. */
const day = at => full(at).replace(` ${new Date().getFullYear()}`, '');
const plan = ({ paid, until }, links) => (paid ? `Team plan${until ? ` until ${full(until)}` : ''}` : until ? `Team plan ended ${full(until)}.${links ? ' Your links are offline.' : ''}` : 'Free plan');
const ask = wrong => gate('in', 'Sign in to see your links', doors(), wrong && note('Signing in didn’t work. Try again.'));
const failed = e => (e.code === 'signed_out' ? ask() : gate('cut', 'Your links can’t load', says(e.message), el('button', { type: 'button', class: 'btn', onclick: () => void load() }, 'Try again')));

/* A box with one question. `act` does it, and the box stays open with the reason when that fails. */
function box({ title, text, field, yes, bad, act }) {
  const said = note();
  let busy = false;
  const go = el('button', { type: 'submit', class: bad ? 'btn bad' : 'btn' }, yes);
  const d = el('dialog', { 'aria-labelledby': 'box-title', onclose: () => d.remove() }, el('form', { onsubmit: async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    said.textContent = '';
    go.setAttribute('aria-disabled', 'true');
    try { await act(field?.value); d.close(); } catch (err) { if (err.code === 'signed_out') { d.close(); ask(); } else said.textContent = err.message; }
    busy = false;
    go.removeAttribute('aria-disabled');
  } }, el('h2', { id: 'box-title' }, title), el('p', {}, text), field && el('label', {}, 'New password', field), said, el('div', { class: 'acts' }, go, el('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Cancel'))));
  document.body.append(d);
  d.showModal();
  if (!field) d.querySelector('.quiet').focus();
}

function row(s, status) {
  const path = `/shares/${encodeURIComponent(s.id)}`;
  const li = el('li', { class: 'row' },
    el('a', { href: `/s/${encodeURIComponent(s.id)}`, target: '_blank', rel: 'noopener', title: s.name }, s.name),
    el('span', {}, many(s.screens, 'screen')), el('span', {}, many(s.views, 'view')), el('span', {}, `Updated ${day(s.updatedAt)}`),
    el('div', {},
      el('button', { type: 'button', class: 'text', 'aria-label': `Change the password of ${s.name}`, onclick: () => box({
        title: 'Change the password', text: `Everybody who has the link to ${s.name} must type the new one.`, yes: 'Change password',
        field: el('input', { type: 'text', name: 'password', required: true, minlength: '8', maxlength: '200', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'At least 8 characters' }),
        act: async password => { await api(`${path}/password`, { method: 'POST', body: { password } }); status.textContent = `The password of ${s.name} is changed.`; },
      }) }, 'Change password'),
      el('button', { type: 'button', class: 'text', 'aria-label': `Delete ${s.name}`, onclick: () => box({
        title: `Delete ${s.name}?`, text: 'The link stops working. The journey in your Storybook stays.', yes: 'Delete', bad: true,
        act: async () => { await api(path, { method: 'DELETE' }); const ul = li.parentElement; li.remove(); status.textContent = `${s.name} is deleted.`; if (!ul.childElementCount) ul.replaceWith(none()); document.querySelector('h1').focus(); },
      }) }, 'Delete')));
  return li;
}
const none = () => el('p', {}, 'No links yet. Open a journey in your Storybook and press Share.');

/* For a lost laptop, or a code that somebody was talked into. */
function apart() {
  const done = el('span', { role: 'status' });
  return el('p', { class: 'apart' }, el('button', { type: 'button', class: 'text', onclick: () => { done.textContent = ''; box({
    title: 'Disconnect Storybook?', text: 'This signs you out of every Storybook, on every computer. Your links stay.', yes: 'Disconnect', bad: true,
    act: async () => { await api('/disconnect', { method: 'POST' }); done.textContent = 'Every Storybook is disconnected.'; },
  }); } }, 'Disconnect Storybook'), done);
}

async function load() {
  try {
    const [me, { shares }] = await Promise.all([api('/me'), api('/shares')]);
    const status = el('p', { class: 'sr', role: 'status' });
    show(
      bar(el('span', { class: 'who' }, me.user.name), el('button', { type: 'button', class: 'text', onclick: async () => { await signOut(); ask(); } }, 'Sign out')),
      el('main', { class: 'links' }, el('h1', { tabindex: '-1' }, 'Your links'),
        el('p', { class: 'team' }, el('b', {}, me.team.name), plan(me.team, shares.length)),
        shares.length ? el('ul', { class: 'rows', role: 'list' }, ...shares.map(s => row(s, status))) : none(), apart(), status));
  } catch (e) { failed(e); }
}

(async () => {
  show(bar());
  const back = await comeBack().catch(() => false);
  if (back !== undefined) history.replaceState(null, '', location.pathname);
  if (signedIn()) await load(); else ask(back === false);
})();
