/* What the views of the account are made of. */
import { el, note } from '/connect/auth.js';

export const icon = inside => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round">${inside}</g></svg>`;
export const DOTS = icon('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>');

export const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
export const full = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/* Without the year when it's this year. */
export const day = at => full(at).replace(` ${new Date().getFullYear()}`, '');

/* Says what happened, for a moment. It stays when the page is drawn again, so that a screen reader hears it, and the text is a new element each time, so that it shows again. */
const status = el('p', { class: 'toast', role: 'status' });
document.body.append(status);
export const tell = text => status.replaceChildren(el('span', {}, text));

/* Any part can find out that the sign-in is over. account.js listens, and asks for it again. */
const over = () => dispatchEvent(new Event('signed-out'));

/* For a button that does something at once: one press at a time, and it says why when that fails. */
export function doing(act) {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try { await act(); } catch (e) { if (e.code === 'signed_out') over(); else tell(e.message); }
    busy = false;
  };
}

export function pop(...kids) {
  const d = el('dialog', { 'aria-labelledby': 'box-title', onclose: () => d.remove() }, ...kids);
  document.body.append(d);
  d.showModal();
  return d;
}

/* A box with one question. `act` does it and gives back what to do once the box is closed, and the box stays open with the reason when that fails. */
export function box({ title, text, label, field, yes, bad, act }) {
  const said = note();
  let busy = false;
  const go = el('button', { type: 'submit', class: bad ? 'btn bad' : 'btn' }, yes);
  const d = pop(el('form', { onsubmit: async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    said.textContent = '';
    go.setAttribute('aria-disabled', 'true');
    try { const then = await act(field?.value); d.close(); await then(); } catch (err) { if (err.code === 'signed_out') { d.close(); over(); } else said.textContent = err.message; }
    busy = false;
    go.removeAttribute('aria-disabled');
  } }, el('h2', { id: 'box-title' }, title), text && el('p', {}, text), field && el('label', {}, label, field), said, el('div', { class: 'acts' }, go, el('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Cancel'))));
  if (field) { field.focus(); field.select(); } else d.querySelector('.quiet').focus();
}

/* A button that opens a few more. Only one is open at a time. */
export function menu(name, face, className, ...items) {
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
export const item = (text, onclick, bad) => el('button', { type: 'button', class: bad && 'bad', onclick }, text);

/* Shows some text and copies it when it's pressed. When the browser doesn't allow that, the text is selected. */
export function copier(text, name) {
  const word = el('span', { role: 'status' }, 'Copy'), code = el('code', {}, text);
  let back;
  return el('button', { type: 'button', class: 'cmd', 'aria-label': name, onclick: async () => {
    try { await navigator.clipboard.writeText(text); word.textContent = 'Copied'; } catch { getSelection().selectAllChildren(code); word.textContent = 'Selected'; }
    clearTimeout(back);
    back = setTimeout(() => { word.textContent = 'Copy'; }, 2000);
  } }, code, word);
}
