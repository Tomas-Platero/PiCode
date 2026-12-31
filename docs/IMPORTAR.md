# 📥 Importing from other programs

> *"importar desde Claude Code, Codex y Cursor"* · *"añade más importas como hermes, zed, etc no?"* — 2026-12-31

*Settings › Import*, the first-run wizard and *PiCode: Import…* open the same window. It offers, item by item, what PiCode doesn't
have yet from the terminal agent, VS Code, VSCodium, **Claude Code, Codex, Cursor, Hermes, Zed, OpenCode, Gemini CLI, Windsurf
and GitHub Copilot**. Only the programs on this computer are listed. The first setup looks for them after *Other apps* is chosen, never before.

## What comes from each one

| | Claude Code | Codex | Cursor |
| --- | --- | --- | --- |
| Your instructions | `CLAUDE.md` | `AGENTS.md` | No: Cursor keeps them in its account |
| Skills | `skills` | `skills` | `skills` |
| Agents | `agents/*.md` | `agents/*.toml` | `agents/*.md` |
| Commands | `commands/*.md` | `prompts/*.md` | `commands/*.md` |
| MCP servers | `~/.claude.json` | `config.toml` | `mcp.json` |

| | Hermes | Zed | OpenCode |
| --- | --- | --- | --- |
| Your instructions | What it knows about you (`memories/USER.md`) | `AGENTS.md` | `AGENTS.md` |
| Skills | Yours, not the ones it brings | Shared ones (see below) | `skills` |
| Agents | No | No | `agents/*.md` |
| Commands | No | No | `commands/*.md` |
| MCP servers | `config.yaml` | `settings.json` | `opencode.json` |

| | Gemini CLI | Windsurf | GitHub Copilot |
| --- | --- | --- | --- |
| Your instructions | `GEMINI.md` | `memories/global_rules.md` | `copilot-instructions.md` and `instructions` |
| Skills | `skills` | `skills` | `skills` |
| Agents | `agents/*.md` | No | `agents/*.agent.md` |
| Commands | `commands/*.toml` | `global_workflows/*.md` | No |
| MCP servers | `settings.json` | `mcp_config.json` | `mcp-config.json` |

Only what each program has for **all projects**, in its folder in the person's home (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `HERMES_HOME`, `OPENCODE_CONFIG_DIR`, `GEMINI_CLI_HOME` and `COPILOT_HOME` are respected).

## Rules

- **Nothing changes in the other program**, and what PiCode already has stays as it is.
- **Sign-ins are never read.** An MCP server can carry a key of its own: the row says *Includes its key*, and the key is never shown.
- **Keys kept elsewhere don't come over.** Hermes keeps them in its `.env`, which is never read: the server arrives with the name of the variable, and the key has to be set in PiCode.
- **An agent never gains tools.** In OpenCode, a tool that asks first or works only for some uses is left out. Each one is translated to PiCode's; those without an equivalent are left out, and an agent left with none can only read. The model it used stays behind, so it uses the chat's.
- **Not offered:** what Gentle AI wrote for that program (PiCode has its own), the servers PiCode already runs, those using the old SSE connection, commands with the name of one of PiCode's, plugins, and what belongs to one project.
- Skills in `~/.agents/skills`, which Codex, Cursor, Zed, Gemini CLI and others share, aren't in the list because PiCode already uses them from there.

## Code

`extensions/picode/src/import-assistants.ts` (the nine programs), `import-toml.ts` and `import-yaml.ts` (their files), `import-catalog.ts` (the
terminal agent and VS Code) and `resources/onboarding/import.js` (the window). Decision: ADR-068.
