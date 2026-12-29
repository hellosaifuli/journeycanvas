/** The messages between the canvas page and Storybook's dev server. */
import type { Journey, Prints } from './journey';

export const ADDON = 'journey-canvas';
/** Storybook only shows an addon page for a path with two parts, so the slash at the end matters. */
export const PAGE_URL = '/journeys/';
/** Where the static build serves the journeys from, relative to Storybook's address. */
export const STATIC_FILE = 'journey-canvas/journeys.json';
/** Where the dev server notes its address, so that an agent can find it. Relative to the project. */
export const SERVER_NOTE = 'node_modules/.cache/journey-canvas/server.json';

export const EVENT = {
  /** page to server, no payload. Answered with STATE. */
  LOAD: `${ADDON}/load`,
  /** server to page: Snapshot */
  STATE: `${ADDON}/state`,
  /** page to server: { ask, slug, patch }. Answered with JOURNEY. */
  PATCH: `${ADDON}/patch`,
  /** page to server: { ask, name, size }. Answered with JOURNEY. */
  CREATE: `${ADDON}/create`,
  /** page to server: { ask, slug }. Removes the file. Answered with JOURNEY, journey: null. */
  REMOVE: `${ADDON}/remove`,
  /** page to server: { ask, slug }. Brings back a journey removed in this run. Answered with JOURNEY. */
  RESTORE: `${ADDON}/restore`,
  /** page to server: { ask, slug, by }. One approval per person. Answered with JOURNEY. */
  APPROVE: `${ADDON}/approve`,
  /** page to server: { ask, slug, by }. Takes that person's approval back. Answered with JOURNEY. */
  WITHDRAW: `${ADDON}/withdraw`,
  /** server to page: JourneyMessage. Sent to every open page after any change, including a change made on disk. */
  JOURNEY: `${ADDON}/journey`,
  /** server to page: { prints }. Sent when code behind a story changes. */
  PRINTS: `${ADDON}/prints`,
  /** server to page: { ask?, slug?, message } */
  ERROR: `${ADDON}/error`,
} as const;

export interface Snapshot {
  journeys: Record<string, Journey>;
  /** Journey files that could not be read, by slug, with the reason. */
  broken: Record<string, string>;
  prints: Prints;
  /** The name to sign comments with, from git. Empty in a static build. */
  user: string;
}

export interface JourneyMessage {
  slug: string;
  journey: Journey | null;
  /** Set instead of a journey when the file on disk can't be read. */
  broken?: string;
  /** The `ask` id of the message that caused this, so the sender can tell its own change apart. */
  ask?: string;
}
