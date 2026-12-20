# extensions/ — 🧩 Built-in extensions (upstream) + ours

**Almost everything here is upstream**: the extensions VS Code ships with (`git`, `json`, `markdown`, `typescript-language-features`…), as they descend from `host/upstream/stable.json`. The packer collects them as they are.

## 📌 The only one that is ours

| Folder | What it is |
| --- | --- |
| [`picode/`](picode/README.md) | **The PiCode connector**: it talks to pi (providers, models, MCP, agents, sessions) and it is half of the code that makes the chat exist. This one does have a file-by-file sheet. |

## 📏 Rule for the rest

Upstream code is not documented or refactored. If something in a built-in has to change, the reason goes in the commit and is recorded in `docs/DECISIONS.md` when it is a decision.

## 🗂️ Root files

| File | What it does |
| --- | --- |
| `package.json` / `package-lock.json` | Dependencies and extension list for the monorepo. |
| `esbuild-*.mts` | The esbuild configuration shared by all built-ins. |
| `postinstall.mjs` | Steps after `npm ci` (symlinks and built-in settings). |
| `CONTRIBUTING.md`, `cgmanifest.json` | Upstream contribution rules and third-party inventory. |
