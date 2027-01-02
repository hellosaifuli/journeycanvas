/**
 * The part that runs inside Storybook: it adds the page, answers its messages, and puts the journeys in a static build.
 * Storybook is only reached through what it hands to these hooks, so the addon never loads a second copy of it.
 * Nothing in here may stop Storybook from starting.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSlug, makeApproval, printJourney } from './journey';
import type { Journey, Patch, Prints, Size, Stories } from './journey';
import { ADDON, AGENT_NOTES, EVENT, SERVER_NOTE, STATIC_FILE } from './protocol';
import type { JourneyMessage, Pointer, Snapshot } from './protocol';
import { changeJourney, createJourney, ensureProject, fitComments, journeysDir, listJourneys, loadJourney, patchJourney, readAgentNotes, readOnline, readProject, readServerNote, removeJourney, removeServerNote, restoreJourney, trace, writeOnline, writeServerNote } from './store';

interface Channel {
  on(event: string, listener: (message?: any) => void): unknown;
  emit(event: string, message?: unknown): unknown;
}
/** What Storybook 10.6 and 11 pass to a hook, together with the addon's own options from main.ts. */
interface Options {
  /** Addon option: where to keep the journeys, relative to the project. Without it they are in .storybook/journeys. */
  dir?: string;
  configDir: string;
  configType?: string;
  /** The dev server's addresses. Storybook picks the port before it calls any hook. */
  localAddress?: string;
  networkAddress?: string;
  host?: string;
  presets: { apply(name: string): Promise<any> };
  presetsList?: { preset?: Record<string, unknown> }[];
}
type StaticDir = string | { from: string; to: string };

const warned = new Set<string>();
/** Says everything once. Storybook calls some hooks more than once, and a folder that can't be read is tried again and again. */
function warn(what: string, e: unknown) {
  const line = `[${ADDON}] ${what} ${e instanceof Error ? e.message : String(e)}`;
  if (!warned.has(line)) console.warn(line);
  warned.add(line);
}
/** Storybook runs in the project folder, and gives the path of a story relative to it. */
const projectRoot = () => process.cwd();
const folderOf = ({ dir, configDir }: Options) => (typeof dir === 'string' && dir.trim() ? resolve(projectRoot(), dir.trim()) : journeysDir(resolve(configDir)));

/* ---------- The page ---------- */

const MANAGER = fileURLToPath(new URL('./manager.js', import.meta.url));

/**
 * Storybook adds "./manager" by itself when main.ts names the addon, but not when it names "storybook-addon-journey-canvas/preset".
 * It adds its own entry after this hook has run, so the list of presets tells whether it will.
 */
export function managerEntries(entries: string[] = [], options?: Options): string[] {
  const real = (path: unknown) => { try { return realpathSync.native(String(path)); } catch { return path; } };
  const others = (options?.presetsList ?? []).flatMap(({ preset }) => (Array.isArray(preset?.managerEntries) ? preset.managerEntries : []));
  return !existsSync(MANAGER) || [...entries, ...others].some((entry) => real(entry) === real(MANAGER)) ? entries : [...entries, MANAGER];
}

/* ---------- What the hooks share ---------- */

async function readStories(options: Options): Promise<Stories> {
  const index = await (await options.presets.apply('storyIndexGenerator')).getIndex();
  const stories = Object.values<any>(index.entries).filter((e) => e.type === 'story');
  return Object.fromEntries(stories.map(({ id, title, name, importPath }) => [id, { id, title, name, importPath }]));
}

/** Only the stories that are on a canvas. The rest have nothing to compare with, and a big project has thousands. */
function onCanvas(journeys: Record<string, Journey>, stories: Stories): Stories {
  const used = new Set(Object.values(journeys).flatMap((j) => j.screens.map((s) => s.story)));
  return Object.fromEntries(Object.entries(stories).filter(([id]) => used.has(id)));
}

const cleanName = (name: unknown) => (typeof name === 'string' ? name.trim().slice(0, 120).trim() : '');

const gitName = (cwd: string) =>
  new Promise<string>((done) => {
    try {
      execFile('git', ['config', 'user.name'], { cwd, timeout: 2000, windowsHide: true }, (e, out) => done((!e && cleanName(out)) || 'You'));
    } catch { done('You'); }
  });

/** Runs once for a burst of events: one save can cause several, and a git checkout hundreds. */
function soon(act: () => void, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  return () => { timer ??= setTimeout(() => { timer = undefined; act(); }, ms).unref(); };
}

/**
 * Watches folders, and returns the function that sets which ones. A folder that isn't there is waited for through its
 * nearest parent. Git can delete a folder and bring it back, and then the old watcher is deaf. So every call compares
 * the folder with the one that was opened.
 */
function watcher(onChange: () => void) {
  const open = new Map<string, { id: string; close: () => void }>();
  const idOf = (path: string) => { try { const s = statSync(path); return s.isDirectory() ? `${s.ino}:${s.birthtimeMs}` : undefined; } catch { return undefined; } };
  return (folders: Iterable<string>) => {
    const wanted = new Map<string, string>();
    for (let path of folders) {
      let id = idOf(path);
      while (!id && dirname(path) !== path) { path = dirname(path); id = idOf(path); }
      if (id) wanted.set(path, id);
    }
    for (const [path, w] of open) if (wanted.get(path) !== w.id) { w.close(); open.delete(path); }
    for (const [path, id] of wanted) {
      if (open.has(path)) continue;
      try {
        const w = watch(path, { persistent: false }, onChange);
        // Windows reports a deleted folder as an error.
        w.on('error', () => { w.close(); if (open.get(path)?.id === id) open.delete(path); onChange(); });
        open.set(path, { id, close: () => w.close() });
      } catch { /* The system is out of watchers. Journeys are still checked every few seconds, and code when a page loads. */ }
    }
  };
}

/* ---------- The dev server ---------- */

const served = new WeakSet<Channel>();

export async function experimental_serverChannel(channel: Channel, options: Options): Promise<Channel> {
  try {
    // When main.ts names the addon twice, one of them answers.
    if (!served.has(channel)) serve(channel, options);
    served.add(channel);
  } catch (e) { warn('Journeys are off, because the addon could not start.', e); }
  return channel;
}

function serve(channel: Channel, options: Options) {
  const root = projectRoot(), dir = folderOf(options);
  const user = gitName(root);
  /** What the open pages know about every journey, so that a change is sent once, whoever made it. */
  let told: Map<string, string> | undefined;
  const removed = new Map<string, Journey>();
  let prints: Prints = {}, known: Stories = {};
  let codeFolders: string[] = [];

  const stateOf = ({ journeys, broken }: ReturnType<typeof listJourneys>) =>
    new Map([...Object.entries(journeys).map(([slug, j]) => [slug, printJourney(j)] as const), ...Object.entries(broken).map(([slug, why]) => [slug, `broken: ${why}`] as const)]);

  const tell = (slug: string, journey: Journey | null, ask?: string) => {
    if (journey) told?.set(slug, printJourney(journey)); else told?.delete(slug);
    channel.emit(EVENT.JOURNEY, { slug, journey, ask } satisfies JourneyMessage);
  };

  /** Works out the prints again, and watches the code that went into them. True when one is different. */
  const updatePrints = (stories: Stories): boolean => {
    const fresh = trace(root, onCanvas(listJourneys(dir).journeys, stories), resolve(options.configDir));
    // A folder that is gone may come back, for example after switching branches twice.
    codeFolders = [...new Set([...fresh.files.map((f) => dirname(f)), ...codeFolders.filter((f) => !existsSync(f))])];
    watchCode(codeFolders);
    const changed = JSON.stringify(fresh.prints) !== JSON.stringify(prints);
    prints = fresh.prints;
    return changed;
  };
  const tellPrints = (stories: Stories) => { if (updatePrints(stories)) channel.emit(EVENT.PRINTS, { prints }); };
  /** While a story file has a mistake in it, the index can't be read. The stories from before still say which code to look at. */
  const knownStories = () => readStories(options).then((stories) => (known = stories), () => known);
  const checkCode = soon(() => void knownStories().then(tellPrints).catch(() => {}), 250);
  const watchCode = watcher(checkCode);

  const checkJourneys = () => {
    try {
      const disk = listJourneys(dir), now = stateOf(disk), before = told ?? now;
      told = now;
      let changed = false;
      for (const slug of new Set([...before.keys(), ...now.keys()])) {
        if (before.get(slug) === now.get(slug)) continue;
        changed = true;
        channel.emit(EVENT.JOURNEY, { slug, journey: disk.journeys[slug] ?? null, broken: disk.broken[slug] } satisfies JourneyMessage);
      }
      if (changed) checkCode();
      tellOnline(readOnline(dir));
      tellProject(readProject(dir));
    } catch (e) { warn('The journeys folder can\'t be read.', e); }
    watchJourneys([dir]);
  };
  let online = readOnline(dir), project = readProject(dir);
  const tellOnline = (next: string | undefined, ask?: string) => { if (ask || next !== online) channel.emit(EVENT.ONLINE, { ask, online: (online = next) }); };
  const tellProject = (next: string | undefined, ask?: string) => { if (ask || next !== project) channel.emit(EVENT.PROJECT, { ask, project: (project = next) }); };
  const watchJourneys = watcher(soon(checkJourneys, 60));

  let working = '[]';
  const checkAgents = () => {
    const agents = readAgentNotes(root), now = JSON.stringify(agents);
    if (now !== working) channel.emit(EVENT.AGENTS, { agents });
    working = now;
    watchAgents([join(root, AGENT_NOTES)]);
  };
  const watchAgents = watcher(soon(checkAgents, 60));

  const explain = (e: any): string => {
    if (['EACCES', 'EPERM', 'EROFS'].includes(e?.code)) return `Storybook isn't allowed to change files in "${relative(root, dir)}". Check the permissions of that folder, then try again.`;
    if (e?.code === 'ENOSPC') return 'The disk is full, so nothing was saved. Free up some space, then try again.';
    return e?.code ? `Nothing was saved. ${e.message}` : e instanceof Error ? e.message : String(e);
  };
  type Message = { ask?: string; slug: string; patch: Patch; was?: Patch; name: string; size?: Size; by?: string; online?: string };
  const on = (event: string, act: (message: Message) => void | Promise<void>) =>
    channel.on(event, async (sent) => {
      let message: any = {};
      try {
        // Storybook 10 turns every string that looks like a date into a Date on the way here. JSON turns it back.
        message = JSON.parse(JSON.stringify(sent ?? {})) ?? {};
        await act(message);
      } catch (e) { channel.emit(EVENT.ERROR, { ask: message.ask, slug: message.slug, message: explain(e) }); }
    });

  // Nothing may wait between reading a journey and telling the pages about it, or two answers could arrive in the wrong order.
  on(EVENT.LOAD, async () => {
    const [name, stories] = await Promise.all([user, knownStories()]);
    updatePrints(stories);
    // The note is gone after "npm ci", or when a second Storybook in this project has stopped.
    if (!readServerNote(root)) noteAddress();
    const disk = listJourneys(dir);
    told = stateOf(disk);
    channel.emit(EVENT.STATE, { ...disk, prints, user: name, online: (online = readOnline(dir)), project: (project = readProject(dir)) } satisfies Snapshot);
    const agents = readAgentNotes(root);
    if (agents.length) channel.emit(EVENT.AGENTS, { agents });
  });
  on(EVENT.SET_ONLINE, ({ ask, online }) => tellOnline(writeOnline(dir, online), ask));
  on(EVENT.NEED_PROJECT, ({ ask }) => tellProject(ensureProject(dir), ask));
  channel.on(EVENT.POINTER, (p?: Pointer) => {
    // Straight on to the other pages. It is the only message that comes many times a second.
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    if (typeof p?.id === 'string') channel.emit(EVENT.POINTERS, { id: p.id.slice(0, 40), name: cleanName(p.name), slug: isSlug(p.slug) ? p.slug : undefined, at: p.at && { x: num(p.at.x), y: num(p.at.y) }, hello: p.hello === true, gone: p.gone === true } satisfies Pointer);
  });
  /** A page that was reloaded before its answer came sends the edit once more. */
  const saved = new Set<string>();
  on(EVENT.PATCH, ({ ask, slug, patch, was }) => {
    tell(slug, ask && saved.has(ask) ? loadJourney(dir, slug) : was && patch?.comments ? fitComments(dir, slug, was, patch) : patchJourney(dir, slug, patch), ask);
    if (ask) saved.add(ask);
    if (saved.size > 1000) saved.delete(saved.values().next().value!);
    if (patch.screens) checkCode();
  });
  on(EVENT.CREATE, ({ ask, name, size }) => {
    const { slug, journey } = createJourney(dir, name, size);
    tell(slug, journey, ask);
  });
  on(EVENT.REMOVE, ({ ask, slug }) => {
    removed.set(slug, removeJourney(dir, slug));
    tell(slug, null, ask);
  });
  on(EVENT.RESTORE, ({ ask, slug }) => {
    const journey = removed.get(slug);
    if (!journey) throw new Error('This journey was not removed since Storybook started, so it can\'t be brought back here. Git may still have it.');
    tell(slug, restoreJourney(dir, slug, journey), ask);
    removed.delete(slug);
    checkCode();
  });
  on(EVENT.APPROVE, async ({ ask, slug, by }) => {
    const name = cleanName(by) || (await user);
    const stories = await readStories(options).catch(() => { throw new Error('Storybook can\'t read all of its stories right now, so this can\'t be approved yet. Fix the error in the terminal, then approve again.'); });
    // The pages compare an approval with the prints they know, so those go first.
    tellPrints(stories);
    tell(slug, changeJourney(dir, slug, (j) => ({ ...j, approvals: [...j.approvals.filter((a) => a.by !== name), makeApproval(j, prints, name)] })), ask);
  });
  on(EVENT.WITHDRAW, async ({ ask, slug, by }) => {
    const name = cleanName(by) || (await user);
    tell(slug, changeJourney(dir, slug, (j) => ({ ...j, approvals: j.approvals.filter((a) => a.by !== name) })), ask);
  });
  // Storybook's own message for a story file that was added, removed or edited.
  channel.on('storyIndexInvalidated', checkCode);

  const noteAddress = () => {
    // With "--host 192.168.1.5", Storybook 10.6.0 answers on that address and not on 127.0.0.1.
    const address = options.host && options.host !== '0.0.0.0' ? options.networkAddress : options.localAddress;
    if (!address) return;
    try {
      // The address may end in the path of the first page to open.
      writeServerNote(root, { url: new URL(address).origin, pid: process.pid, dir: relative(root, dir).split(sep).join('/') });
    } catch (e) { warn('Agents can\'t find this Storybook by themselves, because its address could not be saved.', e); }
  };
  noteAddress();
  // Not on SIGINT: listening to it would keep Ctrl+C from working. A note that stays behind is ignored once its process is gone.
  process.once('exit', () => { try { removeServerNote(root, process.pid); } catch { /* Too late to do anything about it. */ } });

  checkJourneys();
  checkAgents();
  // Network drives, WSL and some containers never report a change.
  setInterval(() => { checkJourneys(); checkAgents(); }, 3000).unref();
}

/* ---------- The static build ---------- */

const leftovers = new Set<string>();

/** A folder for the build to copy from. In the project, because Storybook 10 can't copy from another drive on Windows. */
function buildFolder(): string {
  let folder: string;
  try {
    const cache = join(projectRoot(), dirname(SERVER_NOTE));
    mkdirSync(cache, { recursive: true });
    folder = mkdtempSync(join(cache, 'build-'));
  } catch { folder = mkdtempSync(join(tmpdir(), `${ADDON}-`)); }
  if (!leftovers.size) process.once('exit', () => { for (const f of leftovers) try { rmSync(f, { recursive: true, force: true }); } catch { /* It is only a cache. */ } });
  leftovers.add(folder);
  return folder;
}

export async function staticDirs(existing: StaticDir[] = [], options: Options): Promise<StaticDir[]> {
  if (options.configType !== 'PRODUCTION') return existing;
  try {
    const disk = listJourneys(folderOf(options));
    for (const [slug, why] of Object.entries(disk.broken)) warn(`The journey "${slug}" is left out of this build.`, why);
    let prints: Prints = {};
    try { ({ prints } = trace(projectRoot(), onCanvas(disk.journeys, await readStories(options)), resolve(options.configDir))); } catch (e) { warn('Approvals may look out of date in this build, because the stories could not be read.', e); }
    // Storybook calls this hook more than once, also while it copies. A folder per call keeps those apart.
    const from = buildFolder();
    writeFileSync(join(from, basename(STATIC_FILE)), JSON.stringify({ ...disk, prints, user: '' } satisfies Snapshot));
    return [...existing, { from, to: `/${dirname(STATIC_FILE)}` }];
  } catch (e) {
    warn('This build has no journeys, because they could not be read.', e);
    return existing;
  }
}
