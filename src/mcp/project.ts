/** Finds the project, its Storybook folder, and the Storybook that is running for it. */
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { unreadable } from '../journey';
import type { Stories } from '../journey';
import { journeysDir, readServerNote } from '../store';

export interface Options { dir?: string; configDir?: string; url?: string }
export interface Project {
  /** The folder that Storybook runs in, which story paths start from. */
  root: string;
  /** Where the journey files are. */
  dir: string;
  /** Storybook's config folder. */
  config?: string;
  /** The address of the dev server, if it left a note. */
  url?: string;
}

const DEFAULT_URL = 'http://localhost:6006';

function folders(from: string): string[] {
  const up = dirname(from);
  return up === from ? [from] : [from, ...folders(up)];
}

// The main file is what counts: Storybook keeps its own settings in ~/.storybook, which is no project.
const isConfig = (dir: string) => {
  try { return readdirSync(dir).some((f) => /^main\.[cm]?[jt]sx?$/.test(f)); } catch { return false; }
};

const real = (path: string) => { try { return realpathSync.native(path); } catch { return path; } };

/** Looked up on every call, so a server that started too early or in the wrong place can say why. */
export function findProject({ dir, configDir }: Options): Project {
  const from = real(resolve(dir ?? '.'));
  const config = configDir ? real(resolve(from, configDir)) : folders(from).map((d) => join(d, '.storybook')).find(isConfig);
  if (config && isConfig(config)) {
    const above = folders(dirname(config)), journeys = journeysDir(config);
    const home = above.find((d) => existsSync(join(d, 'package.json'))) ?? above[0];
    // The addon can keep journeys in another folder, and only a running Storybook can tell. It may have been
    // started from the top of a monorepo, but there its note could also be about another package.
    for (const root of above) {
      const note = readServerNote(root);
      const dir = note?.dir ? resolve(root, note.dir) : journeys;
      if (note && (root === home || folders(dir).includes(home))) return { root, dir, config, url: note.url };
    }
    return { root: home, dir: journeys, config };
  }
  // The config folder can have any name. A running dev server knows it.
  for (const root of configDir ? [] : folders(from)) {
    const note = readServerNote(root);
    if (note?.dir) return { root, dir: resolve(root, note.dir), config: dirname(resolve(root, note.dir)), url: note.url };
  }
  throw new Error(`${configDir ? `${config} has no Storybook main file.` : `There is no .storybook folder in ${from} or above it.`} Add --dir <project folder>, or --config-dir <path to .storybook>, to this server's arguments in your MCP settings, then reconnect.`);
}

/** Storybook runs, but one of its story files has a mistake in it. */
class Unread extends Error {}

async function readIndex(url: string): Promise<Stories> {
  const answer = await fetch(new URL('index.json', url.replace(/\/*$/, '/')), { signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
  const wrong = answer?.status === 500 ? await answer.text().catch(() => '') : '', files = unreadable(wrong);
  if (files.length) throw new Unread(`Storybook can't read its stories right now, because of an error in ${files.join(' and ')}. Fix it, then try again. ${wrong.split('\n').slice(0, 2).join(' ').slice(0, 300)}`);
  const data: any = answer?.ok ? await answer.json().catch(() => undefined) : undefined;
  if (typeof data?.v !== 'number' || !data.entries || typeof data.entries !== 'object') throw new Error(`no Storybook answered at ${url}`);
  const stories = Object.values<any>(data.entries).filter((e) => e?.type === 'story' && typeof e.id === 'string');
  return Object.fromEntries(stories.map((e) => [e.id, { id: e.id, title: String(e.title), name: String(e.name), importPath: e.importPath, tags: Array.isArray(e.tags) ? e.tags.map(String) : undefined }]));
}

/** The stories of the Storybook that is running, or an error that says how to start it. */
export async function fetchStories({ root, url: noted }: Project, url?: string): Promise<Stories> {
  const problems: string[] = [];
  for (const at of new Set(url ? [url] : noted ? [noted, DEFAULT_URL] : [DEFAULT_URL])) {
    try {
      const stories = await readIndex(at);
      // Port 6006 is a guess, and another project may well be the one that is using it.
      const ours = at === url || at === noted || Object.values(stories).some((s) => s.importPath && folders(root).some((d) => existsSync(join(d, s.importPath!))));
      if (ours) return stories;
      problems.push(`the Storybook at ${at} belongs to another project`);
    } catch (e) {
      if (e instanceof Unread && (at === url || at === noted)) throw e;
      problems.push((e as Error).message);
    }
  }
  throw new Error(`Storybook isn't running for this project (${problems.join(', and ')}). Start it in ${root}, usually with "npm run storybook", then try again. If it runs at another address, add --url <address> to this server's arguments.`);
}
