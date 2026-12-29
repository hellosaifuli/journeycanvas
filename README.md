# Journey Canvas

A Storybook addon that connects your coded screens into user journeys. See the whole path on one canvas, find the screens nobody built, then comment on it and approve it.

![The canvas inside Storybook, with nine connected screens and two comments](https://raw.githubusercontent.com/hellosaifuli/journeycanvas/main/docs/canvas.png)

- **Connect.** Drag stories from Storybook's sidebar onto a canvas and draw lines between them. The cards are your real, working stories, not pictures.
- **Play.** Walk through the journey one screen at a time. Pressing the real button on a screen moves you on.
- **Find what's missing.** See screens that aren't built, screens that lead nowhere, and loading, empty and error states nobody covered.
- **Comment and approve.** An approval covers the code as it is now. When the code behind a screen changes, the approval shows as out of date and names the screen.
- **Bring your own AI agent.** Claude Code, Codex, VS Code Copilot and others can draft journeys and work through comments. They get no tool for approving.

Journeys are small files in your repo, so they go through pull requests like the rest of your code. There is no account and nothing leaves your computer.

## Install

```sh
npx storybook add storybook-addon-journey-canvas
```

You need Storybook 10.6 or 11, and Node 20.19 or later. It's tested with React and Vite.

To add it by hand, run `npm install -D storybook-addon-journey-canvas` and put it in `.storybook/main.ts`:

```ts
export default defineMain({
  // ...
  addons: ['storybook-addon-journey-canvas'],
});
```

Start Storybook and press **Journeys** in the toolbar, or the J key.

## Make your first journey

1. Give it a name and say if the screens are for desktop, tablet or phone.
2. Drag stories from the sidebar onto the canvas, or press **Add screens**.
3. Drag the red dot on a screen to the next screen. Pick the button that leads there, and play mode will react to that button.
4. Drag the red dot to an empty spot to plan a screen that isn't built yet.
5. Press **Play** to walk through it.

| Key | What it does |
| --- | --- |
| J | Opens your journeys |
| C | Comment on a screen |
| P | Play |
| Arrow keys | Move the chosen screen, or the canvas |
| Delete | Remove what is chosen |
| Ctrl Z, Ctrl Shift Z | Undo, redo (Cmd on a Mac) |
| 0, + and - | Show every screen, zoom in, zoom out |
| Esc | Stop playing or commenting |

## Where it keeps things

Each journey is one file, `.storybook/journeys/<name>.journey.json`, with one line per screen, connection and comment. That keeps pull requests easy to read, and two people can work on the same journey without many conflicts.

To keep them somewhere else:

```ts
addons: [{ name: 'storybook-addon-journey-canvas', options: { dir: 'design/journeys' } }]
```

`storybook build` puts the journeys in the built Storybook, where people can look, play and read comments but not change anything.

## Connect an AI agent

Open **AI agents** on the canvas and copy the setup for your app. [The full guide](https://github.com/hellosaifuli/journeycanvas/blob/main/docs/agents.md) has every app, several agents at once, and what to do when something goes wrong.

## Good to know

- **Approvals are a record, not a lock.** An approval is a line in a file, signed with the person's git name. Anyone who can edit your repo can edit that file, and so can an agent that writes files directly. Review changes to journey files in the pull request, as you do with code.
- **What makes an approval out of date.** The addon follows the imports from the story file: relative paths, and aliases in `tsconfig.json`. It doesn't see aliases that are only in the Vite config, `import.meta.glob`, or code in `node_modules` and other packages of a monorepo. Every story in one file shares one check, so changing the file marks them all.
- **Cards are live.** A journey with 40 screens loads 40 small Storybook frames. They load four at a time, and only when you scroll near them.
- **Whole screens work best.** If your Storybook has only small parts such as buttons and inputs, write a story for each page first, or plan the pages on the canvas.

## Work on the addon

```sh
npm install
npm --prefix example install
npm run build        # Storybook reads the built files, so build again and restart it after a change
npm run example      # the sample app on http://localhost:6006
npm test             # the parts, one by one
npm run test:e2e     # a real browser, doing what a person does
```

`site/` is the marketing website: plain HTML, CSS and JavaScript with no build step. Every push to `main` puts it live.

The sample app follows [Jetsnack](https://github.com/android/compose-samples), a sample by Google (Apache License 2.0).

## License

MIT
