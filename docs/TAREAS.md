# PiCode tasks — the list

> **This is the only list.** Git history and the release pages record how we got
> here, with its wins and its mistakes; for knowing *what's left*, this document
> rules. If anything there says otherwise, this wins.

> ✅ **Checked against the code (2026-10-16).** Done and verified: rows 1, 5 and 6 — the connector registers its model provider in the native API (`extension.ts`), and the first-run wizard with its three paths (internal · external · migration) lives in `onboarding.ts` and the wizard. Still open: 3 and 4 — in `agentHost/node/pi/` there are only `piSession.ts` and `piActionMapping.ts`, still without the class that joins session and translation.

## ✅ What's already done, and how we know

| Done | How we know |
| --- | --- |
| **The number extensions read, at 1.141** | A single value, `product.json`; the build writes it to `product.json` and `package.json`. Checked: 1.135.7 fails `engines.vscode: ^1.141.0` and 1.141.0 passes. **Our code didn't change** — it was decided NOT to bring the upstream refactor |
| **It compiles from its own source**, without patches | the tree is our own tree, versioned here; `build/build.sh` produces `PiCode.exe` in five phases |
| **Copilot out of Chat** | The notice that blocked the chat is gone; its cause was found in the real logs, and there were **two** |
| **The model picker without the Copilot badge** | Strings checked at zero in the built editor |
| **pi's settings, inside the Chat node** | A "pi" node with a wildcard, under Chat |
| **The editor sees pi's customizations** | The core's discovery table includes its paths |
| **pi's session inside the core** | Written and compiling in strict mode |
| **Translation of what pi says and does** | Written and compiling: text and tools |
| **The old extension, out of the product** | It isn't compiled or packaged; its material is archived |
| **The product's copy, in English** | Connector strings, the Providers setting strings and the model picker strings are translated; the built editor was swept and no copy of ours remains in Spanish |
| **All 13 languages, complete** | Editor (1,315 sentences), first-run window (209), connector (537) and its command titles (46): 13 files of each, generated and verified by `node build/l10n.mjs check`, which also watches the `{0}` placeholders and the list of languages the window loads |
| **The connector, with a home in the tree** | It lives in `extensions/picode/`, versioned with the rest of the source; `build/build-connector.sh` compiles it in phase 2. No patch creates it anymore |
| **Providers, declared in settings** | The chain of four windows, deleted; one line per provider with its fields in the Providers row, and eleven checks run against a local endpoint (the list, the key, pi's files) |
| **Providers, in a form** | One row per provider with its four fields (name, address, dialect, key), drawn by a core widget: add, edit and delete in place, without windows |
| **The list of subscriptions** | ChatGPT Plus/Pro, Claude Pro/Max, Copilot, Grok, Kimi… the eight that the installed pi knows how to connect with OAuth (measured: 41 providers, 8 with a subscription), ordered by most used and with the connected ones marked |
| **Providers, in their node** | `Settings > Chat > Providers`, with `picode.providers`; the `pi` node is left for pi's settings |
| **pi's integration with the chat** | The model in the picker is the one pi runs (and it changes it live), the thinking level, the editor context travelling with the message, reasoning when asked for, and progress saying *what* the tool does |
| **pi's settings, in `Settings > Chat > Pi`** | Three settings that do something: how much pi thinks, whether it shows reasoning and whether the editor context travels. The five that no longer apply are spelled out, with why, in the task document |
| **The editor's MCPs, connected to the internal pi** | pi doesn't ship MCP (its README says so) but lets you add tools: the editor's MCP server tools are given to pi, and it calls them through the editor, with its permissions and confirmations. Thirteen checks run |
| **Settings, with the product's names and order** | `PiCode` node (was Chat) and `Settings` node (was pi), with the connector's `Providers` and `Settings` ahead of the editor's categories |
| **Out goes VS Code's agents window** | Its six actions aren't registered: the "Open in Agents" button in the bar, the chat menu entry, `Ctrl+Shift+A`, the palette commands and the welcome banner are gone. Its two tips are gone too |
| **The management round (10 points, 2026-09-28)** | Eight commits (`c7a5dcc5`…`32ddb840`): root cause of the ByteString (the dash in `nameLong` in the user-agent header), models at startup with a 5 min clock, MCP page with "Servers" + edit/remove + mcp.directory + `vscode:mcp/install` deep link, Packages as a table with disable/enable/uninstall, Skills with "Browse Skill" → skills.sh and texts, Agents without categories and without a banner in Overview, chat without "Agent" mode and MCP always on, and update notifications with an Update button (status bar item bottom-left, `pi update --all` after stopping sessions). 158 connector tests green, core typecheck at 0 |
| **Adoption of 1.141 + release 0.1.5-experimental** (2026-10-08) | Agent status pill above the chat (activity, queue with cancellation, background jobs, pushed without polling), MCP with origin per row (profile/project/discovered), immediate cancellation of queued turns, `picode.pi.disabledTools`, thinking shown by default, nan visible in Providers, dead settings from the Agent section removed, chat bottom edge cut fixed. Release published and verified on GitHub |
| **The declared number, raised to 1.141** (2026-10-08) | **No rebase**: the code is ours, only `set.version` was raised to 1.141.0 (then it ended up at 1.141.1) so extensions asking for `^1.141.0` keep installing. Risk measured against a clone (the stable API didn't change). ADR-016 |
| **Internal pi 1.1.0** (2026-10-08; today 1.4.0 — the source of truth is `build/distribution/runtime.json`) | `build/distribution/runtime.json` and `build/pi-runtime.sh`: 1.0.4 → 1.1.0, measured before pinning it (the 7 SDK entries the connector uses resolve, pi's MCP validator accepts the 12 writers) |
| **Three channels: Stable / Beta / Experimental** (2026-10-08) | One branch per channel (`master`/`beta`/`experimental`), the feed on its own branch, and the channel stamped in the build (`PICODE_CHANNEL` writes `quality` and the `updateUrl` branch). C1–C5 done; C6/C7 in progress. ADR-015 |
| **Out goes VS Code's Help menu, and the failed-update notice** (2026-10-09) | The menu keeps the product's eight entries (Welcome, Show All Commands, Documentation, Show Release Notes, Report Issue, View License, Check for Updates, About) and out go Editor Playground, Open Walkthrough, Get Started with Accessibility Features, Ask @vscode, Search Feature Requests, Toggle Developer Tools and Open Process Explorer; the commands stay in the palette, `Ask @vscode` is removed entirely and `requestFeatureUrl` becomes `unset` in the delta. `build/branding.mjs patch-inno-updater` now also marks the binary's own strings (the error box, its title, the `vscode-inno-updater-` prefix), the installer's nine languages say PiCode and the phase 1 guard checks both forms |
| **pi durable stops being experimental and lives in the source** (2026-10-09) | `experimental/durable` → `durable`, the bridge → `durable/bridge`, the ACP client → `host/durable/acp-client` (`git mv`, history intact). The editor looks for it in `durable` and `resources/durable` (was `pi-durable`), the settings section is called **Durable agent** and the agent no longer presents itself as an experiment in its `package.json` or its documents. 7/7 path and spawn tests, connector tsc at 0, `cli.js --help` from its new home |
| **Durable leaves the product: pi + Gentle AI** (2026-10-25) | Out go `host/durable`, its bridge, the connector files that talked to it, its commands and settings, the first-run toggle and the build step. The panel's list is pi's transcripts (`sessions-register.ts`) and Tasks shows the chat's jobs. ADR-030. Still there: gentle-pi and gentle-engram entry, and gentle-pi's subagents in Tasks. |
| **gentle-pi and gentle-engram come in, pinned** (2026-10-25) | `product-packages.ts` declares them in the profile at 4.3.0 and 0.4.2 (gentle-pi without its terminal: banner, sounds, history, Herdr, statistics, shell and metrics), `product-env.ts` turns off telemetry and stops its installer from downloading anything, the banned list is empty and pi's memory moves to gentle-engram. ADR-031. Still there: the review helper program (not installed today) and testing it in the editor. |
| **Tasks shows gentle-pi's subagents** (2026-10-25) | `gentle-agents-store.ts` collects what gentle-pi publishes through `setWidget` (only with the interactive-host signal, which the product sets), and the Tasks block draws it: running ones and the last five that finished, each with its data when opened. ADR-032. Not tested in a running editor. |
| **Cleanup** (2026-09-29) | Out go `apply-picode.ps1` (the ZIP path that used it no longer exists), out go ESLint and `.vscode/` from the tree, and the tree's lightweight trim |
| **Your models, in the editor window** | The connector registers its provider in the native API (`registerLanguageModelChatProvider` in `extension.ts`): the picker asks and the connector answers with pi's catalogue — "Language model unavailable" stopped being the path |
| **The first-run wizard, in its own window** (2026-10-23) | It's no longer a wizard inside Welcome: the window opens **before** the editor exists (`resources/onboarding` + `src/vs/code/electron-main/picodeOnboarding.ts`), serves first run, updates and `PiCode: Setup`, and writes through the connector (`onboarding-host.ts`). The old wizard (`picodeSetup.ts`, 2,020 lines) was **deleted** from Welcome, which now only says what setup covers and offers the button that reopens it. See ADR-023 |
| **Connect to an external pi / migrate its configuration** | `picode.pi.runtime` in external mode (read, never written) and migration by explicit import (`profile-import.ts`) — nothing is written outside |
| **1.142 in the tree: security, leaks and Markdown** (2026-10-17) | Cherry-picks of 1.142 onto the 1.135 tree **without rebase** (ADR-016): webview and command-link hardening (`d0482949`), the 60 leaks of 1.136–1.142 (`ee22339e`, `eb84f7bc`), the rich Markdown editor with the `customTextEditorNavigation` proposal (`5e9faf9e`) and `set.version` → **1.142.0**. Verified: typecheck at 0, suite 474, full build green |

## 🚧 What's half done

| Half done | What's missing |
| --- | --- |
| **The connector** (`extensions/picode`) | **No longer a shell**: ~18,600 lines in 59 files, shipped in the pack. It brings the native chat pi's model provider, the `@pi` participant, MCP tools, wizard, profile import and themes. Pending: live check (open the chat in the packaged editor and talk) |
| **The pi host** | The driving lives today in the connector (`agent.ts`); from the bridge to the host (`agentHost/node/pi/`) the class that joins session and translation is missing (rows 3 and 4). Pending: test the published chat |
| **pi's settings in Chat** | The **Providers** row exists in the core (`picodeConfiguration.ts`, 172 lines) in addition to the connector's model provider; the rest will return when its features exist |
| **Status, in one place** (2026-10-22) | The native activity bar tree was removed: its eight blocks said the same as the **Status** section of the Agent Customizations page, read and painted twice. What the tree had and the cards didn't — the filter — becomes a filter box inside the section, which survives refreshes; the *Thinking* row, which was a button, is now a real button. MCPs aren't lost: they have their own section on that same page. Verified: core and connector typecheck at 0, and 52 test files green |
| **The old material** | ~~Archived in `legacy/`~~. On 2026-09-27 the owner deleted `legacy/` and the panel's `extensions/` folder («pues borrala»): reconstruction relies on the git history and `.scratch/picode-pi-chat-ultima-copia.tar.gz`; the two brand SVGs live in the core |

## 📋 What's left, in order

**Size:** 🟢 small · 🟡 medium · 🔴 large.

| # | Task | Size | What it unblocks |
| --- | --- | --- | --- |
| 12 | **Three channels: Stable / Beta / Experimental** | ⏹️ Replaced by ADR-048 (one channel, [`UN-CANAL.md`](UN-CANAL.md)) | One branch per channel: `stable`↔`master`, `beta`↔`beta`, `experimental`↔`experimental`, and **the feed lives on its channel's branch** (a beta can't receive a stable release even if the pipeline is wrong). **C1, C2, C3, C4 and C5** done: channel stamp, version trap, installer identity and per-channel profile, and **one** channel-aware workflow. C6 in progress (first beta release triggering the pipeline) and C7 left (end-to-end verification, with three installations). The channel is called `stable` — `rc` was retired |
| 3 | **The host class that joins session and translation** | 🔴 | It's the biggest piece. With it, pi answers **with its own loop** and its tools |
| 4 | **Register the host and turn off the other agents** | 🟢 | So pi is **the only** agent in the editor. It goes **after** 3: turning them off first leaves the picker empty |
| 7 | **Skills from pi packages** | 🟢 | Its discovery doesn't know how to look inside a pi package; today its agents are visible, not its skills |
| 8 | **Recover what was worth keeping from the old panel** | 🟡 | pi's statistics, its commands and sessions — inside Chat. The editor context already travels with every message |
| 9 | **The cloud** | 🔴 | Upload and download **the profile as one unit** |
| 13 | **Memory: engram** | 🔴 | Pi remembers between sessions and between agents. Phase 0 closed; point-by-point detail in [`ENGRAM.md`](ENGRAM.md) |

## 🚫 What NOT to do

These things are **decided against**, and if someone proposes them, here's why:

- **A panel, a tab or settings of PiCode's own.** The surface is the editor.
- **Writing to the machine's pi.** Not configuration, not credentials, not sessions. The
  direction is one: inward.
- **Reimplementing providers, OAuth, skills or the orchestrator.** pi already ships
  them.
- **Duplicating a pi setting in the editor.** It already happened with the default model: it
  was retired, and there's a test that stops it coming back.
- **Marking something done because it compiles.** The record has three cases of that.

## 🧭 The order I propose

**Already done**: 1, 5, 6 and 10. **Next** are 3 and 4 — making pi the real agent —,
then 7 and 8 (skills from packages and what's recoverable from the panel), and finally 9
(the cloud).
