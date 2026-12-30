/** Groups stories the way Storybook's own sidebar does, so the list on the right reads the same as the one on the left. */
import { sizeOfStory, stateOf } from '../journey';
import type { Journey, Size, Stories, Story } from '../journey';

export interface Branch { id: string; name: string; kind: 'root' | 'folder' | 'component'; branches: Branch[]; stories: Story[]; open: boolean }

/** Whole screens usually live under one of these names, so they start open. */
const SCREENS = /^(screens?|pages?|views?|templates?|routes?|flows?|layouts?)$/i;
/** A component can also say it itself, such as "CheckoutPage" or "Sign in screen". */
const SCREEN = /(?:[a-z\d](?:Page|Screen|View)|\s(?:page|screen|view))$/;
const parts = (title: string) => title.split('/').map((p) => p.trim()).filter(Boolean);

const isScreen = ({ title }: Story) => { const path = parts(title); return path.slice(0, -1).some((p) => SCREENS.test(p)) || SCREEN.test(path.at(-1) ?? ''); };

/** The size that most of them have, if any has one. */
function mostOf(sizes: (Size | undefined)[]): Size | undefined {
  const count = { desktop: 0, phone: 0, tablet: 0 };
  for (const size of sizes) if (size) count[size]++;
  const most = (Object.keys(count) as Size[]).sort((a, b) => count[b] - count[a])[0];
  return count[most] ? most : undefined;
}

/** The size most whole screens here are made for, or `or` when their names don't say. */
export const usualSize = (stories: Stories, or: Size = 'desktop'): Size => mostOf(Object.values(stories).filter(isScreen).map(sizeOfStory)) ?? or;

/** The size to start another journey with: the one of the journey that was open last, or else of most journeys. */
export const nextSize = (journeys: Record<string, Pick<Journey, 'size'>>, last = ''): Size | undefined => (Object.hasOwn(journeys, last) ? journeys[last].size : mostOf(Object.values(journeys).map((j) => j.size)));

/**
 * One story for each component that looks like a whole screen, to start a journey with: one for this size, or for none in particular.
 * Its loading or error state only when there is nothing else.
 */
export function likelyScreens(stories: Stories, size: Size): Story[] {
  const found = new Map<string, Story>();
  for (const s of Object.values(stories)) {
    if (!isScreen(s)) continue;
    const was = found.get(s.title), rank = (o: Story) => ((sizeOfStory(o) ?? size) === size ? 0 : 2) + (stateOf(o) ? 1 : 0);
    if (!was || rank(s) < rank(was)) found.set(s.title, s);
  }
  return [...found.values()];
}

export function storyTree(stories: Stories, find = ''): Branch[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const top: Branch = { id: '', name: '', kind: 'root', branches: [], stories: [], open: true };
  for (const story of Object.values(stories)) {
    const text = `${story.title} ${story.name}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    const path = parts(story.title);
    let at = top, open = words.length > 0;
    path.forEach((name, depth) => {
      open ||= SCREENS.test(name);
      const id = path.slice(0, depth + 1).join('/');
      let next = at.branches.find((b) => b.id === id);
      if (!next) at.branches.push(next = { id, name, kind: depth === 0 && path.length > 1 ? 'root' : 'folder', branches: [], stories: [], open: open || depth === 0 });
      at = next;
    });
    if (at.kind === 'folder') at.kind = 'component';
    at.stories.push(story);
  }
  if (words.length) return top.branches;
  // What holds whole screens comes first, all the way open. The rest waits closed, unless nothing here is called a screen.
  const holds = (b: Branch): boolean => { const inside = b.branches.map(holds).some(Boolean) || SCREENS.test(b.name) || SCREEN.test(b.name); if (inside && b.kind !== 'component') b.open = true; return inside; };
  const first = top.branches.filter(holds), rest = top.branches.filter((b) => !first.includes(b));
  if (first.length) for (const b of rest) b.open = false;
  return [...first, ...rest];
}

/** The rows to show, top to bottom. A component with one story takes one row, because opening it would only add a step. */
export type Row = { depth: number; branch: Branch; story?: Story } | { depth: number; branch?: undefined; story: Story };

export function rowsOf(branches: Branch[], isOpen: (b: Branch) => boolean, depth = 0): Row[] {
  return branches.flatMap((branch): Row[] => {
    if (branch.stories.length === 1 && !branch.branches.length) return [{ depth, branch, story: branch.stories[0] }];
    const inside = isOpen(branch) ? [...branch.stories.map((story): Row => ({ depth: depth + 1, story })), ...rowsOf(branch.branches, isOpen, branch.kind === 'root' ? depth : depth + 1)] : [];
    return [{ depth, branch }, ...inside];
  });
}
