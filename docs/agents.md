# Connect an AI agent

An AI agent can draft journeys from your code, find missing screens, and work through the comments people leave on the canvas. You can connect several agents at the same time.

It works with Claude Code, Cursor, VS Code Copilot, Codex, Gemini CLI, Antigravity CLI, Windsurf, and any other app that supports MCP, the common way to give an agent tools.

## Before you start

1. Install the addon in your project, so that `storybook-addon-journey-canvas` is in its `package.json`.
2. Start Storybook. Agents need it running to see your screens and to draft journeys. They can still read journeys and work through comments without it. If you keep your journeys in another folder than `.storybook/journeys`, agents only find them while Storybook runs.

## Set it up

Do this once per project. All of these setups live in a file inside your project, so you can commit it and your team gets it too. If the file already exists, add the `journey-canvas` part next to what is there.

### Claude Code

Run this in your project folder:

```sh
claude mcp add --scope project journey-canvas -- npx -y storybook-addon-journey-canvas
```

Start Claude Code, approve the server when it asks, and check it with `/mcp`.

### Cursor (now Grok Build)

Cursor became Grok Build in November 2026. It still uses the `.cursor` folder. Save this as `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "journey-canvas": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "storybook-addon-journey-canvas", "--dir", "${workspaceFolder}"]
    }
  }
}
```

Open **Customize** in the sidebar and check that journey-canvas is switched on.

### VS Code (Copilot)

Save this as `.mcp.json` in your project folder. It's the same file that Claude Code uses, so if you set that up already, you're done.

```json
{
  "mcpServers": {
    "journey-canvas": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "storybook-addon-journey-canvas"]
    }
  }
}
```

VS Code may ask if you trust the server before it starts. An older setup in `.vscode/mcp.json` belongs to a part of VS Code that goes away in February 2027.

### Codex CLI

Save this as `.codex/config.toml`:

```toml
[mcp_servers.journey-canvas]
command = "npx"
args = ["-y", "storybook-addon-journey-canvas"]
```

Codex only reads this file in projects that you trust. Check it with `/mcp`.

### Gemini CLI

Save this as `.gemini/settings.json`:

```json
{
  "mcpServers": {
    "journey-canvas": {
      "command": "npx",
      "args": ["-y", "storybook-addon-journey-canvas"]
    }
  }
}
```

Run `gemini trust` in the project once, then check it with `/mcp`. In June 2026 Google moved free, Pro and Ultra accounts to Antigravity CLI, so use the next setup if you have one of those.

### Antigravity CLI

Save the same JSON as for Gemini CLI as `.agents/mcp_config.json`. Start `agy` in the project and check it with `/mcp`.

### Windsurf (now Devin Desktop)

Save the same JSON as for Gemini CLI as `.devin/mcp_config.json`. Open **Customize**, choose **MCPs**, and check that journey-canvas is switched on.

## Things to ask

- "Look at the routes in this app and draft the main journeys on the canvas."
- "Which screens are missing from the checkout journey?"
- "Work through the open comments on the canvas, one at a time."
- "Build the missing screens in the sign up journey, then put them on the canvas."

The server also comes with a ready-made prompt called `draft_journey_from_app`. Apps that support MCP prompts show it in their command list.

## What an agent can and can't do

It can:

- draft new journeys, and edit the ones that are there
- find screens and states that are missing
- see where on the screen a comment points, also when the page was scrolled down
- take a comment, reply to it, and resolve it with a note about what changed

It can't:

- **Approve a journey.** Only a person can, on the canvas.
- **Resolve a comment without saying what it changed.** The note shows up as a reply, so you can check it.
- **Remove a screen that has open comments.**

Every reply an agent writes is signed with the name of its app, such as "Claude Code", and marked as written by an agent.

## Several agents at once

Before an agent works on a comment, it takes it. Other agents then leave that comment alone. If the agent stops halfway, the comment is free again after 30 minutes.

Two agents can edit the same journey. Each edit changes only the parts it is about, so they don't undo each other's work.

## If something goes wrong

**"Storybook isn't running for this project."** Start Storybook. If it runs at another address, add it to the arguments: `"--url", "http://localhost:7007"`.

**"There is no .storybook folder."** The agent's app started the server in another folder. Add your project folder to the arguments: `"--dir", "/path/to/your/project"`. In a monorepo, point it at the package that has the `.storybook` folder.

**Your Storybook folder has another name.** Add `"--config-dir", "path/to/folder"`. The path starts from your project folder.

## Where these setups come from

Checked on 30 December 2026 against each app's own docs: [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor, now Grok Build](https://docs.grok.com/build/agents-window/mcp), [VS Code](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), [Codex](https://learn.chatgpt.com/docs/extend/mcp), [Gemini CLI](https://geminicli.com/docs/tools/mcp-server), [Antigravity CLI](https://www.antigravity.google/docs/cli/mcp), [Devin Desktop](https://docs.devin.ai/cli/extensibility/mcp/configuration).
