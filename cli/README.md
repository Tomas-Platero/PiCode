# cli/ — 🦀 The `code` CLI, in Rust (upstream zone)

**Upstream folder: files are not documented one by one here.** It is the source of the `code` command (the VS Code CLI) as it descends from `host/upstream/stable.json`. PiCode compiles it as part of the build and does not change it.

## 📏 The rule

If something here has to change (almost never), the reason goes in the commit. This README only says the folder is not ours, so nobody documents or refactors it by accident.

## 🧭 Inside (orientation)

| Path | What it is |
| --- | --- |
| `src/bin/` | The executables (`code`, `code-server`…): the entry point. |
| `src/commands/` | Subcommands (`serve`, `tunnel`, `status`…). |
| `src/desktop.rs` | Talks to the desktop app. |
| `src/tunnels/` | Remote tunnels. |
| `src/update_service.rs`, `self_update.rs` | CLI self-update. |
| `build.rs` | Compilation (`cargo`) and version generation. |

The compiled binary ends up in the pack; it is not versioned (it is in `.gitignore`).
