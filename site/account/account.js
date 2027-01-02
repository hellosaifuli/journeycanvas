/* The account: the links with a password that somebody made, and how to start. */
import { MARK, api, bar, comeBack, door, el, gate, note, says, show, signOut, signedIn, svg } from '/connect/auth.js';
import { paidNow, paying, plan } from '/account/plan.js';

/* Links with a password aren't in the released addon yet. Make this false together with RELEASED in src/share/api.ts. */
const SOON = true;

const icon = inside => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round">${inside}</g></svg>`;
const DOTS = icon('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>');
const LINK = icon('<path d="M10 14a4 4 0 0 0 5.700 0l3.300-3.300a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0L5 13.300A4 4 0 0 0 10.700 19l1.300-1.300"/>');
const START = icon('<rect x="2.500" y="3" width="7.500" height="7.500" rx="2"/><rect x="14" y="13.500" width="7.500" height="7.500" rx="2"/><path d="M10 6.750h4.500a3 3 0 0 1 3 3v3.750"/>');
const PLAY = icon('<path d="M7 4.500l12 7.500-12 7.500z"/>');
const BOOK = icon('<path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.500v14"/>');

const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const full = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/* Without the year when it's this year. */
const day = at => full(at).replace(` ${new Date().getFullYear()}`, '');
const ask = wrong => door('See your Storybook screens as one journey', SOON ? 'Journey Canvas joins them into user journeys. Your account will keep the links you send to clients, coming soon with the Team plan.' : 'Journey Canvas joins them into user journeys. Sign in to send those to clients as links with a password.', wrong,
  el('p', { class: 'fine' }, 'The addon is free and needs no account. ', el('a', { href: '/#demo' }, 'Try the demo')));
const failed = e => (e.code === 'signed_out' ? ask() : gate('cut', 'Your links can’t load', says(e.message), el('button', { type: 'button', class: 'btn', onclick: () => void load(true) }, 'Try again')));

/* A box with one question. `act` does it and gives back what to do once the box is closed, and the box stays open with the reason when that fails. */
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
    try { const then = await act(field?.value); d.close(); then(); } catch (err) { if (err.code === 'signed_out') { d.close(); ask(); } else said.textContent = err.message; }
    busy = false;
    go.removeAttribute('aria-disabled');
  } }, el('h2', { id: 'box-title' }, title), el('p', {}, text), field && el('label', {}, 'New password', field), said, el('div', { class: 'acts' }, go, el('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Cancel'))));
  document.body.append(d);
  d.showModal();
  if (!field) d.querySelector('.quiet').focus();
}

/* Says what happened, for a moment. A new element each time, so that it shows again. */
const tell = (status, text) => status.replaceChildren(el('span', {}, text));

/* A button that opens a few more. Only one is open at a time. */
function menu(name, face, className, ...items) {
  const list = el('div', { class: 'menu', hidden: true }, ...items);
  const b = el('button', { type: 'button', class: className, 'aria-label': name, 'aria-expanded': 'false', onclick: () => set(list.hidden) }, ...face);
  const away = e => { if (!all.contains(e.target)) set(false); };
  const key = e => { if (e.key === 'Escape') { set(false); b.focus(); } };
  function set(open) {
    list.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    for (const [on, f] of [['pointerdown', away], ['focusin', away], ['keydown', key]]) document[open ? 'addEventListener' : 'removeEventListener'](on, f);
    if (open) list.querySelector('button').focus();
  }
  // Before the item does its thing, so that a box it opens gives the focus back to the button.
  list.addEventListener('click', () => { set(false); b.focus(); }, true);
  const all = el('div', { class: 'more' }, b, list);
  return all;
}
const item = (text, onclick, bad) => el('button', { type: 'button', class: bad && 'bad', onclick }, text);

function row(s, status, live) {
  const path = `/shares/${encodeURIComponent(s.id)}`, link = `${location.origin}/s/${encodeURIComponent(s.id)}`;
  const word = el('span', {}, 'Copy link');
  let back;
  const li = el('li', { class: 'row' },
    el('a', { href: link, target: '_blank', rel: 'noopener', title: s.name }, s.name),
    el('span', {}, many(s.screens, 'screen')), el('span', {}, many(s.views, 'view')), el('span', {}, `Updated ${day(s.updatedAt)}`),
    el('div', { class: 'acts' },
      live && el('button', { type: 'button', class: 'small', 'aria-label': `Copy link to ${s.name}`, onclick: async () => {
        try { await navigator.clipboard.writeText(link); word.textContent = 'Copied'; tell(status, `The link to ${s.name} is copied.`); } catch { word.textContent = 'Can’t copy'; tell(status, 'Your browser didn’t allow copying.'); }
        clearTimeout(back);
        back = setTimeout(() => { word.textContent = 'Copy link'; }, 2000);
      } }, word),
      menu(`More for ${s.name}`, [svg(DOTS)], 'dots',
        item('Change password', () => box({
          title: 'Change the password', text: `Everybody who has the link to ${s.name} must type the new one.`, yes: 'Change password',
          field: el('input', { type: 'text', name: 'password', required: true, minlength: '8', maxlength: '200', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'At least 8 characters' }),
          act: async password => { await api(`${path}/password`, { method: 'POST', body: { password } }); return () => tell(status, `The password of ${s.name} is changed.`); },
        })),
        item('Delete', () => box({
          title: `Delete ${s.name}?`, text: 'The link stops working. The journey in your Storybook stays.', yes: 'Delete', bad: true,
          act: async () => { await api(path, { method: 'DELETE' }); return () => { known.shares = known.shares.filter(x => x !== s); draw(true); tell(document.querySelector('.toast'), `${s.name} is deleted.`); }; },
        }), true))));
  return li;
}

/* ---------- Before the first link ---------- */

const picture = inside => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 170" aria-hidden="true">${inside}</svg>`);
const screen = (x, y, c, more = '') => `<rect x="${x}" y="${y}" width="58" height="92" rx="9" fill="#fff"/><rect x="${x + 9}" y="${y + 11}" width="40" height="28" rx="5" fill="${c}"/><path d="M${x + 11} ${y + 51}h34M${x + 11} ${y + 61}h22" stroke="#cdeedd" stroke-width="5" stroke-linecap="round"/>${more || `<rect x="${x + 9}" y="${y + 71}" width="40" height="11" rx="5.500" fill="#0d3b33"/>`}`;
const ADD = picture('<rect x="54" y="32" width="212" height="106" rx="14" fill="#fff"/><path d="M76 58l11 9-11 9" fill="none" stroke="#ff6fae" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M102 67h92" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><path d="M76 94h70M76 113h112" stroke="#cdeedd" stroke-width="7" stroke-linecap="round"/><circle cx="226" cy="113" r="13" fill="#1fae74"/><path d="M220 113.500l4.500 4.500 8-9" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>');
const JOIN = picture(`<path d="M80 72h55M185 92h55" stroke="#ffc933" stroke-width="7"/>${screen(32, 34, '#ff6fae')}${screen(131, 46, '#3d8bff')}${screen(230, 34, '#1fae74')}`);
const SEND = picture('<rect x="38" y="36" width="244" height="46" rx="14" fill="#fff"/><path d="M62 59h112" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><path d="M196 59h34" stroke="#cdeedd" stroke-width="7" stroke-linecap="round"/><rect x="38" y="92" width="244" height="46" rx="14" fill="#ffc933"/><g fill="#0d3b33"><circle cx="66" cy="115" r="5"/><circle cx="84" cy="115" r="5"/><circle cx="102" cy="115" r="5"/><circle cx="120" cy="115" r="5"/><circle cx="138" cy="115" r="5"/><circle cx="156" cy="115" r="5"/><rect x="240" y="111" width="22" height="16" rx="4"/></g><path d="M245 111v-4a6 6 0 0 1 12 0v4" fill="none" stroke="#0d3b33" stroke-width="3.500"/>');

/* The command that adds the addon. Pressing it copies it. */
function command() {
  const text = 'npx storybook add storybook-addon-journey-canvas', word = el('span', { role: 'status' }, 'Copy'), code = el('code', {}, text);
  let back;
  return el('button', { type: 'button', class: 'cmd', onclick: async () => {
    try { await navigator.clipboard.writeText(text); word.textContent = 'Copied'; } catch { getSelection().selectAllChildren(code); word.textContent = 'Selected'; }
    clearTimeout(back);
    back = setTimeout(() => { word.textContent = 'Copy'; }, 2000);
  } }, code, word);
}
const step = (drawing, title, ...more) => el('li', {}, el('div', { class: 'pic' }, drawing), el('h2', {}, title), ...more);
const NONE = SEND;
const steps = ({ paid }) => el('ol', { class: 'start', role: 'list' },
  step(ADD, 'Add the free addon', el('p', {}, 'Run this in your Storybook project.'), command()),
  step(JOIN, 'Join your screens', el('p', {}, 'Start Storybook, press Journeys and put your screens in order.'), el('a', { href: '/#demo' }, 'Try it in the demo')),
  step(SEND, 'Share it with a password', el('p', {}, SOON ? 'Send a client one link. It will show up here.' : 'Press Share. Your link shows up here, ready to send.'), !paid && el('span', { class: 'tag' }, SOON ? 'Team plan, coming soon' : 'Team plan')));

/* For a lost laptop, or a code that somebody was talked into. */
const apart = status => box({
  title: 'Disconnect Storybook?', text: 'This signs you out of every Storybook, on every computer. Your links stay.', yes: 'Disconnect', bad: true,
  act: async () => { await api('/disconnect', { method: 'POST' }); return () => tell(status, 'Every Storybook is disconnected.'); },
});

/* ---------- The page ---------- */

const first = name => [...name.trim()][0]?.toUpperCase() ?? '';
const tab = (href, drawing, text, here) => el('a', { href, 'aria-current': here && 'page' }, svg(drawing), text);

function side(me, here, status) {
  return el('header', { class: 'side' },
    el('a', { class: 'logo', href: '/' }, svg(MARK), 'Journey Canvas'),
    el('nav', { 'aria-label': 'Account' },
      tab('#links', LINK, 'Links', here === 'links'), tab('#start', START, 'Get started', here === 'start'),
      tab('/#demo', PLAY, 'Demo'), tab('https://github.com/hellosaifuli/journeycanvas#readme', BOOK, 'Guide')),
    plan(me, { soon: SOON, signedOut: ask }),
    menu(`Account of ${me.user.name}`, [el('i', { 'aria-hidden': 'true' }, first(me.user.name)), el('span', {}, me.user.name)], 'me',
      item('Disconnect Storybook', () => apart(status)), item('Sign out', async () => { await signOut(); ask(); })));
}

let known;
function draw(moved) {
  const { me, shares } = known, want = location.hash.slice(1), here = want === 'start' || want !== 'links' && !shares.length ? 'start' : 'links';
  const status = el('p', { class: 'toast', role: 'status' }), live = me.team.paid;
  const title = here === 'start' ? (shares.length ? 'Get started' : 'Make your first journey') : 'Links';
  show(el('div', { class: 'app' }, side(me, here, status), el('main', { class: 'work' },
    el('h1', { tabindex: '-1' }, title),
    here === 'links' && !live && me.team.until && el('p', { class: 'over' }, 'Your links are offline.'),
    here === 'start' ? steps(me.team) : shares.length ? el('ul', { class: 'rows', role: 'list' }, ...shares.map(s => row(s, status, live)))
      : el('div', { class: 'none' }, NONE.cloneNode(true), el('h2', {}, 'No links yet'), el('p', {}, SOON && !live ? 'Links with a password are coming soon. You can make journeys now.' : 'Share a journey from your Storybook, and its link shows up here.'), el('a', { class: 'btn', href: '#start' }, 'See how to start')), status)));
  if (moved) document.querySelector('h1').focus();
}
addEventListener('hashchange', () => { if (known && document.querySelector('.app')) draw(true); });

async function load(moved) {
  try {
    const [me, { shares }] = await Promise.all([api('/me'), api('/shares')]);
    known = { me, shares };
    draw(moved);
  } catch (e) { failed(e); }
}

(async () => {
  show(bar());
  const bought = paying();
  const back = await comeBack().catch(() => false);
  if (back !== undefined || bought) history.replaceState(null, '', location.pathname);
  if (!signedIn()) return ask(back === false);
  await load();
  if (!bought || !known) return;
  tell(document.querySelector('.toast'), 'Checking your payment.');
  const { me, text } = await paidNow();
  if (!document.querySelector('.app')) return;
  if (me) { known.me = me; draw(); }
  tell(document.querySelector('.toast'), text);
})();
