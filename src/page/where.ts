/** Whether this is Storybook on the person's own computer, and not one that a colleague runs or that is online. */
export const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\]|0\.0\.0\.0|.+\.localhost)$/i.test(globalThis.location?.hostname ?? '');
