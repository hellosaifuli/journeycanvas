/** The messages between the canvas page and Storybook's dev server. */
import type { Journey, Prints } from './journey';

export const ADDON = 'journey-canvas';
/** Storybook only shows an addon page for a path with two parts, so the slash at the end matters. */
export const PAGE_URL = '/journeys/';
/** Where the static build serves the journeys from, relative to Storybook's address. */
export const STATIC_FILE = 'journey-canvas/journeys.json';
/** Where the dev server notes its address, so that an agent can find it. Relative to the project. */
export const SERVER_NOTE = 'node_modules/.cache/journey-canvas/server.json';
/** Where each running agent notes what it is working on, one file per agent. Relative to the project. */
export const AGENT_NOTES = 'node_modules/.cache/journey-canvas/agents';

export const EVENT = {
  /** page to server, no payload. Answered with STATE. */
  LOAD: `${ADDON}/load`,
  /** server to page: Snapshot */
  STATE: `${ADDON}/state`,
  /** page to server: { ask, slug, patch, was? }. Answered with JOURNEY. With `was`, for comments from a client link, it is fitted to what is in the file by now. */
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
  /** page to server: { ask, online }. Keeps the address where the team's Storybook is online. Answered with ONLINE. */
  SET_ONLINE: `${ADDON}/set-online`,
  /** server to page: { ask?, online } */
  ONLINE: `${ADDON}/online`,
  /** page to server: { ask }. Gives this project an id if it has none yet. Answered with PROJECT. */
  NEED_PROJECT: `${ADDON}/need-project`,
  /** server to page: { ask?, project } */
  PROJECT: `${ADDON}/project`,
  /** page to server: Pointer. Passed on to every open page as POINTERS, because pages can't reach each other. */
  POINTER: `${ADDON}/pointer`,
  /** server to page: Pointer, from one of the open pages. */
  POINTERS: `${ADDON}/pointers`,
  /** server to page: { agents: AgentNote[] }. The agents that did something in the last two minutes. */
  AGENTS: `${ADDON}/agents`,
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
  /** Where the team's Storybook is online, for links that work for everybody. */
  online?: string;
  /** Which project this is, for its links with a password. Made together with the first one. */
  project?: string;
}

/** Where somebody's mouse is on a canvas, in canvas units. */
export interface Pointer {
  /** Of the page, not the person: somebody can have two windows open. */
  id: string;
  name: string;
  slug?: string;
  /** Left out when the mouse isn't on the canvas. */
  at?: { x: number; y: number };
  /** Asks the other pages to say that they are here. */
  hello?: boolean;
  gone?: boolean;
}

/** What an agent did last. */
export interface AgentNote {
  id: string;
  name: string;
  slug: string;
  screen?: string;
  comment?: string;
  at: number;
}

/** Agents think between two steps, so they stay in sight for a while. */
export const AGENT_SEEN = 120_000;

export interface JourneyMessage {
  slug: string;
  journey: Journey | null;
  /** Set instead of a journey when the file on disk can't be read. */
  broken?: string;
  /** The `ask` id of the message that caused this, so the sender can tell its own change apart. */
  ask?: string;
}
