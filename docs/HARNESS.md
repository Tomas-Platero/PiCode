# The agent harness in PiCode: how it's integrated

> Architecture document. Reviewed on 2026-10-16 on the experimental branch (pack
> **0.2.6-experimental**, declared number 1.142.0, VS Code tree 1.135.0, pi 1.4.0).
> ⚠️ **Partly superseded on 2026-10-25:** durable left the product (ADR-030) and the agent layer is provided by Gentle AI (ADR-031); what's said here about durable is history. Pi 1.4.0 and version 0.2.6 are the ones from then.
> Dates and commits cited. If this document and the code disagree, the code wins — and this
> document gets fixed.

## 🤝 First, the words — because there are two "harnesses"

| Word | In the owner's vocabulary | In VS Code 1.141's vocabulary |
| --- | --- | --- |
| **Host** | **pi**. The agent that runs. Internal (PiCode's) or external (the machine's). | The agent that runs. |
| **Harness** | The layer that organises work above the host, today run by **pi** and its packages. | The **agent harness**: the process that drives the agent loop (Copilot harness, harness picker). |

Today, in PiCode, **pi fills the harness role**, with its ecosystem of packages.
This document describes how it's put together.

---

## 🧩 Part 1 — The harness there is: pi, integrated in five layers

### 1. The runtime (what runs)

- **Where**: `resources/pi-runtime/node_modules/@earendil-works/pi-coding-agent`, inside
  the installation. The pin lives in **one place**: `build/distribution/runtime.json`
  (today **1.4.0**). The SDK isn't a **runtime** dependency: it's loaded by `dynamicImport`
  at runtime from that pack. It is a **development** dependency (`package.json`,
  at the exact pinned version): the members used are typed from **pi's own
  declarations** (`OfficialSdk` in `extensions/picode/src/piSdk.ts`),
  with `pin-sync.test.ts` watching that pin and dependency say the same pi. If `createAgentSession` isn't there, it says
  `no-sdk`; if the path can't be read, `unreadable` — two different phrases for two
  different problems.
- **It's used as an SDK**, not as a CLI or over RPC: the connector imports
  `createAgentSessionServices` / `createAgentSessionFromServices` and opens the session
  **inside the extension's process**.

### 2. The profile (what configures)

- **Where**: `data/pi-agent`, pointed to with `PI_CODING_AGENT_DIR` — the same variable that
  changes the profile of any pi. Nothing is ever written to the external `~/.pi`.
- **What's inside**: `settings.json` (default model, reasoning, packages),
  `models.json` (endpoints and models), `auth.json` (credentials, 0600), `mcp.json`,
  `skills/`, `sessions/` (pi's JSONL transcripts: they're the panel's conversations — ADR-030).
- **Internal or external runtime**: setting `picode.pi.runtime`. The external one is **connected**
  (read, never written) and the first-run wizard offers to **migrate** from it
  to the internal one — always at the owner's express request. An import refuses to drag
  banned packages along (`left-behind-packages.ts`, today empty); gentle-pi and gentle-engram are pinned by the product (`product-packages.ts`, ADR-031).

### 3. The connector (what joins the editor and pi)

`extensions/picode` — the product's single extension, compiled by
`build/build-connector.sh` and packaged inside the editor. Its modules, by responsibility:

| Module | What it does |
| --- | --- |
| `agent.ts` | The chat's `@pi` participant: creates the session, translates pi's events to the chat stream (text, quoted thinking, tool cards), manages the per-window turn queue, steer, and **pushes** state to the pill |
| `permissions.ts` | The permissions gate, **off by the owner's decision** (2026-11-05): the chat doesn't ask and the selector changes nothing. Only gentle-pi's protections act |
| `mcp-provider.ts` / `mcpTools.ts` | The **editor's** MCP servers enter pi as its own tools; the profile's pi loads with its builtin connector |
| `background-jobs.ts` / `background-cards.ts` | Background jobs: live card in the transcript (its output read from the job's file), ended-job record kept for reopened chats, and live record for the pill |
| `command-output.ts` / `agent-cards.ts` | Shell commands' live output: the *PiCode Commands* channel and each running command's own live card in the chat, with its ending kept for reopened chats |
| `sessions-provider.ts` / `sessions-register.ts` / `sessions-resume.ts` | The profile's JSONL transcripts (`sessions/`): read and listed, they're the panel's single list and are continued in place |
| `status-data.ts` / `status-contract.ts` | A single reading of status: pi version, providers by origin, MCP by origin, usage and cost, git. The shape goes in the contract; the core's **Status** section paints it |
| `tasks-rows.ts` / `tasks-view.ts` | The panel's **Tasks** block: the chat's background jobs and gentle-pi's subagents (`gentle-agents-store.ts`) in one list, with each one's detail when opened. `tasks-rows.ts` is pure (no `vscode`), so `node --test` runs it as is |
| `providers*.ts`, `models*.ts` | Declaring endpoints and subscriptions; everything ends up in the profile's `models.json`/`auth.json`, which is what pi reads |
| `packages*.ts` | pi packages (skills, agents, extensions), installed in the profile |
| `onboarding.ts`, `wizard*.ts` | The start-up commands left from the old wizard: status, migration, models. The **screen** no longer lives in Welcome (see below) |
| `context.ts` | What travels with every message to the agent: folder, open file and selection (with caps), plus `applyContextMode`, which reduces that block to `project` · `file` · `selection` according to the `picode.context.mode` setting. It's pure (no `vscode`), so `node --test` runs it |
| `picodeAccount*.ts` | PiCode's account: the core's authentication provider (one-time code flow) and the `picode.account.signInOnStart` setting, which the setup window leaves requested and the editor handles and deletes at start-up — sign-in happens in the editor because the callback is a workbench protocol and the token lives in its encrypted store |
| `onboarding-host.ts` / `onboarding-settings.ts` | The **setup window's** backend: the one that opens before the editor exists. `onboarding-host.ts` does pi's work (providers, versions, profile scan and copy) reusing `profile-import`, `declarations`, `endpoint` and `piLocate`; `onboarding-settings.ts` writes (merging, never replacing) the editor's settings and filters credentials. Without `vscode` and without guessing paths: it gets them from the main process |

### 4. The surfaces (what the owner sees)

- **The chat**: `@pi` is the default participant (`isDefault: true`, ask/agent/edit modes).
  The model is chosen by pi, not the editor's picker (the native models API is still tied to the Copilot plan).
- **The status pill** over the input: which tool it's using, how many messages wait for a turn
  (with *Cancel queued*), which background jobs are running. The connector **pushes**
  (`picode.picodeAgentStatusChanged`); nothing is polled.
- **The Status section** of the Agent Customizations page (`picode.setup.status`): cards
  with the pi in force, providers, session, project, updates, subscription,
  background jobs, error and actions — with filter and one button per action. The same
  reading feeds the Providers page (profile providers as read-only rows) and the
  MCP page (profile + project + discovered, with origin on each row).
- **The activity bar container** carries what the chat can't show: **Tasks** (the work
  the chat has outside — its background jobs and gentle-pi's agents, each with
  its detail when opened) and **Memory** (what this machine remembers). The data is the same that
  the pill and the Status section read; here it's drawn in a list that stays still while you work
  on another file. They only refresh while the block is visible.
- **pi's agents and skills, on the page**: the connector registers a customizations provider
  for its sessions, so the page lists pi's real agents and skills and
  **creates new ones in their folders** (`<profile>/agents`, `.pi/agents`), not in GitHub's — an
  agent created in `.github/agents` appeared in the list and pi never loaded it.
- **The memory engine isn't listed as an MCP server**: it's declared to pi by `mcp.json`, but it isn't
  a server the owner administers; the MCP section leaves it out and says so in one line. Its
  surface is the **Memory** block.
- **Settings**: `picode.pi.*` (runtime, reasoning — **show** by default —,
  disabled tools), `picode.mcp.*`, `picode.providers`.

### 5. Prepared but not yet plugged in

`src/vs/platform/agentHost/node/pi/` contains the **bridge to the editor's agent host**
(AHP protocol): `piSession.ts` (opens a pi session inside the host process) and
`piActionMapping.ts` (pi events → AHP actions). Missing is the `PiAgent implements
IAgent` class that joins it to the 51-member contract, and with it pi would stop living in the
extension to live in the editor's host process. It's an open task in `docs/TAREAS.md`. Today nothing imports those files.

---

## 💾 Part 2 — durable: retired (ADR-030)

The durable agent is no longer part of the product: PiCode is pi plus Gentle AI. Conversations are
pi's transcripts (the profile's `sessions/`) and the chat is still pi, in process. This part
described the retired backend; the historical detail lives in `docs/DECISIONS.md` (ADR-018 to ADR-021).

---

## 🚫 The paths that DON'T exist (and mustn't be opened)

- **There's no Copilot surface in the editor**: the chat is `@pi` and nobody
  else. `defaultChatAgent` is at `null` and the settings for the Copilot family of
  subagents were retired (commit `41185701`).
- **The external profile is never written**: connecting is reading; migrating is an explicit
  wizard action.
- **Nothing is polled in the UI**: the pill and the pages are fed by pushes or
  cached reads; none wakes the connector on its own.
