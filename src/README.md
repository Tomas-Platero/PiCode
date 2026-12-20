# src/ — ⚙️ The VS Code engine (upstream zone)

**Upstream folder: files are not documented one by one here.** These are the ~9,400 files of the VS Code editor as they descend from `host/upstream/stable.json` (VS Code `1.135.0`), with the VSCodium changes and ours applied and committed on top.

## 📏 The rule

- **What is ours** lives in `extensions/picode/` and `build/distribution/` (identity). This engine is touched only when something in the editor itself has to change.
- **Whoever touches it** documents the reason in the commit, not in a README: the file is not ours, the decision is.
- The «who calls whom» map of this zone is in the code graph (`.codegraph/`), not in files.

## 🧭 Inside (orientation)

| Path | What it is |
| --- | --- |
| `src/vs/` | The editor: workbench, windows, platform services, APIs. |
| `src/vs/code/` | Entry points for the desktop and server apps. |
| `src/main.ts`, `src/server-main.ts` | Main process startup (desktop / server). |
| `src/*.ts` (root) | Bootstrap entry points and utilities (bootstrap-*). |
| `typings/`, `vscode-dts/` | Type definitions the editor exposes to extensions. |

To find something specific: `codegraph_explore`, or `rg "text"` inside `src/vs/`.
