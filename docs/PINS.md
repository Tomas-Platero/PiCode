# 📌 The pinned pieces of Gentle AI: how they're kept up to date

How a new version of gentle-pi, gentle-engram, pi-web-access or the engram engine gets
from when its author publishes it to each person's profile. The decision is in
[ADR-035](DECISIONS.md); the owner's words and their translation, in [`AGENTS.md`](../AGENTS.md).

> *"habría tener un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado, ya que tenemos pinneado esto."*

## 🧭 The idea

The pieces are **pinned to an exact version**: whoever installs PiCode gets exactly the versions
it was tested with, and their profile never moves by itself to one nobody looked at. Pinned doesn't
mean frozen: a bot tests every new version within the hour, and it reaches people when **the owner approves it**
([ADR-063](DECISIONS.md)). The pinned version is a **minimum**: an approved newer one can be taken from the app (below).

What each piece brings with it is pinned too. See [One list](#-one-list-for-everything).

| Piece | Where it's pinned | What it is |
| --- | --- | --- |
| 🤖 `pi` | `build/distribution/runtime.json` | the agent that ships inside the editor |
| 🧠 `gentle-pi` | `extensions/picode/src/product-packages.ts` | the method, the agents, the skills and the review |
| 🗂️ `gentle-engram` | `extensions/picode/src/product-packages.ts` | the pi side of memory |
| 🌐 `pi-web-access` | `extensions/picode/src/product-packages.ts` | so agents can search and read on the internet |
| 🗄️ engram engine | `build/distribution/engram.json` | the memory program (`engram.exe`) |

They all follow the same path, pi and the engram engine too. Detail in [ADR-035](DECISIONS.md), addendum 4.

`pi-intercom` left the product (ADR-033, addendum 4). `tested-packages.json` still names it, frozen at
0.19.0, in every new row: released PiCode versions skip a row without it.

## 🛤️ The journey, in three moments

```mermaid
flowchart LR
  A[The author publishes] -->|within the hour| B{The bot tests it}
  B -->|tests green| R[What it brings is reviewed, and its texts]
  B -->|something fails| D[PR with the reason: PiCode is adapted]
  D --> B
  R --> O{The owner approves}
  O -->|yes| C[Merged into master]
  O -->|no| X[PR closed: that version is skipped]
  C -->|the app offers it on its own| G
  C --> E[Ships in the next release]
  E -->|Hotfix: 6 h · rest: 120 h| F[The editor offers it]
  F --> G[The person updates PiCode and their profile gets the new pin]
```

### 1️⃣ The bot tests it and the owner approves it

Every hour (`.github/workflows/pins.yml`), for each piece:

1. Looks for the newest **stable** version. There is no waiting time: a compromised version is caught by
   reading what changed before approving it, not by the clock.
2. On npm, **never above the `latest` tag**. What the author publishes as `candidate` or
   `next` hasn't been declared finished yet (on 2026-10-29, gentle-engram 0.5.1 was like that and
   wasn't taken).
3. Compares the two published packages and notes what changed (table below).
4. Moves the pin (and the tests that name the version; with pi, also `package.json` and its
   lockfile; with gentle-pi, also the Gentle AI program it requires, read from the package itself and
   checked against sum.golang.org), installs what the tests load (`build/test-deps.mjs`) and runs the
   extension tests and the type check.
5. **Real smoke test:** installs the pins in a temporary profile, starts the memory engine,
   loads the extensions with pi's real loader and exercises the NaN provider without credentials
   (`build/smoke-pins.mjs`). Only if that passes too does it record the combination as tested in
   `updates/stable/tested-packages.json` (`build/tested-pins.mjs`).
6. Opens a PR against `master` on its own branch, `bot/pin-<piece>`, with what changed, inner packages
   included. **It never merges itself.** Merging it is the owner's yes.

**What's bumped by hand is recorded too.** When a pin (or the workflow itself) changes in `master`, the `current` job of `pins.yml` runs the
same tests on the pinned versions and, if they pass, proposes the list in a PR. Without that starting point, the app would
have nothing to compare against.

Once merged, the app offers it on its own ("The shortcut", below).

### 2️⃣ It ships in a release (when the owner says so)

What's merged travels with the next release, like any other change, in the small download
([HOTFIX.md](HOTFIX.md)).

### 3️⃣ The editor offers it to each person

Once the release is published, the editor doesn't offer it right away ([HOTFIX.md](HOTFIX.md)):

| Release tag | Offered after |
| --- | --- |
| **Hotfix** (e.g. gentle-pi 4.5.0 → 4.5.1) | 6 h |
| **Minor update** or **Release** | 120 h (5 days) |

When the person updates PiCode, the editor puts **the exact new version** into their profile before
pi loads anything (when the chat opens, in the first-run wizard, when changing models…), and
installs it if it's missing. If an import or a manual edit had left another version, it's corrected.
If the person already had a **newer** one (they updated it from the app), they keep theirs.

## ⚡ The shortcut: update from the app

> *"quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc."*

The version PiCode pins is **the minimum, not the ceiling** (ADR-035, addendum 1), but since addendum 2
the app **only offers tested versions**: the highest in `updates/stable/tested-packages.json` that the
bot published after the smoke test. None of npm's latest blindly. Without a published list, nothing new
is offered.

**A piece is offered only when every other piece matches a tested row**, and gentle-pi also needs the Gentle AI
program that copy of PiCode carries. The bot tests the pieces pinned on `master`. Once `master` is ahead of the
published PiCode, that row reaches nobody: to offer a piece to the published version, test it on that version's tag
with only that pin changed, and add that row too.

| Where | What |
| --- | --- |
| **Status → Updates** and the status bar notice | pi, its packages, gentle-pi, gentle-engram, pi-web-access and the memory engine, each with its current version → the newest tested one. A single **Update** does it all |
| **Packages page** | **Update** on each package row, Gentle's included |
| **Memory view** | *Update memory engine*, as before |

What happens when you click:

- **Gentle packages:** the tested version is written to the profile and installed. Before that, the
  previous one is saved inside the profile; if the install fails, or later the agent doesn't start or
  the first reply fails because an extension doesn't load, PiCode goes back to the previous one on
  its own and says so
  («We went back to the previous version…»). From then on the editor respects it: only a PiCode with a
  higher minimum bumps it.
- **Memory engine:** downloaded to `~/.picode/memory`, checked against its release checksums, and started
  the next time PiCode opens. Before updating, a copy is saved in the profile; if the
  install or startup fails, PiCode tries to recover the previous version. When a PiCode ships
  an engine newer than that one, PiCode's is used.
- **pi:** updated inside the installation; the next PiCode update puts its own and, if
  there was a newer one, *Updates* offers it again. Before updating, a copy is saved in the
  profile so the previous version can be recovered if the install or startup fails.

The copies are kept until the first reply confirms the update. If a restore
is interrupted, PiCode tries to resume it on startup; windows coordinate updates and
recovery so they don't modify the same files at the same time.

On this shortcut **there's no waiting for a release**, but it still goes through the bot's test: it's a
version that was already installed, started and loaded its extensions with the real loader. The
accepted trade-off: it may bring features the editor doesn't show yet (and a terminal-only extension
loads until the next PiCode, which already excludes it), but its fixes arrive anyway.

**gentle-pi and its program go together.** Each gentle-pi requires an exact version of the Gentle AI
program (the code review), which ships inside PiCode, not with the package. That's why the app only
offers a standalone gentle-pi if it requires the program that PiCode already carries; if it requires
another one, it comes with the next release.

The list that matters is `tested`. `combinations` is the one read by PiCode 3.1.26 to 4.0.3 and is left
empty on purpose: those versions don't check which program gentle-pi requires and could end up without
review.

## 📦 One list for everything

> *"No hay forma de que esas piezas externas tambien se actualicen asi?"* — 2026-12-29

A pin says which gentle-pi, but gentle-pi asks npm for *ranges* of some eighty other packages. Two computers
installing on different days could end up with different ones, and neither with what was tested. `build/piece-lists.mjs`
writes them all down when a pin moves:

| Piece | Its list | Who installs from it |
| --- | --- | --- |
| pi | `updates/stable/agent/<version>.json`, an npm lockfile | the build, the smoke and *Update* in the app |
| gentle-pi, gentle-engram, pi-web-access | `product-inner.ts`, and `inner` in `tested-packages.json` for the ones newer than the app | the profile, as npm `overrides` under each package |

- The packages use overrides and not a lockfile because their folder is shared with what the person installed. An override
  reaches nothing outside its package, and what the person wrote in `overrides` stays.
- npm doesn't apply an override to what is already installed, so a profile from before gets those pieces updated by name, once. A package that
  npm shares with the agent stays at the agent's own exact version, the same on every computer.
- The app refuses a list that is missing, asks for another version or has anything that doesn't come from npm with its sum.
- After installing, `package.json` and `package-lock.json` are written again exactly as published. That is why updating from the app and
  updating PiCode leave the same bytes.

**Packages the person installed** aren't on the list: PiCode doesn't test them. It keeps the versions they had until a chat has
started with the new ones; if one doesn't load, it puts them back, says so and doesn't try that version again on its own.

## 🚦 What the bot decides

> *"ahí esperas a que yo lo apruebe. La aprovación humana ha de existir"* — 2026-12-30

Whether a version works, never whether it goes out. It says "not ready" in these cases:

| Reason | What's missing |
| --- | --- |
| Extension tests, its types or the smoke test fail | the author fixing it in another version, or adapting PiCode |
| Its pi range no longer includes the pi the product ships | bumping pi first |
| gentle-pi changes `lib/gentle-ai-binary.ts` | checking `gentle-review-runtime.ts` against the new file: until then code review would stay off |
| The engram engine leaves the MIT license | deciding whether PiCode can keep shipping it |

In all of them the PR stays open with the reason, and the [daily agent](AGENTE-DIARIO.md) prepares the adaptation. The same version is tried again
after a day, and a newer one refreshes the same PR.

The rest is noted in the PR, for whoever reviews it:

| Change | What covers it |
| --- | --- |
| Major bump, or minor in a `0.x` | the tests |
| New extensions in gentle-pi | the bot leaves them out of the editor (`GENTLE_PI_TERMINAL_EXTENSIONS`) until they're integrated: almost all have been terminal ones |
| Manifest, install scripts or new dependencies | the smoke test, which installs and loads everything without running scripts |
| Engram engine | checksums and license checked, plus a test with a temporary store: what the previous engine writes the new one reads, and vice versa, because other agents may still be on the previous one |

## 👤 What the owner can do

| I want to… | I do |
| --- | --- |
| **say yes** | tell the agent, or merge the PR: the app offers the version from then on |
| **say "not this one"** | close the PR without merging: the bot doesn't propose that version again, but it will the next one |
| ship to people right away what needs a release | publish it as usual |
| run it without waiting for the next hour | *Actions → Pins → Run workflow* |

## 🧰 By hand

```bash
node build/pins.mjs check
```

What's new for each piece.

```bash
node build/pins.mjs audit gentle-pi 4.3.0 4.4.0
```

What changes between two versions, without writing anything.

```bash
node build/pins.mjs bump gentle-pi
```

Moves the pin in the tree and says whether it's safe. The rules have their tests in
`build/pins.test.mjs`.

```bash
node build/piece-lists.mjs agent
node build/piece-lists.mjs packages
```

Writes the lists for the pinned versions; `bump` already does it.

```bash
node build/tested-pins.mjs check
```

If the pinned versions are now in the list. The full smoke test, in a temporary profile, is
`pwsh build/pin-smoke.ps1`; with it and the extension tests green, `node build/tested-pins.mjs record`
records them.

## ⚠️ Limits

- The scheduled flow **only runs when `pins.yml` is on `master`** (GitHub only schedules workflows
  from the default branch). Until then, by hand.
- The comparison **reads** the package, doesn't run it: an extension that already existed and changes
  internally passes as safe if everything else fits. That's now covered by the **smoke test** (`build/smoke-pins.mjs`),
  which installs the pins in a temporary profile, starts the engine and loads the extensions with the
  real loader; without it, a combination isn't published as tested.
- A PR opened with the workflow token doesn't trigger CI; that's why the extension tests run
  inside the workflow itself.
