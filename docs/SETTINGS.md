# PiCode settings: inventory and target

This document is the map of **every** configuration option in the product: what key it is,
what it's for, where it shows today and where it should show. What's decided here is applied in the
code: the editor Settings tree (`settingsLayout.ts`), what the core declares
(`picodeConfiguration.ts`) and what the extension declares (`extensions/picode/package.json`).

> **Golden rule:** only a setting declared by the **core** enters the Settings tree.
> `settingsEditor2.ts` builds that tree with core groups, so what an
> extension declares stays forever under *Extensions › PiCode*, where nobody finds it. That was the
> reason for moving `picode.updates.check`, `picode.memory.enabled` and `picode.memory.binary` here.

## 1. What's there, key by key

### 1.1 AI and agents

| Key | What it's for | Where it is | Target |
| --- | --- | --- | --- |
| `picode.providers` | AI providers: id, endpoint, dialect and key | Settings › Chat › **Providers** | Chat Settings › *AI providers* |
| `picode.pi.runtime` | Which pi replies: the bundled one or the machine's | Settings › Chat › **Settings** | Chat Settings › *Your Pi* |
| `picode.pi.thinkingLevel` | How much the model reasons (`off`…`max`) | Settings › Chat › Settings | Chat Settings › *Model* |
| `picode.pi.reasoning` | Whether reasoning is written in the chat | Settings › Chat › Settings | Chat Settings › *Model* |
| `picode.pi.disabledTools` | Agent tools turned off by name | Settings › Chat › Settings | Chat Settings › *Tools* |
| `picode.pi.projectMode` | First folder or the whole workspace area | Settings › Chat › Settings | Chat Settings › *Context* |

### 1.2 Context and session

| Key | What it's for | Where it is | Target |
| --- | --- | --- | --- |
| `picode.context.attach` | Send folder, open file and selection with every message | Settings › Chat › Settings | Chat Settings › *Context* |
| `picode.context.mode` | How much travels: `project` / `file` / `selection` | Settings › Chat › Settings | Chat Settings › *Context* |
| `chat.defaultModel` | Model for a new conversation (written by the setup) | Editor settings (not ours) | No changes |

### 1.3 Memory and updates

| Key | What it's for | Where it is now | Target |
| --- | --- | --- | --- |
| `picode.memory.enabled` | Remember decisions and conventions across sessions | **Settings › Chat › Settings** (previously under Extensions) | Settings › *Your agent* › *Memory* |
| `picode.memory.binary` | Path to another memory engine | Settings › Chat › Settings | Settings (infrastructure) |
| `picode.updates.check` | Check for updates in the background | **Settings › Chat › Settings** (previously under Extensions) | Chat Settings › *Updates* |

### 1.5 MCP

| Key | What it's for | Status |
| --- | --- | --- |
| `picode.mcp.servers` | Legacy read of servers | **Hidden** (`included: false`). The live store is `<profile>/mcp.json`, written by the *MCP Servers* page |
| `picode.mcp.enabled` | Legacy switch | **Hidden** (`included: false`) |

They're declared hidden, not deleted: an undeclared key that shows up in `settings.json` produces the
*Unknown Configuration Setting* notice — the editor scolding you for a key it wrote itself.

### 1.6 Internal account state (never in the tree)

`picode.account.sessionEmail`, `.pendingRefreshToken`, `.pendingUid`, `.pendingEmail`,
`.pendingCode`, `.signOutOnStart`, `.signInOnStart`.

They're the handoff between the setup window and the editor. Declared `included: false`: readable by the
code, invisible and not editable for the owner.

### 1.7 Saved state (not settings)

`picode.onboarding.done`, `picode.sessionsBackup.state.v1`, `picode.updates.lastCheck` and the list of
disabled packages live in `globalState`. They aren't moved to configuration.

## 2. Tool permissions: what's already in place

The policy the migration document asked for **is already the editor's** (`chatSettings.ts`), and nothing has to be
configured to have it:

- **Edits** (`chat.tools.edits.autoApprove`): `**/*` approved, with **mandatory confirmation** on
  `**/.git/**`, `package.json`, `Cargo.toml`, `.env`, `*.lock`, project files and those in
  `.vscode/`, `.github/agents/` and `.claude/`.
- **Tools** (`chat.tools.global.autoApprove`): decides whether *everything* is approved on its own. By default,
  no: PiCode asks before running.
- **MCP servers** (`chat.mcp.access`): whether the chat can use MCP servers, and
  `chat.mcp.allowedServers` limits which ones.

### Two deviations, on purpose

1. **Terminals aren't approved in advance.** The document asked to allow `ls`, `git status`,
   `npm test` without asking. Today it doesn't apply: the chat doesn't ask about any command, by the owner's decision
   (2026-11-05, see ADR-040). If it ever asks, a list of "safe" commands ages badly: `cat`
   on `.env` leaks secrets.
2. **`chat.mcp.autostart` stays at `never`.** The guide asked to start MCP servers with the
   editor. It's left at never on purpose: starting third-party servers without asking is the owner's decision, and it's one setting away.

## 3. How a change is applied

- A new **visible** key → declare it in `picodeConfiguration.ts` and add its glob to
  `settingsLayout.ts`, under the node it belongs to.
- An **internal** key → `included: false`, never a glob in the tree.
- A key the extension writes and the editor reads → declared in the core, not in the extension.
