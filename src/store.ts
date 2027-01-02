/**
 * Journey files on disk, and the fingerprint of the code behind a story.
 * Node only, and it knows nothing about Storybook: the dev server and the agent server both use it.
 * Everything here is synchronous, so that one program never interleaves two of its own changes.
 */
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { EVERY, applyPatch, isSlug, parseJourney, printJourney, readJourney, slugify } from './journey';
import type { Journey, Patch, Prints, Size, Stories } from './journey';
import { AGENT_NOTES, AGENT_SEEN, SERVER_NOTE } from './protocol';
import { fit } from './share/clients';
import type { AgentNote } from './protocol';

const EXT = '.journey.json';
const codeOf = (e: unknown) => (e as NodeJS.ErrnoException | undefined)?.code;
const lookAt = (file: string) => { try { return lstatSync(file, { throwIfNoEntry: false }); } catch { return undefined; } };
const pause = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/* ---------- Reading ---------- */

export const journeysDir = (configDir: string) => join(configDir, 'journeys');

/** The only place where a slug becomes a path. A slug can't hold a dot or a slash, so the path can't leave the folder. */
function fileOf(dir: string, slug: string): string {
  if (!isSlug(slug)) throw new Error(`"${String(slug).slice(0, 80)}" isn't a journey id. An id has small letters, numbers and dashes, such as "order-a-snack".`);
  return join(dir, slug + EXT);
}

/** The journey, or undefined when there is no such file. Throws when the file can't be read. */
function readFile(dir: string, slug: string): Journey | undefined {
  const file = fileOf(dir, slug);
  const stat = lookAt(file);
  if (!stat) return undefined;
  if (!stat.isFile()) throw new Error('It is a link or a folder. Replace it with a real file, because journeys are only read from the journeys folder itself.');
  const source = patiently(() => readFileSync(file, 'utf8')).replace(/^\uFEFF/, '');
  if (/^<{7} /m.test(source)) throw new Error('This file has a git merge conflict in it. Resolve the conflict, then save the file.');
  return parseJourney(source);
}

const missing = (slug: string) => new Error(`There is no journey "${slug}". It may have been renamed or deleted.`);

export function loadJourney(dir: string, slug: string): Journey {
  let journey: Journey | undefined;
  try { journey = readFile(dir, slug); } catch (e) { throw isSlug(slug) ? new Error(`"${slug}${EXT}" can't be opened. ${(e as Error).message}`) : e; }
  if (!journey) throw missing(slug);
  return journey;
}

/** Every journey in the folder. A file that can't be read is listed in `broken` with the reason, and left as it is. */
export function listJourneys(dir: string): { journeys: Record<string, Journey>; broken: Record<string, string> } {
  const journeys: Record<string, Journey> = {}, broken: Record<string, string> = {};
  let names: string[] = [];
  try { names = readdirSync(dir).sort(); } catch (e) { if (codeOf(e) !== 'ENOENT') throw e; }
  for (const name of names) {
    if (name.startsWith('.') || !name.endsWith(EXT)) continue;
    const slug = name.slice(0, -EXT.length);
    if (!isSlug(slug)) { broken[slug] = `Rename this file to "${slugify(slug)}${EXT}". A journey file name has small letters, numbers and dashes.`; continue; }
    try {
      const journey = readFile(dir, slug);
      if (journey) journeys[slug] = journey;
    } catch (e) { broken[slug] = (e as Error).message; }
  }
  return { journeys, broken };
}

/* ---------- Writing ---------- */

/** A write takes a few milliseconds, so an older lock was left behind by a program that died. */
const STALE = 3000, GIVE_UP = 6000;
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const isWindows = process.platform === 'win32';

/** Windows refuses to replace a file for the moment that an editor or a virus scanner has it open. */
function patiently<T>(act: () => T): T {
  for (let tries = 1; ; tries++) {
    try { return act(); } catch (e) {
      if (!isWindows || tries > 15 || !BUSY.has(codeOf(e) ?? '')) throw e;
      pause(tries * 5);
    }
  }
}

const isOld = (file: string) => { const stat = lookAt(file); return !!stat && Math.abs(Date.now() - stat.mtimeMs) > STALE; };

/** One program at a time may remove an old lock. Two at once could remove the fresh lock of a third. */
function dropOldLock(lock: string) {
  if (!isOld(lock)) return;
  const guard = `${lock}.old`;
  if (isOld(guard)) rmSync(guard, { force: true });
  try { closeSync(openSync(guard, 'wx')); } catch { return; }
  try { if (isOld(lock)) patiently(() => rmSync(lock, { force: true })); } finally { patiently(() => rmSync(guard, { force: true })); }
}

function takeLock(lock: string): number {
  const end = Date.now() + GIVE_UP;
  for (let wait = 1; ; wait = Math.min(wait * 2, 40)) {
    try { return openSync(lock, 'wx'); } catch (e) {
      // Windows answers EPERM for a moment after a file is deleted.
      if (codeOf(e) !== 'EEXIST' && !(isWindows && BUSY.has(codeOf(e) ?? ''))) throw e;
      if (Date.now() > end) throw new Error('Another program is still saving this journey. Try again in a moment.');
    }
    dropOldLock(lock);
    pause(wait * (1 + Math.random()));
  }
}

/**
 * Lets one program at a time change a journey, across processes. `work` returns the new text, null to delete the file,
 * or undefined to leave it alone. The new text goes into the lock file, which then takes the place of the journey file,
 * the way git does it. So nobody ever reads half a file, and a crash leaves only a lock that is cleared by the next write.
 */
function locked(dir: string, slug: string, work: () => string | null | undefined) {
  const file = fileOf(dir, slug), lock = join(dir, `.${slug}.lock`);
  const fd = takeLock(lock);
  const { ino } = fstatSync(fd);
  let open = true, moved = false;
  try {
    const next = work();
    if (typeof next === 'string') writeFileSync(fd, next);
    // The computer may have slept right here, and another program may have taken over since.
    if (next !== undefined && lookAt(lock)?.ino !== ino) throw new Error('Another program changed this journey at the same moment. Try again.');
    if (next === null) patiently(() => rmSync(file));
    if (typeof next === 'string') {
      closeSync(fd);
      open = false;
      patiently(() => renameSync(lock, file));
      moved = true;
    }
  } finally {
    const mine = !moved && lookAt(lock)?.ino === ino;
    if (open) closeSync(fd);
    if (mine) patiently(() => rmSync(lock, { force: true }));
  }
}

/**
 * Reads a journey, changes it, and writes it back. The file is left alone when nothing changed or when it can't be read.
 * `fn` returns a patch. Only approving returns a whole journey, because a patch can't touch the approvals.
 */
export function changeJourney(dir: string, slug: string, fn: (journey: Journey) => Patch | Journey): Journey {
  if (!lookAt(fileOf(dir, slug))) throw missing(slug);
  let after!: Journey;
  locked(dir, slug, () => {
    const before = loadJourney(dir, slug);
    const next = fn(before);
    after = 'version' in next ? next : applyPatch(before, next);
    const text = printJourney(after);
    return text === printJourney(before) ? undefined : text;
  });
  return after;
}

export function patchJourney(dir: string, slug: string, patch: Patch): Journey {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('This change could not be read, so nothing was saved.');
  // Applied here and not in changeJourney, so that nothing in a patch from outside can pass for a whole journey.
  return changeJourney(dir, slug, (journey) => applyPatch(journey, patch));
}

/** For comments from a client link, which the page writes by itself: what an agent did to them meanwhile stays. */
export const fitComments = (dir: string, slug: string, was: Patch, patch: Patch): Journey => changeJourney(dir, slug, (journey) => fit(journey, was, patch));

/** Writes a journey under a slug that is still free. Returns false when it is taken. */
function addJourney(dir: string, slug: string, journey: Journey): boolean {
  mkdirSync(dir, { recursive: true });
  let added = false;
  locked(dir, slug, () => {
    if (lookAt(fileOf(dir, slug))) return undefined;
    added = true;
    return printJourney(journey);
  });
  return added;
}

export function createJourney(dir: string, name: string, size?: Size, patch: Patch = {}): { slug: string; journey: Journey } {
  const journey = applyPatch(readJourney({ name, size }), patch);
  const base = slugify(journey.name);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (addJourney(dir, slug, journey)) return { slug, journey };
  }
}

/** Deletes the file and returns what was in it, so that it can be brought back. */
export function removeJourney(dir: string, slug: string): Journey {
  if (!lookAt(fileOf(dir, slug))) throw missing(slug);
  let journey!: Journey;
  locked(dir, slug, () => { journey = loadJourney(dir, slug); return null; });
  return journey;
}

export function restoreJourney(dir: string, slug: string, journey: Journey): Journey {
  if (!addJourney(dir, slug, journey)) throw new Error(`There is a new journey "${slug}" by now, so the old one can't come back. Rename or remove the new one first.`);
  return journey;
}

/* ---------- Fingerprints ---------- */

const CODE = /\.(?:[cm]?[jt]sx?|mdx|vue|svelte)$/i;
const STYLE = /\.(?:css|pcss|s[ac]ss|less|vue|svelte)$/i;
const ENDINGS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs', '.cts', '.cjs', '.json', '.mdx', '.vue', '.svelte', '.css', '.scss', '.sass', '.less'];

/** import x from './x', export from './x', import './x', import('./x'), require('./x') and new URL('./x', import.meta.url). */
const CODE_IMPORT = /(?:\bfrom|\bimport|\b(?:import|require(?:\.resolve)?|new\s+URL)\s*\()(?:\s|\/\*[^*]*\*+(?:[^*/][^*]*\*+)*\/|\/\/[^\n]*\n)*(?:"([^"\n]+)"|'([^'\n]+)'|`([^`$\n]+)`)/g;
/** @import './x.css', @use './x', url(./x.png) and composes: a from './x.css'. */
const STYLE_IMPORT = /(?:@(?:import|use|forward|reference)\s+(?:url\(\s*)?|\burl\(\s*|\bfrom\s+)(?:"([^"\n]+)"|'([^'\n]+)'|([^'"()\s;]+))/g;

/** Some stories import this file and others don't, but it's behind all of them. So it has a print of its own. */
const PREVIEW = /[\\/]\.storybook[\\/]preview\.[cm]?[jt]sx?$/;

interface Source { stamp: string; hash: string; imports: string[] }
const sources = new Map<string, Source>();

function readSource(file: string): Source {
  const { mtimeMs, size } = statSync(file);
  const stamp = `${mtimeMs}:${size}`;
  const known = sources.get(file);
  if (known?.stamp === stamp) return known;
  // latin1 keeps every byte, so one path serves code and images. Git may check code out with \r\n on Windows.
  const text = readFileSync(file).toString('latin1').replace(/\r\n/g, '\n');
  const found = (pattern: RegExp) => Array.from(text.matchAll(pattern), (m) => Buffer.from(m[1] ?? m[2] ?? m[3], 'latin1').toString('utf8'));
  const source = { stamp, hash: createHash('sha256').update(text, 'latin1').digest('hex'), imports: [...new Set([...(CODE.test(file) ? found(CODE_IMPORT) : []), ...(STYLE.test(file) ? found(STYLE_IMPORT) : [])])] };
  // Some disks keep time in whole seconds, so a file saved just now may still change without a new stamp.
  if (Date.now() - mtimeMs > 2000) sources.set(file, source);
  return source;
}

interface Config { paths?: Record<string, unknown>; pathsFrom?: string; baseUrl?: string }
interface Alias { before: string; after?: string; to: string[] }

/** What stands before and after the star in "@/*". Whole names go first, then the longest beginning, then the longest ending, as Node does. */
const toAliases = (entries: [string, string[]][]): Alias[] =>
  entries.map(([pattern, to]) => { const [before, after] = pattern.split('*'); return { before, after, to }; })
    .sort((a, b) => Number(a.after !== undefined) - Number(b.after !== undefined) || b.before.length - a.before.length || (b.after?.length ?? 0) - (a.after?.length ?? 0));

/** The conditions that a Storybook in the browser uses. The others are for Node, for types, or for another platform. */
const CONDITIONS = /^(?:storybook|stories|test|browser|module|import|development|webpack|default)$/;

/** tsconfig files hold comments and trailing commas. Strings are matched first, so that "https://" and "@/*" stay whole. */
const parseLoose = (text: string) =>
  JSON.parse(text.replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '$1').replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, '$1'));

/** Follows imports. Make one per run, so that every file is looked at once however many stories share it. */
function tracer(projectRoot: string) {
  const root = realpathSync.native(projectRoot);
  const found = new Map<string, string | undefined>();
  const nodes = new Map<string, { hash: string; next: string[] }>();
  const aliases = new Map<string, Alias[]>();
  const privates = new Map<string, Alias[]>();

  /** The real path of a file in the project, or undefined for anything outside it or in node_modules. */
  const inProject = (path: string): string | undefined => {
    if (found.has(path)) return found.get(path);
    let file: string | undefined;
    try {
      if (statSync(path, { throwIfNoEntry: false })?.isFile()) {
        const real = realpathSync.native(path), rel = relative(root, real);
        if (rel.split(sep)[0] !== '..' && !isAbsolute(rel) && !rel.split(sep).includes('node_modules')) file = real;
      }
    } catch { /* A file we can't look at is a file we can't follow. */ }
    found.set(path, file);
    return file;
  };

  const readConfig = (path: string, seen = new Set<string>()): Config => {
    const file = inProject(path) ?? inProject(`${path}.json`) ?? inProject(join(path, 'tsconfig.json'));
    if (!file || seen.has(file)) return {};
    seen.add(file);
    const dir = dirname(file);
    let json: any;
    try { json = parseLoose(readFileSync(file, 'utf8')); } catch { return {}; }
    const near = (list: unknown[]) => list.filter((p): p is string => typeof p === 'string').map((p) => readConfig(resolve(dir, p), seen));
    const config: Config = Object.assign({}, ...near([json?.extends].flat().filter((p) => typeof p === 'string' && p.startsWith('.'))));
    const { baseUrl, paths } = json?.compilerOptions ?? {};
    if (typeof baseUrl === 'string') config.baseUrl = resolve(dir, baseUrl);
    if (paths && typeof paths === 'object') Object.assign(config, { paths, pathsFrom: dir });
    if (config.paths || config.baseUrl || !Array.isArray(json?.references)) return config;
    // Vite's starter keeps the paths in tsconfig.app.json, which tsconfig.json only refers to.
    return near(json.references.map((r: any) => r?.path)).find((c) => c.paths || c.baseUrl) ?? config;
  };

  /** The aliases for the files in a folder, from the nearest tsconfig.json or jsconfig.json. */
  const aliasesFor = (dir: string): Alias[] => {
    const known = aliases.get(dir);
    if (known) return known;
    const file = inProject(join(dir, 'tsconfig.json')) ?? inProject(join(dir, 'jsconfig.json'));
    let list: Alias[] = [];
    if (file) {
      const { paths = {}, pathsFrom, baseUrl } = readConfig(file);
      list = toAliases(Object.entries(paths).map(([pattern, to]) => [pattern, [to].flat().filter((t) => typeof t === 'string').map((t) => resolve(baseUrl ?? pathsFrom ?? dir, t.replace('${configDir}', dir)))]));
      if (baseUrl) list.push({ before: '', after: '', to: [join(baseUrl, '*')] });
    } else if (dir !== root && dirname(dir) !== dir) list = aliasesFor(dirname(dir));
    aliases.set(dir, list);
    return list;
  };

  /** Names that start with #, from "imports" in the nearest package.json. A name can have one file per condition, and the first that fits is the one that Storybook uses. */
  const privatesFor = (dir: string): Alias[] => {
    const known = privates.get(dir);
    if (known) return known;
    const file = inProject(join(dir, 'package.json'));
    let list: Alias[] = [];
    if (file) {
      const files = (to: unknown): string[] => (typeof to === 'string' ? (to.startsWith('./') ? [resolve(dirname(file), to)] : []) : Array.isArray(to) ? to.flatMap(files) : to && typeof to === 'object' ? Object.entries(to).flatMap(([on, file]) => (CONDITIONS.test(on) ? files(file) : [])) : []);
      try { list = toAliases(Object.entries(JSON.parse(readFileSync(file, 'utf8')).imports ?? {}).map(([name, to]) => [name, files(to)])); } catch { /* Not a package.json that Node could read either. */ }
    } else if (dir !== root && dirname(dir) !== dir) list = privatesFor(dirname(dir));
    privates.set(dir, list);
    return list;
  };

  const fromAlias = (dir: string, name: string): string[] =>
    [...aliasesFor(dir), ...(name.startsWith('#') ? privatesFor(dir) : [])].flatMap(({ before, after, to }) => {
      if (after === undefined) return name === before ? to : [];
      if (!name.startsWith(before) || !name.endsWith(after) || name.length < before.length + after.length) return [];
      return to.map((t) => t.replaceAll('*', () => name.slice(before.length, name.length - after.length)));
    });

  /** Fills in what an import leaves out: "./Cart" is Cart.tsx or Cart/index.tsx, and "./Cart.js" may be Cart.ts. */
  const withEnding = (path: string): string | undefined => {
    const tries = [path, ...ENDINGS.map((e) => path + e), path.replace(/\.([cm]?)jsx?$/, '.$1ts'), path.replace(/\.jsx?$/, '.tsx'), ...ENDINGS.map((e) => join(path, `index${e}`)), join(dirname(path), `_${basename(path)}.scss`)];
    for (const t of tries) { const file = inProject(t); if (file) return file; }
  };

  const follow = (from: string, name: string): string | undefined => {
    const path = name.replace(/^~(?=[^/])/, '').replace(/(?!^)[?#].*$/, '');
    if (!path || /^[a-z][a-z\d+.-]*:/i.test(path)) return undefined;
    const dir = dirname(from);
    const starts = /^\.\.?(\/|$)/.test(path) ? [resolve(dir, path)]
      : path.startsWith('/') ? [join(root, path), join(root, 'public', path)]
      : [...(STYLE.test(from) ? [resolve(dir, path)] : []), ...fromAlias(dir, path)];
    for (const start of starts) { const file = withEnding(start); if (file) return PREVIEW.test(file) ? undefined : file; }
  };

  const nodeOf = (file: string) => {
    let node = nodes.get(file);
    if (!node) {
      try {
        const { hash, imports } = readSource(file);
        node = { hash, next: imports.flatMap((name) => follow(file, name) ?? []) };
      } catch { node = { hash: '', next: [] }; }
      nodes.set(file, node);
    }
    return node;
  };

  /** The story file and everything behind it, in the order in which the code names it. */
  return (...paths: string[]): { print: string; files: string[] } => {
    const files = new Set<string>();
    for (const stack = paths.flatMap((path) => inProject(resolve(root, path)) ?? []).reverse(); stack.length; ) {
      const file = stack.pop()!;
      if (files.has(file)) continue;
      files.add(file);
      stack.push(...nodeOf(file).next.toReversed());
    }
    // Only contents go in, never paths. So the print is the same on every computer, whatever the project folder is called.
    const print = files.size ? createHash('sha256').update([...files].map((f) => nodeOf(f).hash).join('\n')).digest('hex').slice(0, 12) : '';
    return { print, files: [...files] };
  };
}

/** What Storybook puts around every story, in its config folder. */
const AROUND = [...['ts', 'tsx', 'js', 'jsx', 'mts', 'mjs', 'cts', 'cjs'].map((e) => `preview.${e}`), 'preview-head.html', 'preview-body.html'];

/** The prints of these stories and of what is around them all, and every file that went into them. */
export function trace(projectRoot: string, stories: Stories, configDir?: string): { prints: Prints; files: string[] } {
  const follow = tracer(projectRoot);
  const done = new Map<string, ReturnType<typeof follow>>();
  const every = configDir ? follow(...AROUND.map((name) => resolve(configDir, name))) : { print: '', files: [] };
  const prints: Prints = every.print ? { [EVERY]: every.print } : {}, files = new Set<string>(every.files);
  for (const { id, importPath } of Object.values(stories)) {
    if (!importPath) continue;
    let one = done.get(importPath);
    if (!one) {
      done.set(importPath, (one = follow(importPath)));
      for (const file of one.files) files.add(file);
    }
    if (one.print) prints[id] = one.print;
  }
  return { prints, files: [...files] };
}

export const fingerprints = (projectRoot: string, stories: Stories, configDir?: string): Prints => trace(projectRoot, stories, configDir).prints;

/** A short hash over a story file and everything it imports from the project. Empty when the file isn't there. */
export const fingerprint = (projectRoot: string, importPath: string): string => tracer(projectRoot)(importPath).print;

/* ---------- The dev server's address ---------- */

export interface ServerNote {
  /** Such as "http://127.0.0.1:6006", without a slash at the end. */
  url: string;
  pid: number;
  /** The journeys folder, relative to the project. Lets an agent find it when it isn't in .storybook. */
  dir?: string;
}

const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return codeOf(e) === 'EPERM'; } };

/** The dev server that runs for this project, or undefined. A note left by a server that was killed doesn't count. */
export function readServerNote(projectRoot: string): ServerNote | undefined {
  try {
    const { url, pid, dir } = JSON.parse(readFileSync(join(projectRoot, SERVER_NOTE), 'utf8'));
    if (typeof url !== 'string' || !Number.isInteger(pid) || pid <= 0 || !isAlive(pid)) return undefined;
    return { url, pid, ...(typeof dir === 'string' ? { dir } : {}) };
  } catch { return undefined; }
}

export function writeServerNote(projectRoot: string, note: ServerNote) {
  const file = join(projectRoot, SERVER_NOTE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(note));
}

/** Removes the note, unless another dev server has written its own since. */
export function removeServerNote(projectRoot: string, pid: number) {
  if (readServerNote(projectRoot)?.pid === pid) rmSync(join(projectRoot, SERVER_NOTE), { force: true });
}

/* ---------- What the agents are doing ---------- */

/** Notes what this agent works on, so that the canvas can show it. Only for show, so it never gets in the way of the work. */
export function writeAgentNote(projectRoot: string, note: Omit<AgentNote, 'id' | 'at'>) {
  try {
    const dir = join(projectRoot, AGENT_NOTES), file = join(dir, `${process.pid}.json`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify({ ...note, at: Date.now() }));
    renameSync(`${file}.new`, file);
  } catch { /* A read-only folder, for example. */ }
}
export const removeAgentNote = (projectRoot: string) => { try { rmSync(join(projectRoot, AGENT_NOTES, `${process.pid}.json`), { force: true }); } catch { /* It gets old by itself. */ } };

/** The agents that did something in the last two minutes and are still running. Clears away the notes of the others. */
export function readAgentNotes(projectRoot: string, now = Date.now()): AgentNote[] {
  const dir = join(projectRoot, AGENT_NOTES), found: AgentNote[] = [];
  let names: string[] = [];
  try { names = readdirSync(dir).sort(); } catch { return found; }
  for (const file of names) {
    const id = file.match(/^(\d+)\.json$/)?.[1];
    if (!id) continue;
    try {
      const { name, slug, screen, comment, at } = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (now - at > AGENT_SEEN || !isAlive(Number(id))) rmSync(join(dir, file), { force: true });
      else if (typeof name === 'string' && typeof slug === 'string') found.push({ id, name, slug, screen, comment, at });
    } catch { /* Half written, or somebody else's. */ }
  }
  return found;
}

/* ---------- What the team shares about this Storybook ---------- */

const SETTINGS = 'settings.json';

/** The address without the page that happened to be open: "https://ui.example.com/?path=/story/x" becomes "https://ui.example.com/". */
export function cleanAddress(text: unknown): string {
  const given = typeof text === 'string' ? text.trim() : '';
  if (!given) return '';
  if (given.length > 2000) throw new Error('That address is too long.');
  let url: URL | undefined;
  try { url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(given) ? given : `https://${given}`); } catch { /* said below */ }
  if (!url || !/^https?:$/.test(url.protocol) || !/[.:]/.test(url.host) || url.username || url.password) throw new Error('That isn\'t a web address. It should look like https://storybook.example.com');
  if (/^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/i.test(url.hostname)) throw new Error('That address only works on your own computer. Use the one where your built Storybook is online.');
  return url.origin + url.pathname.replace(/(index|iframe)\.html$/, '').replace(/\/*$/, '/');
}

function readSettings(dir: string): Record<string, unknown> {
  const file = join(dir, SETTINGS), stat = lookAt(file);
  if (!stat) return {};
  let v: unknown;
  try { if (stat.isFile()) v = JSON.parse(readFileSync(file, 'utf8')); } catch { /* said below */ }
  // Somebody's own notes or a merge conflict can be in it, so it is never written over.
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`"${SETTINGS}" in your journeys folder can't be read, so nothing was saved. Fix that file, then try again.`);
  return v as Record<string, unknown>;
}
/** Changes what it is given and leaves the rest. A setting without a value is taken out. */
function writeSettings(dir: string, change: Record<string, unknown>) {
  const next = Object.fromEntries(Object.entries({ ...readSettings(dir), ...change }).filter(([, v]) => v !== undefined));
  if (!Object.keys(next).length) rmSync(join(dir, SETTINGS), { force: true });
  else { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, SETTINGS), `${JSON.stringify(next, null, 2)}\n`); }
}
export function readOnline(dir: string): string | undefined { try { return cleanAddress(readSettings(dir).online) || undefined; } catch { return undefined; } }

/** Keeps it next to the journeys, so the whole team gets it through git. */
export function writeOnline(dir: string, text: unknown): string | undefined {
  const online = cleanAddress(text) || undefined;
  writeSettings(dir, { online });
  return online;
}

const projectOf = ({ project }: Record<string, unknown>) => (typeof project === 'string' && /^[\w-]{16,40}$/.test(project) ? project : undefined);
export function readProject(dir: string): string | undefined { try { return projectOf(readSettings(dir)); } catch { return undefined; } }

/** Tells this project's links with a password apart from another project's. It is random and opens nothing, so it can be in git. */
export function ensureProject(dir: string): string {
  const known = projectOf(readSettings(dir));
  if (known) return known;
  const project = randomUUID();
  writeSettings(dir, { project });
  return project;
}
