/** The real database, file storage and sign-in, over plain fetch. Nothing here puts a secret or an argument into an error. */
import type { Auth, Db, Files } from './server.ts';

const BUCKET = 'shares';

export function connect(url: string, key: string, fetcher: typeof fetch = fetch): { db: Db; files: Files; auth: Auth } {
  const base = url.replace(/\/+$/, '');
  // A new secret key goes in `apikey` only. The older kind is a JWT, and is needed in both.
  const mine: Record<string, string> = key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };

  const call = (path: string, method: string, body?: unknown, headers = mine) => fetcher(base + path, {
    method, headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  // Deno puts the whole address in this error, and with it the id of a link and the name of its file.
  }).catch((e: unknown) => { throw new Error(`${path.split('/', 3)[1]} can't be reached: ${e instanceof Error ? e.name : 'unknown error'}`); });
  /** What went wrong, without the details, because those can repeat what was sent. */
  async function fail(what: string, response: Response): Promise<never> {
    const said = await response.json().catch(() => ({})) as { code?: unknown };
    throw new Error(`${what} answered ${response.status}${typeof said.code === 'string' ? ` ${said.code.slice(0, 40)}` : ''}`);
  }

  async function rpc<T>(name: string, args: Record<string, unknown> = {}, again = 2): Promise<T> {
    const response = await call(`/rest/v1/rpc/${name}`, 'POST', args);
    if (!response.ok) {
      // Two calls waited for each other, and the database ended this one. Nothing of it happened, so it can simply go again.
      const { code } = await response.clone().json().catch(() => ({})) as { code?: unknown };
      return again > 0 && code === '40P01' ? rpc(name, args, again - 1) : fail(name, response);
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  const db: Db = {
    ensureAccount: (user, name) => rpc('ensure_account', { p_user: user, p_name: name }),
    useToken: (hash) => rpc('use_token', { p_hash: hash }),
    dropToken: (hash) => rpc('drop_token', { p_hash: hash }),
    dropTokens: (user) => rpc('drop_tokens', { p_user: user }),
    startConnect: (device, code) => rpc('start_connect', { p_device_hash: device, p_code_hash: code }),
    findConnect: (code) => rpc('find_connect', { p_code_hash: code }),
    approveConnect: (code, team, user) => rpc('approve_connect', { p_code_hash: code, p_team: team, p_user: user }),
    pollConnect: (device, token) => rpc('poll_connect', { p_device_hash: device, p_token_hash: token }),
    countTry: (what, who, cap) => rpc('count_try', { p_what: what, p_who: who, p_max: cap.max, p_minutes: cap.minutes, p_all_max: cap.allMax ?? null, p_all_minutes: cap.allMinutes ?? null }),
    forgiveTry: (id) => rpc('forgive_try', { p_id: id }),
    listShares: (team) => rpc('list_shares', { p_team: team }),
    createShare: (s) => rpc('create_share', {
      p_id: s.id, p_team: s.team, p_user: s.user, p_project: s.project, p_name: s.name, p_slug: s.slug, p_password_hash: s.passwordHash, p_pass_key: s.passKey, p_screens: s.screens, p_bytes: s.bytes, p_file: s.file,
    }),
    startUpdate: (id, team, n) => rpc('start_update', { p_id: id, p_team: team, p_name: n.name, p_screens: n.screens, p_bytes: n.bytes, p_file: n.file }),
    findUpload: (id, team) => rpc('find_upload', { p_id: id, p_team: team }),
    finishUpload: (id, team, file, by) => rpc('finish_upload', { p_id: id, p_team: team, p_file: file, p_by: by }),
    dropUpload: (id, team, file) => rpc('drop_upload', { p_id: id, p_team: team, p_file: file }),
    setPassword: (id, team, hash, passKey) => rpc('set_password', { p_id: id, p_team: team, p_password_hash: hash, p_pass_key: passKey }),
    deleteShare: (id, team) => rpc('delete_share', { p_id: id, p_team: team }),
    openShare: (id) => rpc('open_share', { p_id: id }),
    addView: (id) => rpc('add_view', { p_id: id }),
    listTeams: (user) => rpc('list_teams', { p_user: user }),
    pickTeam: (user, team) => rpc('pick_team', { p_user: user, p_team: team }),
    team: (team) => rpc('team_json', { p_team: team }),
    nameTeam: (team, user, name) => rpc('name_team', { p_team: team, p_user: user, p_name: name }),
    makeInvite: (team, user, hash) => rpc('make_invite', { p_team: team, p_user: user, p_hash: hash }),
    dropInvite: (team, user, id) => rpc('drop_invite', { p_team: team, p_user: user, p_id: id }),
    findInvite: (hash) => rpc('find_invite', { p_hash: hash }),
    joinTeam: (hash, user, name) => rpc('join_team', { p_hash: hash, p_user: user, p_name: name }),
    dropMember: (team, by, user) => rpc('drop_member', { p_team: team, p_by: by, p_user: user }),
    addGuest: (share, hash, name) => rpc('add_guest', { p_share: share, p_hash: hash, p_name: name }),
    addTeammate: (share, hash, team, user) => rpc('add_teammate', { p_share: share, p_hash: hash, p_team: team, p_user: user }),
    findGuest: (share, hash) => rpc('find_guest', { p_share: share, p_hash: hash }),
    feedback: (share, guest) => rpc('feedback', { p_share: share, p_guest: guest }),
    addComment: (share, guest, c) => rpc('add_comment', { p_id: c.id, p_share: share, p_guest: guest, p_version: c.version, p_screen: c.screen, p_x: c.x, p_y: c.y, p_scroll: c.scroll, p_text: c.text }),
    addReply: (share, comment, guest, text) => rpc('add_reply', { p_share: share, p_comment: comment, p_guest: guest, p_text: text }),
    removeComment: (share, comment, guest) => rpc('remove_comment', { p_share: share, p_comment: comment, p_guest: guest }),
    turnComment: (share, comment, by, done) => rpc('turn_comment', { p_share: share, p_comment: comment, p_by: by, p_done: done }),
    syncComments: (share, team, known) => rpc('sync_comments', { p_share: share, p_team: team, p_comments: known }),
    approveShare: (share, guest, version) => rpc('approve_share', { p_share: share, p_guest: guest, p_version: version }),
    takeBack: (share, guest) => rpc('take_back', { p_share: share, p_guest: guest }),
    listVersions: (share) => rpc('list_versions', { p_share: share }),
    findVersion: (share, n) => rpc('find_version', { p_share: share, p_n: n }),
    cleanUp: () => rpc('clean_up'),
    takeTrash: (limit) => rpc('take_trash', { p_limit: limit }),
    markPaid: (team, order, subscription, paidAt, until) => rpc('mark_paid', { p_team: team, p_order: order, p_subscription: subscription, p_paid_at: paidAt, p_until: until }),
    saveSubscription: (team, id, s) => rpc('save_subscription', { p_team: team, p_id: id, p_renews: s.renews, p_late: s.late, p_ended_at: s.endedAt, p_changed_at: s.changedAt }),
    refundOrder: (order, refundedAt) => rpc('refund_order', { p_order: order, p_refunded_at: refundedAt }),
    dropTrash: (files) => rpc('drop_trash', { p_files: files }),
  };

  const files: Files = {
    async uploadUrl(file) {
      const response = await call(`/storage/v1/object/upload/sign/${BUCKET}/${file}`, 'POST', {});
      if (!response.ok) return fail('upload/sign', response);
      return `${base}/storage/v1${(await response.json() as { url: string }).url}`;
    },
    async downloadUrl(file, seconds) {
      const response = await call(`/storage/v1/object/sign/${BUCKET}/${file}`, 'POST', { expiresIn: seconds });
      if (!response.ok) return fail('sign', response);
      return `${base}/storage/v1${(await response.json() as { signedURL: string }).signedURL}`;
    },
    async size(file) {
      const response = await call(`/storage/v1/object/info/${BUCKET}/${file}`, 'GET');
      if (response.ok) {
        const { size } = await response.json() as { size?: unknown };
        if (typeof size !== 'number') throw new Error('info gave no size');
        return size;
      }
      // Storage says "not there" as a 404, or as a 400 with the 404 inside.
      const said = await response.clone().json().catch(() => ({})) as { statusCode?: unknown; code?: unknown };
      if (response.status === 404 || (response.status === 400 && (String(said.statusCode) === '404' || said.code === 'NoSuchKey'))) return null;
      return fail('info', response);
    },
    async remove(list) {
      const response = await call(`/storage/v1/object/${BUCKET}`, 'DELETE', { prefixes: list });
      if (!response.ok) return fail('remove', response);
    },
  };

  const auth: Auth = {
    async user(token) {
      const response = await call('/auth/v1/user', 'GET', undefined, { apikey: key, Authorization: `Bearer ${token}` });
      // Anything else, such as a sign-in service that is down, doesn't mean signed out.
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) return null;
      if (!response.ok) return fail('auth', response);
      const user = await response.json() as { id?: unknown; email?: unknown; is_anonymous?: unknown; user_metadata?: Record<string, unknown> | null };
      if (typeof user.id !== 'string' || user.is_anonymous === true) return null;
      const names = [user.user_metadata?.full_name, user.user_metadata?.name, typeof user.email === 'string' ? user.email.split('@')[0] : ''];
      return { id: user.id, name: names.find((n): n is string => typeof n === 'string' && !!n.trim()) ?? '' };
    },
  };

  return { db, files, auth };
}

/** The secret key: "default" of the new ones, or else the older service_role key. */
export function secretKey(env: (name: string) => string | undefined): string {
  let keys: Record<string, unknown> | null = null;
  try { keys = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? 'null') as Record<string, unknown> | null; } catch { /* Then the older one. */ }
  const key = typeof keys?.default === 'string' ? keys.default : env('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new Error('No secret key. Set SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY.');
  return key;
}
