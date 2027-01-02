/** The answers of the server that keeps links with a password. See docs/hosted-links.md. */
export const SERVICE = 'https://journeycanvas.hellosaiful.com';
/** Links with a password aren't released yet, so the Share box only says they are coming. Make this true to release them, together with SOON in site/account/account.js. The tests name their own server, which shows them too. */
export const RELEASED = false;
export const isOpen = () => RELEASED || !!(globalThis as any).JOURNEY_CANVAS_SERVICE;

export interface Team { id?: string; name: string; /** Missing in an older answer. */ role?: 'owner' | 'member'; paid: boolean; until?: string | null }
export interface Account { user: { name: string }; team: Team }
export interface Started { device: string; code: string; url: string; expiresIn: number; every: number }
export type Polled = { status: 'waiting' } | ({ status: 'done'; token: string } & Account);
export interface SharedLink { id: string; url: string; project: string; name: string; slug: string; screens: number; bytes: number; views: number; createdAt: string; updatedAt: string; password?: boolean; online?: boolean; until?: string | null; version?: number; /** How many are open. */ comments?: number; approvals?: { name: string; team: boolean; version: number; at: string }[] }
export interface Viewed { name: string; file: string; pass?: string; version: number; feedback: Feedback; me: Me | null; history: boolean }
export interface Me { name: string; team: boolean }
/** What clients and teammates said on a link. See docs/hosted-links.md. */
export interface Feedback { version: number; updatedAt: string; comments: Remark[]; removed: string[]; approvals: { name: string; team: boolean; version: number; at: string; mine: boolean }[] }
export interface Remark { id: string; version: number; screen: string; x: number; y: number; scroll?: number; text: string; by: string; team: boolean; mine: boolean; at: string; done?: { by: string; at: string; agent: boolean }; replies: { text: string; by: string; team: boolean; agent: boolean; mine: boolean; at: string }[] }
export interface Version { n: number; name: string; screens: number; by?: string; at: string; /** Its pictures can still be seen. */ kept: boolean; approvals: { name: string; team: boolean; at: string; takenBackAt?: string }[] }
/** The link of a journey. By its project too, because a team's other project can have a journey with the same slug. One that is online goes first: an older one may have run out. */
export const linkOf = (links: SharedLink[], project: string | undefined, slug: string) => { const all = links.filter((l) => l.project === project && l.slug === slug); return all.find((l) => l.online !== false) ?? all[0]; };
export interface Failure { error: string; message: string }
