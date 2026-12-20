# Internal documentation index

The papers that decide **how everything fits together**. The owner's own words live in
[`AGENTS.md`](../AGENTS.md); the public face (README, wiki) is written from these, not the other way around.

| Document | What it covers | Language |
| --- | --- | --- |
| [VISION.md](VISION.md) | 🌱 The owner's vision: what they want PiCode to become | ES |
| [DISENO.md](DISENO.md) | 🧱 How everything fits together today: layers, core, profile, design rules | ES |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 🏗️ The 4-layer model, the agent layer, the pi SDK, testing | EN |
| [DECISIONS.md](DECISIONS.md) | ⚖️ The ADRs (001–061): what was decided, why, and what would reverse it | EN |
| [DISTRIBUTION.md](DISTRIBUTION.md) | 📦 The own tree: product delta, portable profile, verification | EN |
| [howto-build.md](howto-build.md) | 🔨 Building from source: dependencies, phases, repair, verification | ES |
| [CI.md](CI.md) | 🧪 The build and releases on GitHub: workflows, caches, urgency policy | ES |
| [RELEASES.md](RELEASES.md) | 🚀 How a release is published | ES |
| [HOTFIX.md](HOTFIX.md) | 🩹 Small updates: hotfix, minor update and release, and what protects them | ES |
| [PINS.md](PINS.md) | 📌 How gentle-pi, gentle-engram, pi-intercom and engram stay up to date while staying pinned | ES |
| [AGENTE-DIARIO.md](AGENTE-DIARIO.md) | 🤖 The manual of the agent that adapts and integrates new pi and Gentle AI releases every day, and publishes | ES |
| [NOVEDADES-MOTOR.md](NOVEDADES-MOTOR.md) | 🧾 What was done with each version of pi, Gentle AI and memory | ES |
| [HARNESS.md](HARNESS.md) | 🤖 How the agent harness is integrated today: pi's layers | ES |
| [TAREAS.md](TAREAS.md) | 📋 **The only list of what is left.** If another paper says otherwise, this one wins | ES |
| [SETTINGS.md](SETTINGS.md) | ⚙️ The inventory of **every** option: key, purpose, where it appears and where it should appear, with what is hidden and what is not touched | ES |
| [RENDIMIENTO.md](RENDIMIENTO.md) | ⚡ How performance is measured, what has been improved and what is left | ES |
| [CUENTA.md](CUENTA.md) | 👤 The account: plan, cloud sync and all of Pro, and how to add a new feature | ES |
| [ENGRAM.md](ENGRAM.md) | 📚 Product memory: pi and engram, decisions and tasks point by point | ES |
| [SESION-NUEVA.md](SESION-NUEVA.md) | 🧭 When you ask for something different mid-chat: the *New session / Do it here* card, its rules and the setting | ES |
| [PERMISOS.md](PERMISOS.md) | ✋ When pi needs permission: the *Allow / Don't allow* card with a written reply, and reply text without glued sentences | ES |
| [ESCRIBIR.md](ESCRIBIR.md) | ✍️ How to write everything a person reads: What's New, buttons, notices, errors and each language. Read before writing | ES |
| [IDIOMAS.md](IDIOMAS.md) | 🌍 The 13 languages: the four translated surfaces, the tool that maintains them and the rules for writing text | ES |
| [MAPA.md](MAPA.md) | 🗺️ **What every folder and root file does** — generated from each folder's README | ES |
| [AJUSTES.md](AJUSTES.md) | 🎛️ The single *Settings* window: categories, search and where each option lives | ES |
| [AGENT-PROFILES.md](AGENT-PROFILES.md) | 🧩 Gentle AI agent profiles and the profile used by each editor profile | ES |
| [ARTEFACTOS.md](ARTEFACTOS.md) | 🖼️ The *Artifacts* page and share links (Pro) | ES |
| [BIENESTAR.md](BIENESTAR.md) | 🌿 Breaks, quiet hours and the personal *Wellbeing* report | ES |
| [CAMBIOS.md](CAMBIOS.md) | 🔀 The Fork-style *Changes* page and pull requests (Pro) | ES |
| [CONTROL-DEL-PC.md](CONTROL-DEL-PC.md) | 🖱️ Letting PiCode look at and control other programs on Windows | ES |
| [ENHANCE.md](ENHANCE.md) | ✨ Improving the chat draft before sending it | ES |
| [ENTRADA-LOCAL.md](ENTRADA-LOCAL.md) | 🔌 Other apps on the computer starting PiCode chats (ADR-047) | ES |
| [EXTENSIONES.md](EXTENSIONES.md) | 🧱 The *Extensions* page: discover, installed and updates | ES |
| [INSTRUCCIONES.md](INSTRUCCIONES.md) | 📝 Your instructions in every chat and project rules | ES |
| [MAQUINA-DEL-TIEMPO.md](MAQUINA-DEL-TIEMPO.md) | ⏪ Going back before any request | ES |
| [MOBILE.md](MOBILE.md) | 📱 PiCode on your phone: the *Remote Mobile* page and the bridge | EN |
| [MOBILE-RELE.md](MOBILE-RELE.md) | 📡 The private Remote Mobile tunnel for when you are away from home | ES |
| [MOBILE-SYNC.md](MOBILE-SYNC.md) | 🔄 Chat shared between the phone and PiCode | ES |
| [mobile-remote-control.md](mobile-remote-control.md) | 📜 The original Remote Mobile plan, kept for history | EN |
| [PANEL-DE-CONTROL.md](PANEL-DE-CONTROL.md) | 📈 The control panel: processes, tokens, cost and plan limits | ES |
| [PICODE-4.md](PICODE-4.md) | 🚀 The 4.0 plan: free and Pro features | ES |
| [PRO-NUBE.md](PRO-NUBE.md) | ☁️ Safe copies and cloud memory (Pro) | ES |
| [RELEASE-4.0.0.md](RELEASE-4.0.0.md) | 📦 The release text for 4.0.0 | ES |
| [UN-CANAL.md](UN-CANAL.md) | 🧭 One stable channel and how users move to it | ES |
| [VOZ.md](VOZ.md) | 🎙️ On-device voice dictation, no cloud | ES |
| [VSCODE-1148.md](VSCODE-1148.md) | 🧩 What PiCode brings from VS Code 1.147 and 1.148 | ES |

## How to read this without getting lost

0. **What is happening right now?** → `TAREAS.md` (what is left); the git history and the release pages tell how we got here.

1. **What is PiCode** and why does it exist? → `VISION.md`, then the README.
2. **How is it put together** today? → `DISENO.md` (layers) and `ARCHITECTURE.md` (mechanics).
3. **Why this way and not another?** → `DECISIONS.md`. Each ADR carries its status (what
   replaces it) and its reversal condition: when the decision stops paying off.
4. **How do I build it?** → `howto-build.md`. Why does CI fail? → `CI.md`.
5. **What is left to do?** → `TAREAS.md`. Nothing else. The git history and the release pages
   are the *how we got here*, mistakes included; useful before re-deciding
   something that was already decided, not for knowing the current state.

## Precedence order (in case two papers disagree)

```text
AGENTS.md (owner)  >  TAREAS.md (list)  >  DECISIONS.md (whys)  >  DISENO/ARCHITECTURE
(where each thing goes)  >  DISTRIBUTION / howto-build / CI (mechanics)  >  git / release notes (history)
```

## Maintenance

- A decision change **requires** a new ADR or an amendment, with the owner's words if there are any.
- A mechanics change requires editing the mechanics paper **and** the README/wiki if it affects what contributors see.
- The detail of each feature **does not** come up here: it stays in its own paper under `docs/`.
- **Documentation per folder:** every folder has its `README.md` beside it (one sentence about what it
  does and what is inside), and every README is written in English. From there comes the
  [`MAPA.md`](MAPA.md) tree, regenerated with `node build/docs.mjs map`; CI sees new folders without a
  sheet (`node build/docs.mjs check`, with the exception list in `.docsignore`).
