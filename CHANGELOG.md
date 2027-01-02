# Changes

## 0.5.0

- **A link for clients who can't open your Storybook.** Press Share, sign in with GitHub and make the link. Your client can look, play, comment and approve. It's free: one link at a time, online for 30 days. The addon uploads still copies of the screens, without your code.
- Without an account everything else works as before, and nothing is sent anywhere.

## 0.4.0

- **A canvas that works like Figma and Framer.** The tools are at the bottom: move, hand, connect, comment and add screens. Drag on the background to choose several screens, hold Space or scroll to move, and use the shortcuts you know: V, H, C, Shift 1, Alt and drag, Ctrl D, copy and paste. Screens snap to each other and to equal gaps. A right press opens a menu.
- **A panel on the right** for what is chosen: its name, story and size, where it leads, and its comments. With nothing chosen it lists every screen. Several screens can be lined up and spaced evenly.
- **A first page for new people.** It finds the screens in your Storybook and starts a journey with them. A short list, Get started, ticks itself while you go, and the ? has help and every shortcut.
- **Lines are things you can choose.** Delete removes one, and its end can be dragged to another screen. With the Connect tool, press one screen and then the next.
- Comments are written beside their pin.
- J also closes the addon again, and it opens where you were. The arrow at the top says where it leads: Stories.
- Play and Stop are the same button. An arrow without a button is followed when you press something with the name of the next screen.
- Screens can have their own name, and names stay readable when you zoom out.
- When the size of a journey changes, its screens move along instead of lying on each other. A story made for phones gets a phone's size in a desktop journey too.
- States you could add, such as loading and empty, are ideas now. They no longer count as missing.
- An arrow key moves a screen by 1, and with Shift by 10. The keys 0 and 1 still show every screen and the real size.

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
