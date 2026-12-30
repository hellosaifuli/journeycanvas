/** What a link with a password holds: one file with a frozen copy of every screen. See docs/hosted-links.md. */
import type { Journey, Prints } from '../journey';

export interface Bundle {
  v: 1;
  slug: string;
  journey: Journey;
  prints: Prints;
  /** Without importPath, which shows the project's folders. */
  stories: Record<string, { id: string; title: string; name: string }>;
  /** Story id to a full HTML document. Pictures and fonts are written as jc-asset:<hash>. */
  screens: Record<string, string>;
  /** Hash to a data: address. */
  assets: Record<string, string>;
}

export const ASSET = 'jc-asset:';
export const MAX_PACKED = 20 * 1024 * 1024;
export const MAX_OPEN = 80 * 1024 * 1024;
export const MAX_SCREENS = 100;
export const MIN_PASSWORD = 8;
