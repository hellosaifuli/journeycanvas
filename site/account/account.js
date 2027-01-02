/* The account: the links that a team made, the team, and how to start. */
import { MARK, api, bar, comeBack, door, el, gate, says, show, signOut, signedIn, svg } from '/connect/auth.js';
import { paidNow, paying, plan } from './plan.js';
import { DOTS, box, copier, day, doing, icon, item, many, menu, tell } from './parts.js';
import { catchInvite, invitation, invited, switcher, teamView } from './team.js';

/* Links with a password aren't in the released addon yet. Make this false together with RELEASED in src/share/api.ts. */
const SOON = true;
/* A team that can buy, or did, has all of it already. */
const soonFor = ({ paid, buy }) => SOON && !paid && !buy;

const LINK = icon('<path d="M10 14a4 4 0 0 0 5.700 0l3.300-3.300a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0L5 13.300A4 4 0 0 0 10.700 19l1.300-1.300"/>');
const TEAM = icon('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 19.500c.6-3.600 3.200-5.500 6.500-5.500s5.900 1.900 6.500 5.500M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c1.900.8 3.100 2.500 3.500 5"/>');
const START = icon('<rect x="2.500" y="3" width="7.500" height="7.500" rx="2"/><rect x="14" y="13.500" width="7.500" height="7.500" rx="2"/><path d="M10 6.750h4.500a3 3 0 0 1 3 3v3.750"/>');
const PLAY = icon('<path d="M7 4.500l12 7.500-12 7.500z"/>');
const BOOK = icon('<path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.500v14"/>');

const ask = wrong => (invited()
  ? door('You’re invited to a team', 'Sign in to see who invited you, then join.', wrong)
  : door('See your Storybook screens as one journey', SOON ? 'Journey Canvas joins them into user journeys. Your account will keep the links you send to clients. Those are coming soon.' : 'Journey Canvas joins them into user journeys. Sign in to send those to clients as links.', wrong,
    el('p', { class: 'fine' }, 'The addon is free and needs no account. ', el('a', { href: '/#demo' }, 'Try the demo'))));
const failed = e => (e.code === 'signed_out' ? ask() : gate('cut', 'Your account can’t load', says(e.message), el('button', { type: 'button', class: 'btn', onclick: () => void load(true) }, 'Try again')));
addEventListener('signed-out', () => ask());

/* ---------- Links ---------- */

/* An approval belongs to the version it was given for. The newest one comes first. */
function approved({ approvals, version }) {
  const now = [...new Set(approvals.filter(a => a.version === version).map(a => a.name))];
  if (now.length) return `Approved by ${now[0]}${now.length > 1 ? ` and ${now.length - 1} more` : ''}`;
  return approvals.length ? `Changed since ${approvals[0].name} approved` : '';
}

/* A teammate goes in with a key of their own in place of the password. It waits in this tab, where /s looks for it. */
const enter = (s, hash = '') => doing(async () => {
  const { guest } = await api(`/shares/${encodeURIComponent(s.id)}/enter`, { method: 'POST' });
  sessionStorage.setItem(`journey-canvas/guest/${s.id}`, guest);
  location.assign(`/s/${encodeURIComponent(s.id)}${hash}`);
});

const password = s => box({
  ...(s.password ? { title: 'Change the password', text: `Everybody who has the link to ${s.name} must type the new one.`, label: 'New password', yes: 'Change password' }
    : { title: 'Add a password', text: `Everybody who has the link to ${s.name} must type it.`, label: 'Password', yes: 'Add password' }),
  field: el('input', { type: 'text', name: 'password', required: true, minlength: '8', maxlength: '200', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'At least 8 characters' }),
  act: async word => {
    await api(`/shares/${encodeURIComponent(s.id)}/password`, { method: 'POST', body: { password: word } });
    return () => { const had = s.password; s.password = true; if (!had) draw(`[data-id="${CSS.escape(s.id)}"] .dots`); tell(had ? `The password of ${s.name} is changed.` : `${s.name} has a password now.`); };
  },
});

function row(s, paid) {
  const link = `${location.origin}/s/${encodeURIComponent(s.id)}`, word = el('span', {}, 'Copy link'), yes = approved(s);
  let back;
  return el('li', { class: 'strand', 'data-id': s.id },
    el('div', { class: 'what' },
      s.online ? el('a', { class: 'name', href: link, target: '_blank', rel: 'noopener', title: s.name }, s.name) : el('b', { class: 'name', title: s.name }, s.name),
      el('p', { class: 'meta' },
        !s.online && el('b', {}, 'Offline'), s.comments > 0 && el('b', {}, many(s.comments, 'comment')), yes && el('b', { title: yes }, yes),
        el('span', { class: 'size' }, many(s.screens, 'screen')), el('span', {}, many(s.views, 'view')), el('span', {}, `Updated ${day(s.updatedAt)}`),
        // A paid link stays as long as the plan does, and that is said in the side bar.
        !paid && s.online && s.until && el('span', {}, `Online until ${day(s.until)}`))),
    el('div', { class: 'acts' },
      s.online && el('button', { type: 'button', class: 'small', 'aria-label': `Copy link to ${s.name}`, onclick: async () => {
        try { await navigator.clipboard.writeText(link); word.textContent = 'Copied'; tell(`The link to ${s.name} is copied.`); } catch { word.textContent = 'Can’t copy'; tell('Your browser didn’t allow copying.'); }
        clearTimeout(back);
        back = setTimeout(() => { word.textContent = 'Copy link'; }, 2000);
      } }, word),
      menu(`More for ${s.name}`, [svg(DOTS)], 'dots',
        s.online && item('Open', enter(s)), s.online && paid && item('Versions', enter(s, '#versions')),
        paid && item(s.password ? 'Change password' : 'Add a password', () => password(s)),
        item('Delete', () => box({
          title: `Delete ${s.name}?`, text: 'The link stops working. The journey in your Storybook stays.', yes: 'Delete', bad: true,
          act: async () => { await api(`/shares/${encodeURIComponent(s.id)}`, { method: 'DELETE' }); return () => { known.shares = known.shares.filter(x => x !== s); draw(true); tell(`${s.name} is deleted.`); }; },
        }), true))));
}

const noLinks = team => el('div', { class: 'none' }, (team.paid ? SEND : FREE).cloneNode(true), el('h2', {}, 'No links yet'),
  el('p', {}, team.paid ? 'Share a journey from your Storybook, and its link shows up here.'
    : soonFor(team) ? 'Links for clients are coming soon. The free plan will have one at a time, for 30 days, without a password.'
      : 'Share a journey from your Storybook. The free plan has one link at a time, for 30 days, without a password.'),
  el('a', { class: 'btn', href: '#start' }, 'See how to start'));

/* ---------- Before the first link ---------- */

const picture = inside => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 170" aria-hidden="true">${inside}</svg>`);
const screen = (x, y, c, more = '') => `<rect x="${x}" y="${y}" width="58" height="92" rx="9" fill="#fff"/><rect x="${x + 9}" y="${y + 11}" width="40" height="28" rx="5" fill="${c}"/><path d="M${x + 11} ${y + 51}h34M${x + 11} ${y + 61}h22" stroke="#cdeedd" stroke-width="5" stroke-linecap="round"/>${more || `<rect x="${x + 9}" y="${y + 71}" width="40" height="11" rx="5.500" fill="#0d3b33"/>`}`;
const ADD = picture('<rect x="54" y="32" width="212" height="106" rx="14" fill="#fff"/><path d="M76 58l11 9-11 9" fill="none" stroke="#ff6fae" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M102 67h92" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><path d="M76 94h70M76 113h112" stroke="#cdeedd" stroke-width="7" stroke-linecap="round"/><circle cx="226" cy="113" r="13" fill="#1fae74"/><path d="M220 113.500l4.500 4.500 8-9" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>');
const JOIN = picture(`<path d="M80 72h55M185 92h55" stroke="#ffc933" stroke-width="7"/>${screen(32, 34, '#ff6fae')}${screen(131, 46, '#3d8bff')}${screen(230, 34, '#1fae74')}`);
const SEND = picture('<rect x="38" y="36" width="244" height="46" rx="14" fill="#fff"/><path d="M62 59h112" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><path d="M196 59h34" stroke="#cdeedd" stroke-width="7" stroke-linecap="round"/><rect x="38" y="92" width="244" height="46" rx="14" fill="#ffc933"/><g fill="#0d3b33"><circle cx="66" cy="115" r="5"/><circle cx="84" cy="115" r="5"/><circle cx="102" cy="115" r="5"/><circle cx="120" cy="115" r="5"/><circle cx="138" cy="115" r="5"/><circle cx="156" cy="115" r="5"/><rect x="240" y="111" width="22" height="16" rx="4"/></g><path d="M245 111v-4a6 6 0 0 1 12 0v4" fill="none" stroke="#0d3b33" stroke-width="3.500"/>');

const step = (drawing, title, ...more) => el('li', {}, el('div', { class: 'pic' }, drawing), el('h2', {}, title), ...more);
/* A free link has no password, so there people only say what they think. */
const FREE = picture('<rect x="38" y="36" width="244" height="46" rx="14" fill="#fff"/><path d="M62 59h112" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><path d="M196 59h34" stroke="#cdeedd" stroke-width="7" stroke-linecap="round"/><rect x="38" y="92" width="244" height="46" rx="14" fill="#ffc933"/><path d="M62 115h92" stroke="#0d3b33" stroke-width="7" stroke-linecap="round"/><circle cx="253" cy="115" r="13" fill="#1fae74"/><path d="M247 115.500l4.500 4.500 8-9" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>');
const steps = team => el('ol', { class: 'start', role: 'list' },
  step(ADD, 'Add the free addon', el('p', {}, 'Run this in your Storybook project.'), copier('npx storybook add storybook-addon-journey-canvas')),
  step(JOIN, 'Join your screens', el('p', {}, 'Start Storybook, press Journeys and put your screens in order.'), el('a', { href: '/#demo' }, 'Try it in the demo')),
  step(team.paid ? SEND : FREE, 'Send it to a client', el('p', {}, soonFor(team) ? 'They open one link, and comment or approve there.' : 'Press Share. Your link shows up here, ready to send.'), soonFor(team) && el('span', { class: 'tag' }, 'Coming soon')));

/* For a lost laptop, or a code that somebody was talked into. */
const apart = () => box({
  title: 'Disconnect Storybook?', text: 'This signs you out of every Storybook, on every computer. Your links stay.', yes: 'Disconnect', bad: true,
  act: async () => { await api('/disconnect', { method: 'POST' }); return () => tell('Every Storybook is disconnected.'); },
});

/* ---------- The page ---------- */

const first = name => [...name.trim()][0]?.toUpperCase() ?? '';
const tab = (href, drawing, text, here) => el('a', { href, 'aria-current': here && 'page' }, svg(drawing), text);

function side({ me, teams }, here) {
  return el('header', { class: 'side' },
    el('a', { class: 'logo', href: '/' }, svg(MARK), 'Journey Canvas'),
    el('nav', { 'aria-label': 'Account' },
      tab('#links', LINK, 'Links', here === 'links'), tab('#team', TEAM, 'Team', here === 'team'), tab('#start', START, 'Get started', here === 'start'),
      tab('/#demo', PLAY, 'Demo'), tab('https://github.com/hellosaifuli/journeycanvas#readme', BOOK, 'Guide')),
    plan(me, { name: teams.length > 1 && switcher(teams, load), soon: SOON, signedOut: ask }),
    menu(`Account of ${me.user.name}`, [el('i', { 'aria-hidden': 'true' }, first(me.user.name)), el('span', {}, me.user.name)], 'me',
      item('Disconnect Storybook', apart), item('Sign out', async () => { await signOut(); ask(); })));
}

let known;
/* `to` says where the keyboard goes: true for the title, or a selector. Without it nothing moves. */
function draw(to) {
  const { me, shares } = known, want = location.hash.slice(1);
  const here = want === 'team' || want === 'start' ? want : want !== 'links' && !shares.length ? 'start' : 'links';
  const title = here === 'team' ? 'Team' : here === 'start' ? (shares.length ? 'Get started' : 'Make your first journey') : 'Links';
  document.title = `${title}, Journey Canvas`;
  show(el('div', { class: 'app' }, side(known, here), el('main', { class: 'work' },
    ...(here === 'team' ? teamView(known, soonFor(me.team), draw, load) : [
      el('h1', { tabindex: '-1' }, title),
      here === 'links' && me.team.until && shares.length > 0 && shares.every(s => !s.online) && el('p', { class: 'over' }, 'Your links are offline.'),
      here === 'start' ? steps(me.team) : shares.length ? el('ul', { class: 'strands', role: 'list' }, ...shares.map(s => row(s, me.team.paid))) : noLinks(me.team),
    ]))));
  if (to) (to !== true && document.querySelector(to) || document.querySelector('h1')).focus();
}
addEventListener('hashchange', () => {
  // An invitation that is opened in a tab where the account already is.
  if (catchInvite()) { document.querySelector('dialog')?.close(); if (signedIn()) void load(true); else ask(); } else if (known && document.querySelector('.app')) draw(true);
});

async function load(to) {
  try {
    if (invited()) return await invitation(load, ask);
    const [me, { shares }, { teams }, { members, invites }] = await Promise.all([api('/me'), api('/shares'), api('/teams'), api('/team')]);
    known = { me, shares, teams, members, invites };
    draw(to);
  } catch (e) { failed(e); }
}

(async () => {
  catchInvite();
  show(bar());
  const bought = paying();
  const back = await comeBack().catch(() => false);
  if (back !== undefined || bought) history.replaceState(null, '', location.pathname);
  if (!signedIn()) return ask(back === false);
  await load();
  if (!bought || !known) return;
  tell('Checking your payment.');
  const { me, text } = await paidNow();
  if (!document.querySelector('.app')) return;
  // Everything again and not only the plan, because links that were offline are back.
  if (me) await load(document.activeElement !== document.body);
  tell(text);
})();
