/** The name an agent signs with, from what its app calls itself in the MCP handshake. */
const NAMES: [RegExp, string][] = [
  [/^claude-code\b/i, 'Claude Code'],
  [/^claude\b/i, 'Claude'],
  [/^cursor\b/i, 'Cursor'],
  [/^grok/i, 'Grok Build'],
  [/^codex\b/i, 'Codex'],
  [/^gemini/i, 'Gemini CLI'],
  [/^antigravity\b/i, 'Antigravity'],
  [/^visual[ -]studio[ -]code\b|^vscode\b/i, 'VS Code'],
  [/^github-copilot\b/i, 'GitHub Copilot'],
  [/^windsurf\b/i, 'Windsurf'],
  [/^devin\b/i, 'Devin'],
];

export function signature(client?: string): string {
  const name = client?.replace(/\s+/g, ' ').trim().slice(0, 60) || 'AI agent';
  return NAMES.find(([match]) => match.test(name))?.[1] ?? name;
}
