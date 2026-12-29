/** The addon's list of agents. Until the addon is on npm, its name is left out of the commands. */
import { AGENTS as REAL, STARTERS } from 'addon/agents';

declare const ON_NPM: boolean;
export { STARTERS };
export const AGENTS = ON_NPM ? REAL : REAL.map((a) => ({ ...a, code: a.code.replaceAll('storybook-addon-journey-canvas', '(name shown once it’s on npm)') }));
