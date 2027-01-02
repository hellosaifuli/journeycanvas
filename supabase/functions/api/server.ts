/**
 * The server for links with a password. See docs/hosted-links.md for what it promises.
 * Only Web APIs, node:buffer and node:crypto, so it runs in Supabase and in the tests. index.ts connects it to the real database, storage and sign-in.
 */
// Supabase's Deno has no global Buffer, unlike Node.
import { Buffer } from 'node:buffer';
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { createBilling } from './billing.ts';
import type { BillingDb, Shop } from './billing.ts';

/* ---------- What it stands on ---------- */

export interface Person { user: string; name: string; team: string; teamName: string; paid: boolean; until: string | null }
export interface ShareRow { id: string; project: string; name: string; slug: string; screens: number; bytes: number; views: number; createdAt: string; updatedAt: string }
export interface Opened { name: string; file: string; passwordHash: string; passKey: string }
export interface NewShare { id: string; team: string; user: string; project: string; name: string; slug: string; passwordHash: string; passKey: string; screens: number; bytes: number; file: string }
/** At most `max` tries by one, and `allMax` by everybody together, in so many minutes. */
export interface Cap { max: number; minutes: number; allMax?: number; allMinutes?: number }

/** Each method is one SQL function in supabase/migrations, so each is one step that can't be split. */
export interface Db extends BillingDb {
  ensureAccount(user: string, name: string): Promise<Person>;
  useToken(hash: string): Promise<Person | null>;
  dropToken(hash: string): Promise<void>;
  dropTokens(user: string): Promise<void>;
  startConnect(deviceHash: string, codeHash: string): Promise<boolean>;
  findConnect(codeHash: string): Promise<string | null>;
  approveConnect(codeHash: string, team: string, user: string): Promise<boolean>;
  pollConnect(deviceHash: string, tokenHash: string): Promise<{ status: 'waiting' | 'gone' } | { status: 'done'; account: Person }>;
  countTry(what: string, who: string, cap: Cap): Promise<number | null>;
  forgiveTry(id: number): Promise<void>;
  listShares(team: string): Promise<ShareRow[]>;
  createShare(share: NewShare): Promise<'ok' | 'not_paid' | 'too_many' | 'too_many_projects' | 'unfinished'>;
  startUpdate(id: string, team: string, next: { name: string; screens: number; bytes: number; file: string }): Promise<'ok' | 'gone' | 'not_paid'>;
  findUpload(id: string, team: string): Promise<{ online: boolean; file: string | null; bytes: number | null } | null>;
  finishUpload(id: string, team: string, file: string): Promise<boolean>;
  dropUpload(id: string, team: string, file: string): Promise<void>;
  setPassword(id: string, team: string, passwordHash: string, passKey: string): Promise<boolean>;
  deleteShare(id: string, team: string): Promise<string[] | null>;
  openShare(id: string): Promise<Opened | null>;
  addView(id: string): Promise<void>;
  cleanUp(): Promise<void>;
  takeTrash(limit: number): Promise<{ file: string; last: boolean }[]>;
  dropTrash(files: string[]): Promise<void>;
}
export interface Files {
  /** An address for one PUT. It can't replace a file that is there. */
  uploadUrl(file: string): Promise<string>;
  downloadUrl(file: string, seconds: number): Promise<string>;
  /** Bytes of the stored file, or null when it isn't there. */
  size(file: string): Promise<number | null>;
  remove(files: string[]): Promise<void>;
}
export interface Auth { user(token: string): Promise<{ id: string; name: string } | null> }
export interface Parts {
  db: Db; files: Files; auth: Auth; site: string;
  /** Without it, nobody can buy the Team plan. */
  shop?: Shop;
  /** Work that may go on after the answer. */
  later(work: Promise<unknown>): void;
  /** Never gets a secret, an address of a link or a password. */
  log(line: string): void;
  now?(): number;
}

/* ---------- Limits ---------- */

// The same as in src/share/bundle.ts. A function is uploaded by itself, so it can't import from there. A test compares them.
export const MAX_PACKED = 20 * 1024 * 1024, MAX_SCREENS = 100, MIN_PASSWORD = 8;
const MAX_PASSWORD = 200, MAX_NAME = 120, MAX_BODY = 8 * 1024;
const PASS_HOURS = 12, FILE_SECONDS = 60, CONNECT_SECONDS = 600, POLL_SECONDS = 3;
const VIEW_CAP: Cap = { max: 10, minutes: 15, allMax: 100, allMinutes: 60 };
const CODE_CAP: Cap = { max: 10, minutes: 15 };
const START_CAP: Cap = { max: 30, minutes: 15 };
const UPLOAD_CAP: Cap = { max: 60, minutes: 60 };
const PASSWORD_CAP: Cap = { max: 30, minutes: 60 };

/* ---------- Secrets ---------- */

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const random = (bytes: number) => randomBytes(bytes).toString('base64url');
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

// No vowels, so no words, and nothing that looks like something else: 0 and O, 1 and I and L.
const LETTERS = 'BCDFGHJKMNPQRSTVWXZ23456789';
const newCode = () => { const c = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); return `${c.slice(0, 4)}-${c.slice(4)}`; };
/** People leave out the dash, or type small letters. */
function readCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 40) return undefined;
  const c = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : undefined;
}

// 32 MB of memory and under a tenth of a second. A worker gets 256 MB, and 2 s of processor time for its whole life, shared by all its requests.
// OWASP's advice is p 3 for this much memory, but then nine passwords would use up a worker. Its other choices cost as much time.
// Guessing on the site is held back by the caps. This cost only matters if the database leaks.
const COST = { log2N: 15, r: 8, p: 1 };
const MAX_WAITING = 8;
let line: Promise<unknown> = Promise.resolve(), waiting = 0;
/** One at a time, because a few together would use up the memory. A long line would end the worker and everybody in it, so it is kept short. */
function slowHash(password: string, salt: Buffer, { log2N, r, p }: typeof COST): Promise<Buffer> {
  const run = () => new Promise<Buffer>((ok, no) => {
    // NFKC, because a Mac and a PC can write the same letter in two ways.
    scrypt(password.normalize('NFKC'), salt, 32, { N: 2 ** log2N, r, p, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? no(e) : ok(key)));
  });
  if (waiting >= MAX_WAITING) return Promise.reject(new Busy());
  waiting++;
  const mine = line.then(run).finally(() => { waiting--; });
  line = mine.catch(() => undefined);
  return mine;
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return ['scrypt', COST.log2N, COST.r, COST.p, salt.toString('base64url'), (await slowHash(password, salt, COST)).toString('base64url')].join('$');
}
export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, log2N, r, p, salt, key] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  return same(await slowHash(password, Buffer.from(salt, 'base64url'), { log2N: Number(log2N), r: Number(r), p: Number(p) }), Buffer.from(key, 'base64url'));
}

const sign = (id: string, until: string, key: string) => createHmac('sha256', key).update(`${id}.${until}`).digest();
export const makePass = (id: string, key: string, now: number) => { const until = String(now + PASS_HOURS * 3_600_000); return `${until}.${sign(id, until, key).toString('base64url')}`; };
export function checkPass(pass: unknown, id: string, key: string, now: number): boolean {
  const m = typeof pass === 'string' && pass.length < 100 ? /^(\d{13})\.([\w-]{43})$/.exec(pass) : null;
  return !!m && same(Buffer.from(m[2]!, 'base64url'), sign(id, m[1]!, key)) && Number(m[1]) > now;
}

/* ---------- Answers ---------- */

class Refusal extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } }
class Busy extends Refusal { constructor() { super(503, 'busy', 'The server is busy. Try again in a moment.'); } }
const HEADERS = {
  'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
};
const PREFLIGHT = { 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Max-Age': '86400' };
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });

const gone = () => new Refusal(404, 'gone', "This link doesn't exist, or it is no longer online.");
const codeGone = () => new Refusal(404, 'code_gone', 'This code has expired or was already used. Start again from Storybook.');
const notPaid = (until?: string | null) => new Refusal(402, 'not_paid', until ? 'Your year of links with a password is over. Pay again to go on.' : "Links with a password are a paid extra, and this team doesn't have it yet.");
const signedOut = () => new Refusal(401, 'signed_out', 'You are signed out. Sign in again.');
const bad = (message: string) => new Refusal(400, 'bad_request', message);
const wrong = (message: string) => new Refusal(401, 'wrong_password', message);
const tooMany = (message: string) => new Refusal(429, 'too_many', message);

/* ---------- What people send ---------- */

type Body = Record<string, unknown>;
async function readBody(request: Request): Promise<Body> {
  const big = () => new Refusal(413, 'too_big', 'That is too much to send at once.');
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw big();
  const parts: Uint8Array[] = [];
  let size = 0;
  // The length above can be left out or be a lie, so count while reading.
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { void reader.cancel().catch(() => undefined); throw big(); }
    parts.push(value);
  }
  if (!size) return {};
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* Refused below. */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad("The server couldn't read that.");
  return body as Body;
}

/** One line, with no control characters or broken letters, which the database refuses. */
export const cleanName = (value: unknown) => (typeof value === 'string' ? Array.from(value.slice(0, 1000).replace(/[\p{Cc}\p{Cs}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, MAX_NAME).join('').trim() : '');
function readName(body: Body): string {
  const name = cleanName(body.name);
  if (!name) throw bad('Give the link a name.');
  return name;
}
function readPassword(body: Body): string {
  const { password } = body;
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw bad(`The password needs at least ${MIN_PASSWORD} characters.`);
  if (password.length > MAX_PASSWORD) throw bad(`The password can have at most ${MAX_PASSWORD} characters.`);
  return password;
}
const whole = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
function readSizes(body: Body): { screens: number; bytes: number } {
  const { screens, bytes } = body;
  if (!whole(screens) || !whole(bytes)) throw bad('The number of screens or the size is missing.');
  if (screens > MAX_SCREENS) throw new Refusal(413, 'too_big', `A link can hold at most ${MAX_SCREENS} screens.`);
  if (bytes > MAX_PACKED) throw new Refusal(413, 'too_big', 'The copy is over 20 MB. Share fewer screens, or use smaller pictures.');
  return { screens, bytes };
}

/* ---------- The server ---------- */

const ID = /^[\w-]{24}$/;
const TOKEN = /^jc_[\w-]{43}$/;

export function createServer({ db, files, auth, site, shop, later, log, now = Date.now }: Parts) {
  const iso = (t: string) => new Date(t).toISOString();
  const untilOf = (p: Person) => (p.until ? iso(p.until) : null);
  const linkOf = (id: string) => `${site}/s/${id}`;
  const newFile = (id: string) => `${id}/${random(16)}.json.gz`;
  const bearer = (request: Request) => /^Bearer (\S{1,8192})$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  const account = (p: Person) => ({ user: { name: p.name }, team: { name: p.teamName, paid: p.paid, until: untilOf(p) } });

  async function byToken(request: Request): Promise<Person> {
    const token = bearer(request);
    const person = TOKEN.test(token) ? await db.useToken(sha256(token)) : null;
    if (!person) throw signedOut();
    return person;
  }
  async function byUser(request: Request): Promise<Person> {
    const token = bearer(request);
    const user = token && !token.startsWith('jc_') ? await auth.user(token) : null;
    if (!user) throw signedOut();
    return db.ensureAccount(user.id, cleanName(user.name) || 'You');
  }
  const billing = createBilling({ db, shop, site, byUser, countTry: db.countTry, refuse: (...said) => new Refusal(...said), log, now });
  const byEither = (request: Request) => (bearer(request).startsWith('jc_') ? byToken(request) : byUser(request));

  /**
   * Whoever calls can write anything in front of this header, so a cap for one address only slows honest mistakes and lazy guessing.
   * The first entry is used, because through the website the last one is the website's own server, the same for everybody.
   */
  const addressOf = (request: Request, forWhat: string) => sha256(`${forWhat} ${(request.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim().slice(0, 64)}`);

  /** Removes rows and files that nobody needs. A file that couldn't be removed stays on the list. */
  async function sweep(): Promise<void> {
    await db.cleanUp();
    const trash = await db.takeTrash(100);
    if (!trash.length) return;
    await files.remove(trash.map((t) => t.file));
    const last = trash.filter((t) => t.last).map((t) => t.file);
    if (last.length) await db.dropTrash(last);
  }
  const sweepLater = () => later(sweep().catch((e: unknown) => log(`sweep: ${say(e)}`)));

  async function countUpload(me: Person): Promise<void> {
    if ((await db.countTry('upload', me.team, UPLOAD_CAP)) === null) throw tooMany('That is a lot of uploads. Wait an hour, then try again.');
  }

  /** The code somebody typed. Counted before looking, so that codes can't be tried out. */
  async function withCode<T>(me: Person, body: Body, look: (codeHash: string) => Promise<T | null | false>): Promise<T> {
    const code = readCode(body.code);
    if (!code) throw codeGone();
    const attempt = await db.countTry('code', me.user, CODE_CAP);
    if (attempt === null) throw tooMany('Too many wrong codes. Wait 15 minutes, then try again.');
    const found = await look(sha256(code));
    if (!found) throw codeGone();
    await db.forgiveTry(attempt);
    return found;
  }

  const calls: Record<string, (request: Request, id: string) => Promise<unknown>> = {
    ...billing.calls,

    async 'POST /connect/start'(request) {
      if ((await db.countTry('start', addressOf(request, 'start'), START_CAP)) === null) throw tooMany('Too many sign-ins were started here. Wait 15 minutes, then try again.');
      const device = random(32);
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        if (await db.startConnect(sha256(device), sha256(code))) return { device, code, url: `${site}/connect?code=${code}`, expiresIn: CONNECT_SECONDS, every: POLL_SECONDS };
      }
      throw new Error('No free code');
    },

    async 'POST /connect/info'(request) {
      const me = await byUser(request), body = await readBody(request);
      const startedAt = await withCode(me, body, (hash) => db.findConnect(hash));
      return { code: readCode(body.code), startedAt: iso(startedAt) };
    },

    async 'POST /connect/approve'(request) {
      const me = await byUser(request);
      await withCode(me, await readBody(request), (hash) => db.approveConnect(hash, me.team, me.user));
      return { ok: true };
    },

    async 'POST /connect/poll'(request) {
      const { device } = await readBody(request);
      if (typeof device !== 'string' || !/^[\w-]{43}$/.test(device)) throw codeGone();
      const token = `jc_${random(32)}`;
      const polled = await db.pollConnect(sha256(device), sha256(token));
      if (polled.status === 'gone') throw codeGone();
      return polled.status === 'done' ? { status: 'done', token, ...account(polled.account) } : { status: 'waiting' };
    },

    async 'GET /me'(request) {
      const me = await byEither(request);
      return { user: { name: me.name }, team: { id: me.team, name: me.teamName, paid: me.paid, until: untilOf(me), buy: billing.open(me.team) } };
    },

    async 'POST /signout'(request) {
      await byToken(request);
      await db.dropToken(sha256(bearer(request)));
      return { ok: true };
    },

    // For a lost laptop, or a code that somebody was talked into.
    async 'POST /disconnect'(request) {
      await db.dropTokens((await byUser(request)).user);
      return { ok: true };
    },

    async 'GET /shares'(request) {
      const me = await byEither(request);
      return { shares: (await db.listShares(me.team)).map((s) => ({ ...s, url: linkOf(s.id), createdAt: iso(s.createdAt), updatedAt: iso(s.updatedAt) })) };
    },

    async 'POST /shares'(request) {
      const me = await byToken(request);
      if (!me.paid) throw notPaid(me.until);
      const body = await readBody(request);
      const name = readName(body), password = readPassword(body), sizes = readSizes(body), { slug, project } = body;
      if (typeof slug !== 'string' || slug.length > 80 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw bad("That isn't a journey id.");
      if (typeof project !== 'string' || !/^[\w-]{16,40}$/.test(project)) throw bad("That isn't a project id.");
      await countUpload(me);
      const id = random(18), file = newFile(id);
      const made = await db.createShare({ id, team: me.team, user: me.user, project, name, slug, passwordHash: await hashPassword(password), passKey: random(32), ...sizes, file });
      if (made === 'not_paid') throw notPaid();
      if (made === 'too_many') throw new Refusal(409, 'too_many_links', 'Your team has 100 links, which is the most. Delete one first.');
      if (made === 'too_many_projects') throw new Refusal(409, 'too_many_projects', 'Your team has links from 10 projects, which is the most. Delete the links of one first.');
      if (made === 'unfinished') throw new Refusal(409, 'too_many_uploads', "Ten uploads of your team didn't finish. Wait a few hours, then try again.");
      sweepLater();
      return { id, url: linkOf(id), upload: { url: await files.uploadUrl(file) } };
    },

    async 'POST /shares/:id/update'(request, id) {
      const me = await byToken(request);
      if (!me.paid) throw notPaid(me.until);
      const body = await readBody(request), file = newFile(id);
      const next = { name: readName(body), ...readSizes(body), file };
      await countUpload(me);
      const started = await db.startUpdate(id, me.team, next);
      if (started === 'not_paid') throw notPaid();
      if (started === 'gone') throw gone();
      sweepLater();
      return { upload: { url: await files.uploadUrl(file) } };
    },

    async 'POST /shares/:id/done'(request, id) {
      const me = await byToken(request);
      const upload = await db.findUpload(id, me.team);
      if (!upload) throw gone();
      if (!upload.file) {
        // Asked twice, for example because the first answer got lost.
        if (upload.online) return { id, url: linkOf(id) };
        throw gone();
      }
      const size = await files.size(upload.file);
      if (size === null) throw new Refusal(409, 'not_uploaded', "The file didn't arrive. Try again.");
      if (size > MAX_PACKED || size !== upload.bytes) {
        await db.dropUpload(id, me.team, upload.file);
        sweepLater();
        if (size > MAX_PACKED) throw new Refusal(413, 'too_big', 'The copy is over 20 MB. Share fewer screens, or use smaller pictures.');
        throw new Refusal(409, 'wrong_size', "The file didn't arrive in one piece. Try again.");
      }
      if (!(await db.finishUpload(id, me.team, upload.file))) throw new Refusal(409, 'replaced', 'A newer upload took over. Try again.');
      sweepLater();
      return { id, url: linkOf(id) };
    },

    async 'POST /shares/:id/password'(request, id) {
      const me = await byEither(request);
      const password = readPassword(await readBody(request));
      // Looked up first, so that a wrong id doesn't cost a slow hash.
      if (!(await db.findUpload(id, me.team))) throw gone();
      // Each one costs a slow hash, and those share one line with everybody who opens a link.
      if ((await db.countTry('password', me.team, PASSWORD_CAP)) === null) throw tooMany('That is a lot of new passwords. Wait an hour, then try again.');
      if (!(await db.setPassword(id, me.team, await hashPassword(password), random(32)))) throw gone();
      return { ok: true };
    },

    async 'DELETE /shares/:id'(request, id) {
      const me = await byEither(request);
      const old = await db.deleteShare(id, me.team);
      if (!old) throw gone();
      // The database has put them in the trash too, so a file that stays behind is removed later.
      if (old.length) await files.remove(old).catch((e: unknown) => log(`delete: ${say(e)}`));
      sweepLater();
      return { ok: true };
    },

    async 'POST /view/:id'(request, id) {
      const { password, pass } = await readBody(request);
      const share = await db.openShare(id);
      if (!share) throw gone();
      if (!checkPass(pass, id, share.passKey, now())) {
        if (typeof password !== 'string' || !password) throw wrong('Type the password to open this link.');
        const attempt = await db.countTry(`view ${id}`, addressOf(request, id), VIEW_CAP);
        if (attempt === null) throw tooMany('Too many wrong passwords. Wait a while, then try again.');
        let right = false;
        try { right = password.length <= MAX_PASSWORD && await checkPassword(password, share.passwordHash); } catch (e) {
          // Nothing was checked, so it says nothing about the password.
          if (e instanceof Busy) await db.forgiveTry(attempt);
          throw e;
        }
        if (!right) throw wrong("That isn't the password.");
        await db.forgiveTry(attempt);
      }
      const file = await files.downloadUrl(share.file, FILE_SECONDS);
      later(db.addView(id).catch((e: unknown) => log(`view: ${say(e)}`)));
      // The pass that came in is kept, so 12 hours after the password it ends.
      return { name: share.name, file, pass: checkPass(pass, id, share.passKey, now()) ? pass : makePass(id, share.passKey, now()) };
    },
  };

  async function handle(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...HEADERS, ...PREFLIGHT } });
    // Supabase passes on /api/me or /functions/v1/api/me, the website passes on the same.
    const path = new URL(request.url).pathname.replace(/^\/functions\/v1(?=\/)/, '').replace(/^\/api(?=\/|$)/, '').replace(/\/$/, '');
    const m = /^\/(shares|view)\/([^/]+)(\/[a-z]+)?$/.exec(path);
    const route = `${request.method} ${m ? `/${m[1]}/:id${m[3] ?? ''}` : path}`;
    try {
      const call = Object.hasOwn(calls, route) ? calls[route] : undefined;
      if (!call) throw new Refusal(404, 'not_found', "There is nothing at this address.");
      if (m && !ID.test(m[2]!)) {
        // Whoever isn't signed in hears that first, as with a real id.
        if (m[1] === 'shares') await byEither(request);
        throw gone();
      }
      const response = answer(200, await call(request, m?.[2] ?? ''));
      if (Math.random() < 0.02) sweepLater();
      return response;
    } catch (e) {
      if (e instanceof Refusal) return answer(e.status, { error: e.code, message: e.message });
      log(`${Object.hasOwn(calls, route) ? route : 'unknown'}: ${say(e)}`);
      return answer(500, { error: 'server', message: 'Something went wrong on the server. Try again in a minute.' });
    }
  }
  return { handle, sweep };
}

const say = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : 'unknown error').slice(0, 300);
