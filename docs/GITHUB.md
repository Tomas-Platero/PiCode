# .github/ — 🤖 Repository life on GitHub

**Templates and automations**: what is seen when someone opens an issue, a PR or starts a build.

> ⚠️ This file deliberately does NOT live in `.github/README.md`: GitHub shows that file before the root `README.md` and it would become the public front page. The front page is the root README.

## 🗂️ Inside

| Path | What it does |
| --- | --- |
| [`workflows/ci.yml`](../.github/workflows/ci.yml) | **Continuous build**: compiles the tree, runs the connector tests, validates MCP entries and uploads the packaged editor. |
| [`workflows/release.yml`](../.github/workflows/release.yml) | **Release pipeline**: tag → build → GitHub release → updates feed → deletion of the previous release on the same channel. |
| `ISSUE_TEMPLATE/` | The forms: 🐛 bug, 🔧 build failure, ✨ idea, ❓ question. |
| `PULL_REQUEST_TEMPLATE.md` | The checklist that accompanies every PR. |

📖 Details of each pipeline are in [`docs/CI.md`](CI.md); the hard release rules (version, feed, one release per channel) are in [`docs/DISTRIBUTION.md`](DISTRIBUTION.md).

**When to touch it:** when adding a workflow, changing a template or touching that checklist. Changes that only touch `.md` files do not even trigger CI.
