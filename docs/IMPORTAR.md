# 📥 Importing from other programs

> *"importar desde Claude Code, Codex y Cursor"* — 2026-12-31

*Settings › Import*, the first-run wizard and *PiCode: Import…* open the same window. It offers, item by item, what PiCode doesn't
have yet from the terminal agent, VS Code, VSCodium, **Claude Code, Codex and Cursor**.

## What comes from each one

| | Claude Code | Codex | Cursor |
| --- | --- | --- | --- |
| Your instructions | `CLAUDE.md` | `AGENTS.md` | No: Cursor keeps them in its account |
| Skills | `skills` | `skills` | `skills` |
| Agents | `agents/*.md` | `agents/*.toml` | `agents/*.md` |
| Commands | `commands/*.md` | `prompts/*.md` | `commands/*.md` |
| MCP servers | `~/.claude.json` | `config.toml` | `mcp.json` |

Only what each program has for **all projects**, in its folder in the person's home (`CLAUDE_CONFIG_DIR` and `CODEX_HOME` are respected).

## Rules

- **Nothing changes in the other program**, and what PiCode already has stays as it is.
- **Sign-ins are never read.** An MCP server can carry a key of its own: the row says *Includes its key*, and the key is never shown.
- **An agent never gains tools.** Each one is translated to PiCode's; those without an equivalent are left out, and an agent left with none can only read. The model it used stays behind, so it uses the chat's.
- **Not offered:** what Gentle AI wrote for that program (PiCode has its own), the servers PiCode already runs, those using the old SSE connection, commands with the name of one of PiCode's, plugins, and what belongs to one project.
- Skills in `~/.agents/skills`, which Codex and Cursor share, aren't in the list because PiCode already uses them from there.

## Code

`extensions/picode/src/import-assistants.ts` (the three programs), `import-toml.ts` (reads Codex's files), `import-catalog.ts` (the
terminal agent and VS Code) and `resources/onboarding/import.js` (the window). Decision: ADR-068.
