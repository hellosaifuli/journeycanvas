/* The team: who is in it, inviting, joining, and going from one team to another. */
import { api, el, gate, note, says, signOut, svg } from '/connect/auth.js';
import { DOTS, box, copier, day, doing, icon, item, menu, pop, tell } from './parts.js';

const UPDOWN = icon('<path d="M8 9.500l4-4 4 4M8 14.500l4 4 4-4"/>');
const TICK = icon('<path d="M5 12.500l4.500 4.500L19 7.500"/>');
const post = (path, body) => api(path, { method: 'POST', body });

/* ---------- One of several teams ---------- */

/* Storybooks go along with the person, so that is said each time. */
export function switcher(teams, load) {
  const here = teams.find(t => t.here) ?? teams[0];
  return menu(`${here.name}, switch team`, [el('b', {}, here.name), svg(UPDOWN)], 'pick', ...teams.map(t => {
    const b = item(t.name, doing(async () => {
      if (t.here) return;
      // Somebody who was taken out meanwhile sees the teams that are left.
      try { await post('/teams/pick', { team: t.id }); } catch (e) { if (e.code !== 'not_found') throw e; await load('.pick'); return tell(e.message); }
      await load('.pick');
      tell(`Your Storybooks now work in ${t.name} too.`);
    }));
    if (t.here) { b.setAttribute('aria-current', 'true'); b.append(svg(TICK)); }
    return b;
  }));
}

/* ---------- The view ---------- */

const PEOPLE = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 170" aria-hidden="true"><path d="M70 92h180" stroke="#ffc933" stroke-width="7"/>${[[70, '#ff6fae'], [160, '#3d8bff'], [250, '#1fae74']].map(([x, c]) => `<circle cx="${x}" cy="92" r="38" fill="#fff"/><circle cx="${x}" cy="81" r="11" fill="${c}"/><path d="M${x - 19} 112a19 14 0 0 1 38 0z" fill="${c}"/>`).join('')}</svg>`);

export function teamView(known, soon, draw, load) {
  const { me, members, invites } = known, { team } = me, owner = team.role === 'owner', alone = members.length < 2 && !invites.length;

  const rename = () => box({
    title: 'Rename the team', label: 'Name', yes: 'Rename',
    field: el('input', { type: 'text', name: 'team', required: true, maxlength: '120', autocomplete: 'off', value: team.name }),
    act: async name => { await post('/team/name', { name }); return async () => { await load('.rename'); tell('The team has a new name.'); }; },
  });
  /* The server tells the link only this once. */
  const invite = doing(async () => {
    const { url } = await post('/team/invite');
    const d = pop(el('h2', { id: 'box-title' }, 'Invite one person'), el('p', {}, 'Only one person can use this link, in the next 7 days. Copy it now, because it won’t show again.'),
      copier(url, 'Copy the invitation link'), el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Done')));
    d.addEventListener('close', () => void load('.invite'));
  });
  const button = () => el('button', { type: 'button', class: 'btn invite', onclick: invite }, 'Invite');

  const person = m => {
    const meta = [m.role === 'owner' && 'Owner', m.you && 'You'].filter(Boolean).join(', ');
    return el('li', { class: 'strand' },
      el('div', { class: 'what' }, el('b', { class: 'name', title: m.name }, m.name), meta && el('p', { class: 'meta' }, el('span', {}, meta))),
      el('div', { class: 'acts' },
        m.you && !owner && el('button', { type: 'button', class: 'small quiet', onclick: () => box({
          title: `Leave ${team.name}?`, text: 'Your Storybooks are signed out of this team. The links you made stay here. To come back, you need a new invitation.', yes: 'Leave', bad: true,
          act: async () => { await post('/team/remove', { id: m.id }); return async () => { await load(true); tell(`You left ${team.name}.`); }; },
        }) }, 'Leave'),
        owner && !m.you && menu(`More for ${m.name}`, [svg(DOTS)], 'dots', item('Remove', () => box({
          title: `Remove ${m.name}?`, text: 'Their Storybooks are signed out of the team. The links they made stay.', yes: 'Remove', bad: true,
          act: async () => { await post('/team/remove', { id: m.id }); return () => { known.members = members.filter(x => x !== m); draw(true); tell(`${m.name} is removed.`); }; },
        }), true))));
  };
  const waiting = i => el('li', { class: 'strand' },
    el('div', { class: 'what' }, el('b', { class: 'name' }, `Invitation from ${day(i.createdAt)}`), el('p', { class: 'meta' }, el('span', {}, `Works until ${day(i.until)}`))),
    el('div', { class: 'acts' }, el('button', { type: 'button', class: 'small quiet', 'aria-label': `Cancel the invitation from ${day(i.createdAt)}`, onclick: doing(async () => {
      // One that isn't there was used or ran out. The list says which, because somebody new is in it or not.
      try { await post('/team/uninvite', { id: i.id }); } catch (e) { if (e.code !== 'not_found') throw e; await load(true); return tell(e.message); }
      known.invites = invites.filter(x => x !== i);
      draw(true);
      tell('The invitation is cancelled.');
    }) }, 'Cancel')));

  // A plan that ended isn't new, so nothing is coming.
  const coming = soon && !team.until, plan = coming ? 'The Team plan will add teammates, passwords and versions, with 10 projects online for a year.' : 'Inviting teammates is part of the Team plan, with passwords, versions and 10 projects online for a year.';
  return [
    el('div', { class: 'top' }, el('h1', { tabindex: '-1' }, team.name), owner && el('button', { type: 'button', class: 'text rename', onclick: rename }, 'Rename'), owner && team.paid && !alone && button()),
    alone ? el('div', { class: 'none' }, PEOPLE.cloneNode(true), el('h2', {}, 'It’s just you here'),
      el('p', {}, team.paid ? 'Invite a teammate, and you share the same links and comments.' : plan), team.paid ? owner && button() : coming && el('span', { class: 'tag' }, 'Coming soon'))
      : el('ul', { class: 'strands', role: 'list' }, ...members.map(person)),
    !alone && invites.length > 0 && el('h2', { class: 'part' }, 'Waiting to join'),
    !alone && invites.length > 0 && el('ul', { class: 'strands', role: 'list' }, ...invites.map(waiting)),
    !alone && owner && !team.paid && el('p', { class: 'hint' }, plan, coming && ' Coming soon.'),
  ].filter(Boolean);
}

/* ---------- Joining ---------- */

/* The secret of an invitation waits in the tab while the person signs in. It leaves the address, and the browser's history, before anything else happens. */
const KEPT = 'journey-canvas/join';
export const invited = () => { try { return sessionStorage.getItem(KEPT); } catch { return null; } };
const drop = () => { try { sessionStorage.removeItem(KEPT); } catch { /* private window */ } };
export function catchInvite() {
  const secret = /^#join=(.*)$/.exec(location.hash)?.[1];
  if (secret == null) return false;
  history.replaceState(null, '', location.pathname);
  // Something that isn't one is kept too, so that the person hears that it doesn't work.
  try { sessionStorage.setItem(KEPT, secret.slice(0, 200) || '?'); } catch { /* private window */ }
  return true;
}

function gone(load) {
  drop();
  gate('cut', 'This invitation doesn’t work any more', says('Ask for a new one.'), el('p', {}, 'Each one is for one person, and for 7 days.'), el('button', { type: 'button', class: 'btn', onclick: () => void load(true) }, 'Go to your account'));
}

export async function invitation(load, ask) {
  const invite = invited();
  const join = async () => { const { team } = await post('/invite/join', { invite }); drop(); await load(true); return team.name; };
  let info, me;
  try {
    [info, me] = await Promise.all([post('/invite/info', { invite }), api('/me')]);
    // For somebody who is in the team already, this only goes there. The invitation stays for somebody else.
    if (info.member) { tell(`You’re in ${await join()} already.`); return; }
  } catch (e) { if (e.code === 'invite_gone') return gone(load); throw e; }

  const said = note();
  let busy = false;
  const yes = el('button', { type: 'button', class: 'with', onclick: async () => {
    if (busy) return;
    busy = true;
    yes.setAttribute('aria-disabled', 'true');
    said.textContent = '';
    try { tell(`You’re in ${await join()} now.`); } catch (e) {
      busy = false;
      yes.removeAttribute('aria-disabled');
      if (e.code === 'invite_gone') gone(load); else if (e.code === 'signed_out') ask(); else said.textContent = e.message;
    }
  } }, 'Join');
  gate('in', `${info.by} invites you to ${info.team}`, el('div', { class: 'block' }, yes),
    el('p', {}, 'You share links and comments there. From then on, your Storybooks work in that team. You can switch back any time.'),
    said, el('button', { type: 'button', class: 'text', onclick: () => { drop(); void load(true); } }, 'Not now'),
    el('p', { class: 'fine' }, `You’re signed in as ${me.user.name}. `, el('button', { type: 'button', class: 'text', onclick: async () => { await signOut(); ask(); } }, 'Use another account')));
}
