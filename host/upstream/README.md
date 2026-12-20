# upstream/ — 📍 The provenance pin

**A single file that says where the tree comes from**: the exact VS Code version and commit the tree descends from.

| File | What it does |
| --- | --- |
| `stable.json` | `{ tag, commit, repository }` — today VS Code `1.135.0`. Read by the build and by the ADRs when justifying which part of the fork is ours. |

**When to edit it:** only when bringing in a new upstream version. That work is a *merge* against the tree and nothing else changes (the identity lives in `product.json`, so it is not touched).

The reason behind each version jump is in [`docs/DECISIONS.md`](../../docs/DECISIONS.md) and the migration status is in [`docs/TAREAS.md`](../../docs/TAREAS.md).
