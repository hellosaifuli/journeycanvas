/** Gets the file behind a link. Until the password is right, the server doesn't say anything about it. */
import type { Failure, Viewed } from 'addon/share/api';
import type { Bundle } from 'addon/share/bundle';
import { unpack } from 'addon/share/pack';

export type Why = 'wrong' | 'again' | 'many' | 'gone' | 'offline' | 'damaged' | 'down';
export class Trouble extends Error { constructor(public why: Why) { super(why); } }

export const id = /^\/s\/([\w-]{1,64})\/?$/.exec(location.pathname)?.[1];
const KEY = `journey-canvas/pass/${id}`;

/** In this tab only, so a reload doesn't ask again. The password itself isn't kept. */
export const pass = {
  get: () => { try { return sessionStorage.getItem(KEY) ?? undefined; } catch { return undefined; } },
  set: (to?: string) => { try { if (to) sessionStorage.setItem(KEY, to); else sessionStorage.removeItem(KEY); } catch { /* private window */ } },
};

const get = (...of: Parameters<typeof window.fetch>) => window.fetch(...of).catch(() => { throw new Trouble('offline'); });

export async function view(by: { password: string } | { pass: string }, again = true): Promise<Bundle> {
  if (!id) throw new Trouble('gone');
  const r = await get(`/api/view/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(by) });
  if (!r.ok) {
    const { error } = await r.json().catch(() => ({})) as Partial<Failure>;
    if (r.status === 401) { pass.set(); throw new Trouble('password' in by ? 'wrong' : 'again'); }
    throw new Trouble(r.status === 429 ? 'many' : error === 'gone' ? 'gone' : 'down');
  }
  const seen = await r.json().catch(() => { throw new Trouble('down'); }) as Viewed;
  pass.set(seen.pass);
  const file = await get(seen.file, { credentials: 'omit' });
  // The address of the file works for a minute, and a team can put up a new copy in between. So ask once more.
  if (!file.ok) { if (again) return view({ pass: seen.pass }, false); throw new Trouble('down'); }
  const bytes = await file.blob().catch(() => { throw new Trouble('offline'); });
  try { return await unpack(bytes); } catch { throw new Trouble('damaged'); }
}
