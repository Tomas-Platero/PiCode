# One channel: stable

Goal: PiCode is published only on the stable channel; beta and experimental are retired and their people move to stable with their data. Testing is done with local builds (*PiCode Dev*). Branch: `feat/single-channel`. Delivery: `ask-on-risk`. Tests: `node --test` over `build/*.test.mjs` and the editor tests.

> Note (2026-12-20): *PiCode Dev* was removed on 2026-11-30. `npm run build` produces PiCode portable, the same product that's published (ADR-048, addendum 1). This document is kept as a record of the decision.

## Specs

- **S1** — One public channel. L1: *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"*
- **S2** — Tested locally before publishing. L2: *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."* A local build has its own identity (*PiCode Dev*): its name, its data, its installation and no updates; it never overwrites the installed PiCode.
- **S3** — People on beta or experimental move to stable with their data: settings, account, extensions, conversations and the pi profile. Whatever they already have in stable stays (nothing is overwritten).
- **S4** — The last version of beta and experimental is the bridge: it warns and, with a button, installs stable and closes. Stable brings over the old version's data the first time it starts, and offers to remove it.
- **S5** — Releases ship only as `vX.Y.Z` on `master`: no prereleases, no beta winget, the versions bot merges into `master`.
- **S6** — People who are slow to open their beta or experimental keep receiving the bridge: its notices keep being served even after the branches are deleted.
- **S7** — AGENTS.md, `docs/`, README, the wiki and the memories talk about a single channel.

## Tasks

| ID | Specs | Route | Status | Evidence |
|---|---|---|---|---|
| T1 | S2 | inline | done | `npm run build` stamps *PiCode Dev*: `.picode-dev`, its own AppId, no `updateUrl` (stamp tested for dev, stable and experimental) |
| T2 | S3, S4 | inline | done, not tested for real | importer and bridge; 14 copy tests green (after review); types without new errors; texts in all 13 languages (`l10n check` green) |
| T3 | S5 | inline | done | feeds land on `master`; the pipeline rejects versions with a suffix (`3.1.0-beta`), the build only knows `stable` and `dev`, the feed generator rejects `beta` and `experimental` (test in `build/release.test.mjs`) and winget only receives `TomasPlatero.PiCode` |
| T4 | S6 | inline | done, not deployed | the server serves the `beta` and `experimental` feeds from `master` (15 tests green); **deploy only after step 2** |
| T5 | S7 | inline | done | AGENTS.md, ADR-048, DISTRIBUTION, RELEASES, README and memories; the wiki and the website are **still missing** |

Risk: item 5 (delivery: releases, CI, installer) and item 1 (copying user data between installations).

## Publication order

1. **Stable with the importer** (`v2.5.0` on `master`): without it, the bridge would install a stable that brings nothing.
2. **The bridge** on experimental and beta (`v2.5.0-experimental`, `v2.5.0-beta`). Its feeds already land on `master`.
3. **Deploy the updates server** (`host/cloud/sync-api`): from then on, `beta` and `experimental` are served from `master`. Before step 2, it would leave those people without a notice.
4. **Retire the channels**: remove beta and experimental from the pipeline, from `ci.yml` and from the versions bot (which moves to `master`), and delete the branches.
5. **The website**: the per-channel downloads section (not in this repository) and the wiki.

## Not tested yet

- The bridge for real: download, install, open stable and close. It can only be tested with a published stable that carries the importer (step 1), or with a test feed.
- The importer with a real experimental installation (the owner's PiCode will be the first).

## Log

- **L1** (2026-11-29) — *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"*
- **L2** (2026-11-29) — *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."* · *"Sí, empieza"*.
- **L3** — Map: each channel is another installation (folder, `%APPDATA%\PiCode <Channel>`, `~/.picode-<channel>`, its own AppId) and the pi profile lives in `<installation>/data/pi-agent`. A normal update to stable would install alongside, empty. That's why the bridge installs stable and it's **stable** that copies the data on startup, with the old version already closed.
- **L4** — Decision: *PiCode Dev* uses the `stable` quality (same defaults as what's published) and carries no `updateUrl` (the updater stays off).
- **L5** — Done on `feat/single-channel`: T1, T2, T4 and T5; T3 partly. Tests: 9 copy tests (mocha), 15 server tests (`node --test`), editor types (a single error, in `extHostNotebookStatusCommands.test.ts`, which wasn't touched), `l10n check` and `docs check`. The copy tests were written alongside the code: no prior RED was seen.
- **L6** — Independent review (risk 1 and 5). Three failures, fixed in one batch:
  - **B1:** the bridge note was deleted even if nothing had been brought over, and a stable that had already started once counted as "in use". Now the note stays until its copy arrives, and a mark (`picode-channel-fresh.json`) remembers that what stable wrote while waiting can be replaced.
  - **B2:** stable waited 20 s on every launch if an old version was still open. Now it only waits for the copy the user moved; the others are left for another launch, without waiting. Open = its `code.lock` names a live process.
  - **B3:** the copy ran after Chromium loaded its `Local State` (the key of the keys), so the account and connections couldn't have been read. Now it runs in `src/main.ts`, before the app is ready (`picodeChannelImportEarly.ts`). **Not tested in a real installation.**
  - **Also:**
    - A stable in use no longer picks up leftovers from a version uninstalled long ago; only what the user moves with the bridge.
    - The welcome shows in the first window, not in every one.
    - The bridge opens stable when the old one has closed its windows.
    - If stable is open, the bridge asks to close it instead of launching the installer.
  - Tests: 14 green. The B1 and B2 tests were written after the review, which showed the failures with its own probes; they weren't run against the previous code.
- **L7** (2026-11-29) — *"saca la 3.0.0 digamos como nueva release con todo lo que estabamos haciendo"*, *"recuerda borrar ya las ramas experimental y beta"*, *"yo quiero que cambien todos a stable"*, *"quiero que sea automatico"*, *"y borra toda rama temporal"*. Stable 3.0.0 ships from `master` (PR #360; the tag was pushed by hand because the commit carried a `[skip ci]`). The updates server already serves `beta` and `experimental` from `master` (checked live). The `beta`, `experimental` and temporary branches are deleted. The bridge is now automatic and only installs a stable 3.0.0 or later; the first two bridge runs, which had the button, were cancelled before publishing anything.
- **L8** (2026-11-29) — *"ya no quiero releases de exp o beta, yo quiero solo estable"*, *"y borra tags y releases de exp y beta"*. The bridge installers were uploaded to the 3.0.0 release (`PiCode-move-from-beta|experimental-setup.exe` and their `.zip`s), the `updates/beta` and `updates/experimental` notices point there (PR #365; the signature covers version and sum, not the address: all four still verify and all four links answer 200), and all beta and experimental releases and tags were deleted. Only the 3.0.0 release and the `master` branch remain on GitHub. **Pending:** when nobody is left on beta or experimental, the `updates/beta` and `updates/experimental` notices and the `PiCode-move-from-*` files.
- **L9** (2026-11-29) — *"Sí, quítalo"* (remove support for beta and experimental releases from the pipeline). `release.yml` stops with an error if `picodeVersion` carries a suffix, no longer publishes prereleases or sends `TomasPlatero.PiCode.Beta` to winget (that package stays at its last version); `build.sh`/`build.mjs` only stamp `stable` and `dev`; `release.mjs update-feed` rejects `beta` and `experimental`; `build/release-notes/beta.md` and `experimental.md` are out. The bridge and data-copy code stays: it's used by the bridges already published and by the stable that receives them.
- **L10** (2026-11-29) — *"pq me sigue saliendo experimental?"*, *"Sí, arréglalo"*. On the owner's computer the bridge installed stable (about 5 minutes), but the window closed before finishing and nobody opened stable. There was also data from a stable tested on November 9, so the copy took it for a stable in use and only brought over files written by hand. Fix in stable: when the user moves over with the bridge and stable already has data, that data is set aside whole to `PiCode (before the move)` (and the pi profile to `pi-agent (before the move)`) and the copy arrives complete; nothing is deleted. On the owner's computer it was set aside by hand and stable 3.0.0 was opened. Pending: the first launch copies the pi packages (≈36.000 files) before showing a window and takes several minutes without any sign; and if the bridge is closed during installation, stable doesn't open until the bridge is opened again (that lives in the already published bridge).
