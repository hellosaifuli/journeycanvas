/**
 * How to connect each AI agent. The canvas page shows this, so keep it free of Node imports.
 * Checked against each app's own docs on 2026-12-29. The links above each entry are the sources.
 *
 * The command names the package, not its bin: npx runs the copy installed in the project, and
 * if there is none it can only ever download this package, never somebody else's "journey-canvas".
 */
export interface Agent {
  id: string;
  name: string;
  /** What to do with `code`, in one or two plain sentences. */
  how: string;
  code: string;
  /** The file that `code` belongs in. Left out when `code` is a command to run. */
  file?: string;
}

const json = (root: string, lines: string[]) => `{
  "${root}": {
    "journey-canvas": {
${lines.map((l) => `      ${l}`).join(',\n')}
    }
  }
}`;
const STDIO = '"type": "stdio"', NPX = '"command": "npx"', ARGS = '"args": ["-y", "storybook-addon-journey-canvas"]';

export const AGENTS: Agent[] = [
  {
    // https://code.claude.com/docs/en/mcp
    id: 'claude-code',
    name: 'Claude Code',
    how: 'Run this in your project folder. It writes .mcp.json, so your team gets it too. Start Claude Code, approve the server when it asks, and check it with /mcp.',
    code: 'claude mcp add --scope project journey-canvas -- npx -y storybook-addon-journey-canvas',
  },
  {
    // Cursor became Grok Build on 2026-11-30 and kept its .cursor folder.
    // https://forum.cursor.com/t/cursor-is-now-grok-build/179623
    // https://docs.grok.com/build/agents-window/mcp (where https://cursor.com/docs/mcp now leads)
    id: 'cursor',
    name: 'Cursor (now Grok Build)',
    how: 'Save this as .cursor/mcp.json in your project. Then open Customize in the sidebar and check that journey-canvas is switched on.',
    file: '.cursor/mcp.json',
    code: json('mcpServers', [STDIO, NPX, '"args": ["-y", "storybook-addon-journey-canvas", "--dir", "${workspaceFolder}"]']),
  },
  {
    // https://code.visualstudio.com/docs/agents/reference/mcp-configuration
    id: 'vscode',
    name: 'VS Code (Copilot)',
    how: 'Save this as .mcp.json in your project. It’s the same file that Claude Code uses. VS Code may ask if you trust the server before it starts.',
    file: '.mcp.json',
    code: json('mcpServers', [STDIO, NPX, ARGS]),
  },
  {
    // https://learn.chatgpt.com/docs/extend/mcp (where https://developers.openai.com/codex/mcp now leads)
    id: 'codex',
    name: 'Codex CLI',
    how: 'Save this as .codex/config.toml in your project. Codex only reads it in projects that you trust. Check it with /mcp.',
    file: '.codex/config.toml',
    code: `[mcp_servers.journey-canvas]
command = "npx"
args = ["-y", "storybook-addon-journey-canvas"]`,
  },
  {
    // https://geminicli.com/docs/tools/mcp-server
    // Who can still use it: https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/
    id: 'gemini',
    name: 'Gemini CLI',
    how: 'Save this as .gemini/settings.json in your project, run "gemini trust" there once, and check it with /mcp. Google moved free, Pro and Ultra accounts to Antigravity CLI in June 2026.',
    file: '.gemini/settings.json',
    code: json('mcpServers', [NPX, ARGS]),
  },
  {
    // https://www.antigravity.google/docs/cli/mcp
    id: 'antigravity',
    name: 'Antigravity CLI',
    how: 'Save this as .agents/mcp_config.json in your project. Start agy there and check it with /mcp.',
    file: '.agents/mcp_config.json',
    code: json('mcpServers', [NPX, ARGS]),
  },
  {
    // Windsurf became Devin Desktop, and its default agent reads the .devin folder.
    // https://docs.devin.ai/desktop/devin-local/customizations (where https://docs.windsurf.com/windsurf/cascade/mcp now leads)
    // https://docs.devin.ai/cli/extensibility/mcp/configuration
    id: 'windsurf',
    name: 'Windsurf (now Devin Desktop)',
    how: 'Save this as .devin/mcp_config.json in your project. Then open Customize, choose MCPs, and check that journey-canvas is switched on.',
    file: '.devin/mcp_config.json',
    code: json('mcpServers', [NPX, ARGS]),
  },
];

/** Things to ask an agent once it is connected. */
export const STARTERS: string[] = [
  'Look at the routes in this app and draft the main journeys on the canvas.',
  'Which screens are missing from the checkout journey?',
  'Work through the open comments on the canvas, one at a time.',
  'Build the missing screens in the sign up journey, then put them on the canvas.',
];
