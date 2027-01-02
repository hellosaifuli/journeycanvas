/* Signing in with GitHub or Google through Supabase Auth, for /connect and /account.
   It is the PKCE flow of their docs, written out: a secret stays in this tab, and only its hash goes along to the sign-in page. */
const AUTH = 'https://wobuklmwuoxwewnruevo.supabase.co/auth/v1';
const KEY = 'sb_publishable_iffYpJqDzgnhe5JSlmyX0g_-qOs38ra'; // public by design

/* Kept in the tab and not for longer. /s shows pages that other people made, and it has the same address as this one. */
const SESSION = 'journey-canvas/session', VERIFIER = 'journey-canvas/verifier';
const read = k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

const base64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function signIn(provider) {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  write(VERIFIER, verifier);
  // Without anything after the path, so it can be on Supabase's list of allowed addresses as it is.
  location.assign(`${AUTH}/authorize?${new URLSearchParams({ provider, redirect_to: location.origin + location.pathname.replace(/\/$/, ''), code_challenge: challenge, code_challenge_method: 's256' })}`);
}

async function token(grant, body) {
  const r = await fetch(`${AUTH}/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) return null;
  const { access_token, refresh_token, expires_in } = await r.json();
  if (!access_token) return null;
  write(SESSION, { access: access_token, refresh: refresh_token, until: Date.now() + expires_in * 1000 });
  return access_token;
}

/* Back from GitHub or Google. True when that worked, false when it didn't, undefined when nobody was signing in. */
export async function comeBack() {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const verifier = read(VERIFIER);
  if (!verifier) return undefined;
  if (q.get('error') || h.get('error')) { write(VERIFIER); return false; }
  // The code of the Storybook has the same name in the address, but it looks different.
  const code = q.get('code');
  if (!code || CODE.test(code)) return undefined;
  write(VERIFIER);
  return !!await token('pkce', { auth_code: code, code_verifier: verifier });
}
export const CODE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export const signedIn = () => !!read(SESSION);

export async function signOut() {
  const s = read(SESSION);
  write(SESSION);
  if (s) await fetch(`${AUTH}/logout?scope=local`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${s.access}` } }).catch(() => {});
}

export class Trouble extends Error { constructor(code, message) { super(message); this.code = code; } }
/* Several calls can find out at once that the sign-in ran out. They wait for one new one, because each works only once. */
let renewing;
async function renew(old) {
  const s = read(SESSION);
  if (s && s.access !== old.access) return s.access;
  return renewing ??= (async () => (old.refresh && await token('refresh_token', { refresh_token: old.refresh })) || null)().finally(() => { renewing = undefined; });
}

/* Asks the server as the person who is signed in. A Trouble with the code signed_out means: sign in again. */
export async function api(path, { method = 'GET', body } = {}) {
  let s = read(SESSION);
  if (!s) throw new Trouble('signed_out');
  try {
    const ask = access => fetch(`/api${path}`, { method, headers: { Authorization: `Bearer ${access}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    const fresh = s.until - Date.now() < 30e3;
    let access = fresh ? await renew(s) : s.access, r = access && await ask(access);
    if (r?.status === 401 && !fresh) { access = await renew(s); r = access && await ask(access); }
    if (!r || r.status === 401) { write(SESSION); throw new Trouble('signed_out'); }
    const said = await r.json().catch(() => ({}));
    if (!r.ok) throw new Trouble(said.error || 'down', said.message || 'This isn’t working right now. Try again in a minute.');
    return said;
  } catch (e) {
    throw e instanceof Trouble ? e : new Trouble('offline', 'You’re offline. Check your connection, then try again.');
  }
}

/* ---------- Drawing ---------- */

/* Makes an element. Text always goes in as text, so a name can't bring its own HTML. */
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
}
export const svg = text => new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
export const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0d3b33"/><g fill="none" stroke-width="4"><path d="M4 9h10a7 7 0 0 1 7 7v12" stroke="#ff6fae"/><path d="M4 13h10a3 3 0 0 1 3 3v12" stroke="#ffc933"/><path d="M4 5h10a11 11 0 0 1 11 11v12" stroke="#3d8bff"/></g></svg>';
const GITHUB = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.580 0 0 3.580 0 8c0 3.540 2.290 6.530 5.470 7.590.4.070.55-.17.55-.38 0-.19-.01-.82-.01-1.490-2.010.37-2.530-.49-2.690-.94-.09-.23-.48-.94-.82-1.130-.28-.15-.68-.52-.01-.53.63-.01 1.080.58 1.230.82.72 1.210 1.870.87 2.330.66.07-.52.28-.87.51-1.070-1.780-.2-3.640-.89-3.640-3.950 0-.87.31-1.590.82-2.150-.08-.2-.36-1.020.08-2.120 0 0 .67-.21 2.200.82.64-.18 1.320-.27 2-.27s1.360.09 2 .27c1.530-1.040 2.200-.82 2.200-.82.44 1.100.16 1.920.08 2.120.51.56.82 1.270.82 2.150 0 3.070-1.870 3.750-3.650 3.950.29.25.54.73.54 1.480 0 1.070-.01 1.930-.01 2.200 0 .21.15.46.55.38A8.010 8.010 0 0 0 16 8c0-4.420-3.580-8-8-8z"/></svg>';

const root = document.getElementById('root');
export function show(...kids) { root.replaceChildren(...kids.filter(Boolean)); }
export const bar = (...kids) => el('header', { class: 'bar' }, el('a', { class: 'logo', href: '/' }, svg(MARK), 'Journey Canvas'), ...kids);
/* One thing to do: a title, the green block that the line runs into, and what goes under it. */
export function gate(line, title, block, ...under) {
  const h = el('h1', { tabindex: '-1' }, title), had = root.childElementCount;
  show(bar(), el('main', { class: 'gate', 'data-line': line }, h, block, ...under));
  // What was there is gone, so a screen reader goes on from the new title.
  if (had) h.focus();
}
export const says = text => el('p', { class: 'block end' }, text);
/* Only the ones that are switched on in Supabase. Google's button comes back once it is on there too. */
const DOORS = [['github', 'GitHub', GITHUB]];
export const doors = () => el('div', { class: 'block' }, ...DOORS.map(([id, name, icon]) => el('button', { type: 'button', class: 'with', onclick: () => signIn(id) }, svg(icon), `Sign in with ${name}`)));
/* Signing in: what this is and why to do it, the button, and beside it a real journey that the line runs into. */
export function door(title, why, wrong, ...under) {
  const h = el('h1', { tabindex: '-1' }, title), had = root.childElementCount;
  show(el('main', { class: 'door' },
    el('div', { class: 'in' }, bar(), el('div', { class: 'ask' }, h, el('p', { class: 'why' }, why), doors(), wrong && note('Signing in didn’t work. Try again.'), ...under)),
    el('div', { class: 'show' }, el('img', { src: '/account/journey.webp', width: 1200, height: 945, alt: 'A journey in Journey Canvas: the screens of a snack shop, from the snack to the payment, joined by lines. One screen isn’t built yet.' }))));
  if (had) h.focus();
}
export const note = text => el('p', { class: 'note', role: 'alert' }, text ?? '');
