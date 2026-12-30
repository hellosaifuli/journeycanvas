# Changes

## 0.3.2

- Journeys and Play show up in a window as narrow as a phone. In Storybook 10 the page was blank there.
- Undo takes back only your own change. A note, comment or line that a teammate added since stays. Undo also still works after you opened a story and came back.
- Changes you make while Storybook is stopped are kept and saved when it runs again.
- Screens follow the theme, language and other settings that you choose in Storybook's toolbar, and a copied link carries them.
- A comment stays on what it is about when the page is scrolled. Half-written comments and replies are kept, line breaks show, and web addresses can be pressed.
- An approval also notices the size of the screens and the styles for all stories in `.storybook/preview`. Approvals from before this version still hold.
- When a story file has an error, Missing and Approval say that they can't be checked and which file it is.
- A link to a journey that isn't there says so instead of opening another one.
- When you connect two screens, the buttons in a drawer, dialog or table are offered too.
- A story that focuses itself no longer takes the keyboard away from you.
- Play: the name of the current screen always shows, you can press an earlier one, and it asks which way when one button leads to two screens. The keys also work after you pressed something on the screen.
- What's missing suggests the story for the right screen size, and knows more names for loading, empty and error states.

## 0.3.1

- A simpler toolbar: Review, Share and Play. What's missing, comments and approval are tabs in one panel.
- **Add screens** is in the tools under the canvas. **Tidy up**, **AI agents** and **Delete** are in the ⋯ menu beside the journey's name.
- The addon shows what is coming next: client links with a password, and version history.
- An approval now notices changes in files that are imported through `imports` in `package.json`.
- The page is no longer blank when Storybook's sidebar is hidden.
- The keyboard: C, P and undo work as soon as the page opens. The tools of a screen are one Tab away from it, and menus close when Tab leaves them. The focus stays in the panel after Resolve or Approve. Delete only removes a screen when that screen is chosen and has the focus.
- You can bring back a deleted comment. Escape keeps a half written reply. A journey's new name is kept when you press beside the menu.
- A component can be dragged from Storybook's sidebar slowly too.
- In a narrow window, the panel makes room for the screen it shows you.
- The setup for VS Code uses `.mcp.json`, which Copilot reads now.
- Copying a link twice no longer leaves an error in the browser's console.

## 0.2.2

- The first version on npm: the canvas, real size, play, what's missing, comments, approval, live pointers, share links and AI agents.
