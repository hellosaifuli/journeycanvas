/** Stands in for the addon's src/share/client.ts: plays links with a password in memory. It never sends anything and copies no screens. */
import type { Account, SharedLink } from 'addon/share/api';
import type { Asking, ToShare } from 'addon/share/client';

let paid = true, inside = false, links: SharedLink[] = [], made = 0;
const account = (): Account => ({ user: { name: 'You' }, team: { name: 'EventBookings', paid } });
/** An address that nobody can own. */
const urlOf = (id: string) => `https://journeycanvas.example.com/s/${id}`;

export class Refused extends Error { constructor(public error: string, message: string) { super(message); } }

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((done, failed) => {
  const t = setTimeout(done, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); failed(new Refused('cancelled', '')); });
});

export const signedIn = () => inside;
/** Nobody comments on a link that isn't there. */
const none = async () => ({ version: 1, updatedAt: '', comments: [], removed: [], approvals: [] });
export const sync = none, turn = none, watch = (_tell: () => void) => () => {};
/** Nobody has to confirm the code here, and no tab opens. */
export async function signIn({ onCode, signal }: { onCode: (a: Asking) => void; signal?: AbortSignal }): Promise<Account> {
  await wait(300, signal);
  onCode({ code: 'DEMO-CODE' });
  await wait(2600, signal);
  inside = true;
  return account();
}
export async function signOut() { inside = false; }
/** As it was at the start: signed out and without links, or signed in with the links that are given. */
export interface Shared { paid?: boolean; links?: Partial<SharedLink>[] }
export function reset(to: Shared = {}) {
  const now = new Date().toISOString();
  paid = to.paid ?? true; inside = !!to.links;
  links = (to.links ?? []).map((l, i) => ({ id: `sample-${i}`, url: urlOf(`sample-${i}`), project: 'sample-project-id', name: '', slug: '', screens: 0, bytes: 0, views: 0, createdAt: now, updatedAt: now, online: true, version: 1, password: paid, ...l }));
}
export const me = async (_signal?: AbortSignal) => account();
export const shares = async (_signal?: AbortSignal) => links;
export const setPassword = (_id: string, _password: string, signal?: AbortSignal) => wait(300, signal);
export async function remove(id: string, signal?: AbortSignal) { await wait(300, signal); links = links.filter((l) => l.id !== id); }

export async function publish({ project, slug, journey, onProgress, signal }: ToShare, to: { password?: string } | SharedLink): Promise<SharedLink> {
  const of = new Set(journey.screens.map((s) => s.story).filter(Boolean)).size;
  for (let done = 0; done <= of; done++) { onProgress({ done, of }); await wait(220, signal); }
  onProgress({});
  await wait(500, signal);
  const now = new Date().toISOString(), old = 'id' in to ? to : undefined, id = old?.id ?? `sample-${++made}`, password = !old && !!(to as { password?: string }).password;
  const link: SharedLink = {
    id, url: urlOf(id), project: old?.project ?? await project(), name: journey.name, slug, screens: of, bytes: 0, views: old?.views ?? 0, createdAt: old?.createdAt ?? now, updatedAt: now,
    online: true, version: (old?.version ?? 0) + 1, password: old ? old.password : password, until: old ? old.until : password ? null : new Date(Date.now() + 30 * 86_400_000).toISOString(),
  };
  links = [link, ...links.filter((l) => l.id !== id)];
  return link;
}

const WORDS = ['maple', 'otter', 'brass', 'lake', 'coral', 'piano', 'cedar', 'comet', 'mango', 'river', 'tulip', 'panda', 'olive', 'cloud', 'amber', 'finch'];
export const suggest = () => { const [a, b, c, d, n] = crypto.getRandomValues(new Uint8Array(5)); return [...[a, b, c, d].map((x) => WORDS[x % 16]), 10 + (n % 90)].join('-'); };
