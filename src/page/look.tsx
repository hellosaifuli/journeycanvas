/** The colour and the little icon of each screen, so that a line is easy to follow to where it goes. */
import type { ComponentType } from 'react';
import { AlertIcon, BasketIcon, CalendarIcon, CogIcon, CompassIcon, ComponentIcon, CreditIcon, DocListIcon, HomeIcon, KeyIcon, SearchIcon, SyncIcon, UserIcon } from './icons';
import { stateOf } from '../journey';
import type { Journey, Screen, Stories } from '../journey';

/* White text on each of these has a contrast of 4.5 or more. */
const COLORS = ['#d0356f', '#2a6bdc', '#c24e00', '#14804f', '#8450e0', '#956800', '#0b7f8c'];
export const MISSING = '#c9290a';

/** A colour per screen, in the order of the file. A screen that isn't built is always red. */
export const colorsOf = (j: Journey) => new Map(j.screens.map((s, i) => [s.id, s.missing ? MISSING : COLORS[i % COLORS.length]]));

const BY_NAME: [RegExp, ComponentType<{ size?: number }>][] = [
  [/search|find|filter|results?\b/i, SearchIcon],
  [/explore|discover|browse|map\b/i, CompassIcon],
  [/home|dashboard|landing|start|welcome/i, HomeIcon],
  [/event|date|calendar|booking|schedule|delivery/i, CalendarIcon],
  [/cart|basket|bag\b|checkout|shop|store/i, BasketIcon],
  [/pay|card|billing|invoice|price|pricing|plan/i, CreditIcon],
  [/sign ?(in|up)|log ?(in|on)|register|password|verify|auth/i, KeyIcon],
  [/ticket|order|receipt|history|list/i, DocListIcon],
  [/account|profile|user|team|member|people/i, UserIcon],
  [/setting|preference|config/i, CogIcon],
];

export function iconOf(s: Screen, name: string, stories: Stories): ComponentType<{ size?: number }> {
  if (s.missing) return AlertIcon;
  const story = s.story ? stories[s.story] : undefined;
  if (story && stateOf(story) === 'loading') return SyncIcon;
  return BY_NAME.find(([match]) => match.test(name))?.[1] ?? ComponentIcon;
}
