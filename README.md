# Journey Canvas

A Storybook addon that connects your coded screens into user journeys. See the whole path on one canvas, find the screens nobody built, then comment on it and approve it.

![The canvas inside Storybook, with nine connected screens and two comments](https://raw.githubusercontent.com/hellosaifuli/journeycanvas/main/docs/canvas.png)

## What you get

| | |
| --- | --- |
| **Canvas** | Your real, working stories on one canvas, joined by lines. Phone, tablet and desktop screens together. It has the tools and shortcuts you know from Figma and Framer. |
| **Real size** | Press a screen twice to see it at its real size, and again to go back. |
| **Play** | Walk through the journey. Pressing the real button on a screen moves you on. |
| **What's missing** | Screens nobody built, screens that aren't connected, and loading, empty and error states that were left out. |
| **Comments** | Press a spot on a screen and write there. Reply, and mark it done. |
| **Approval** | It covers the code as it is now. When the code or the size of a screen changes, the approval is out of date and names the screen. |
| **Together** | See the named pointers of teammates who have the same Storybook open. |
| **Share** | Copy a link that opens the journey in your online Storybook, to look at and play. |
| **AI agents** | Claude Code, Codex, VS Code Copilot and others, several at once. They draft journeys, find gaps and work through comments. They get no tool for approving. |
| **Your files** | Journeys are small files in your repo, so they go through pull requests. No account, and the addon sends nothing anywhere unless you make a client link. |

All of it is free.

For clients who can't open your Storybook there is a **client link**, with a free account: one at a time, online for 30 days. They comment and approve there. **Coming soon:** a paid [Team plan](https://journeycanvas.hellosaiful.com/#pricing) with passwords, versions, teammates, and the clients' comments back in your Storybook.

## Install

```sh
npx storybook add storybook-addon-journey-canvas
```

You need Storybook 10.6 or 11. Storybook 11 itself needs Node 22.12 or later, and Storybook 10.6 also runs on Node 20.19. On an older Storybook, run `npx storybook@latest upgrade` first. It's tested in React projects with Vite, Next.js and webpack.

To add it by hand, run `npm install -D storybook-addon-journey-canvas` and put it in `.storybook/main.ts`:

```ts
export default defineMain({
  // ...
  addons: ['storybook-addon-journey-canvas'],
});
```

Start Storybook and press **Journeys** in the toolbar, or the J key. J also closes it again, and brings you back to the journey you had open.

## Make your first journey

1. Give it a name and say if the screens are for phone, tablet or desktop. The screens in your Storybook are ticked already, so untick what you don't need.
2. Drag the blue dot on a screen to the next screen. Pick the button that leads there, and play mode will react to that button.
3. Drag the dot to an empty spot to plan a screen that isn't built yet.
4. Press **Play** to walk through it. A page that is taller than its card scrolls there.
5. Press **Review** to see what's missing, answer comments and approve it.

A short list, **Get started**, ticks itself while you go. Add more screens from the sidebar, or with **Add screens**.

| Key | What it does |
| --- | --- |
| J | Open and close your journeys |
| V, H, X, C | Move, hand, connect, comment |
| F, P | Add screens, play |
| Hold Space and drag, or scroll | Move the canvas |
| Ctrl and scroll, + and - | Zoom |
| Shift 1, Shift 2, Shift 0 | Show every screen, the chosen ones, or the real size |
| Drag on the background, or Shift and press | Choose several screens |
| Alt and drag, Ctrl D | Copy a screen |
| Arrow keys, with Shift for bigger steps | Move what is chosen |
| Delete | Remove what is chosen |
| Ctrl Z, Ctrl Shift Z | Undo, redo |

On a Mac, Ctrl is Cmd. The **?** on the canvas has the whole list.

## Where it keeps things

Each journey is one file, `.storybook/journeys/<name>.journey.json`, with one line per screen, connection and comment. That keeps pull requests easy to read, and two people can work on the same journey without many conflicts.

To keep them somewhere else:

```ts
addons: [{ name: 'storybook-addon-journey-canvas', options: { dir: 'design/journeys' } }]
```

`storybook build` puts the journeys in the built Storybook, where people can look, play and read comments but not change anything.

## Share a journey

Press **Share**, fill in where your built Storybook is online, and copy the link. It opens the journey in a view only version: people can look, play it and read comments. The address is saved in `.storybook/journeys/settings.json`, so your team only fills it in once.

You put the built Storybook online yourself, for example on Vercel, Netlify or Chromatic. The link has no password of its own. If your host can protect a site with one, use that.

To work on one canvas together, start Storybook at your computer's own network address, for example `storybook dev -p 6006 --host 192.168.1.20`, and send a teammate the network address it prints. They fill in their name, and you see each other's pointers. Everybody on your network can open and change it while it runs. Don't use `--host 0.0.0.0`: Storybook then answers under any name, so a website you visit could reach it too. An AI agent gets a pointer too, on the screen or comment it is working on.

### A link for clients

Under **Share** you can also make a link that opens without your Storybook. Sign in with GitHub in the tab that opens, then press the button to make the link. The addon uploads a still copy of each screen, without your code or its scripts, and your client can look, play, comment and approve. Anybody who has the link can open it, so don't put secrets in the screens. You see and delete your links in [your account](https://journeycanvas.hellosaiful.com/account).

## Connect an AI agent

Open the ⋯ menu beside the journey's name, choose **AI agents**, and copy the setup for your app. [The full guide](https://github.com/hellosaifuli/journeycanvas/blob/main/docs/agents.md) has every app, several agents at once, and what to do when something goes wrong.

## Good to know

- **Approvals are a record, not a lock.** An approval is a line in a file, signed with the person's git name, or with the name that a teammate on your network typed in. Anyone who can edit your repo can edit that file, and so can an agent that writes files directly. Review changes to journey files in the pull request, as you do with code.
- **What makes an approval out of date.** The addon follows the imports from the story file: relative paths, aliases in `tsconfig.json`, and `imports` in `package.json`. `.storybook/preview` and what it imports are checked apart from the screens, as "Styles for all screens". The size of the screens counts too. It doesn't see aliases that are only in the Vite config, `import.meta.glob`, or code in `node_modules` and other packages of a monorepo. Every story in one file shares one check, so changing the file marks them all.
- **Cards are live.** A journey with 40 screens loads 40 small Storybook frames. They load four at a time, and only when you scroll near them.
- **Whole screens work best.** If your Storybook has only small parts such as buttons and inputs, write a story for each page first, or plan the pages on the canvas.

## What changed

Every version is in the [list of changes](https://github.com/hellosaifuli/journeycanvas/blob/main/CHANGELOG.md). If something doesn't work, [open an issue](https://github.com/hellosaifuli/journeycanvas/issues).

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
