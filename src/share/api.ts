/** The answers of the server that keeps links with a password. See docs/hosted-links.md. */
export const SERVICE = 'https://journeycanvas.hellosaiful.com';

export interface Team { id?: string; name: string; paid: boolean; until?: string | null }
export interface Account { user: { name: string }; team: Team }
export interface Started { device: string; code: string; url: string; expiresIn: number; every: number }
export type Polled = { status: 'waiting' } | ({ status: 'done'; token: string } & Account);
export interface SharedLink { id: string; url: string; project: string; name: string; slug: string; screens: number; bytes: number; views: number; createdAt: string; updatedAt: string }
export interface Viewed { name: string; file: string; pass: string }
export interface Failure { error: string; message: string }
