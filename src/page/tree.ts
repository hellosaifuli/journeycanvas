/** Groups stories the way Storybook's own sidebar does, so the list on the right reads the same as the one on the left. */
import type { Stories, Story } from '../journey';

export interface Branch { id: string; name: string; kind: 'root' | 'folder' | 'component'; branches: Branch[]; stories: Story[]; open: boolean }

/** Whole screens usually live under one of these names, so they start open. */
const SCREENS = /^(screens?|pages?|views?|templates?|routes?|flows?|layouts?)$/i;

export function storyTree(stories: Stories, find = ''): Branch[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const top: Branch = { id: '', name: '', kind: 'root', branches: [], stories: [], open: true };
  for (const story of Object.values(stories)) {
    const text = `${story.title} ${story.name}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    const path = story.title.split('/').map((p) => p.trim()).filter(Boolean);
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
  return top.branches;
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
