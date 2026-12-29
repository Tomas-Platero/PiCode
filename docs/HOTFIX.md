# 🩹 Small updates: hotfix, minor update and release

How a fix reaches people without them having to download the whole app, and what protects it
from ever ending up worse than it was. The decision is in [ADR-034](DECISIONS.md); the owner's
sentence and its translation, in [`AGENTS.md`](../AGENTS.md).

> *"Hay que pensar un sistema de hotfixes rápidos para esto que no sea rebuildeando todo."*
> *"No quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."*

## 🧭 The idea

Every release is a real version (`0.5.0` → `0.5.1` → `0.6.0`). The only thing that changes is
**how it reaches each person**:

| Who is on… | Receives |
| --- | --- |
| the exact previous version, with the portable app | a **small zip** with only the files that changed |
| any other version, or with an installer | the usual full release |
| any case where the small zip fails | the full release, alone and without warning of anything strange |

The result is **identical** in all three cases: the same files, the same version. There's no
"fixes" counter or separate numbering.

## 🏷️ The labels

The pipeline sets the label by looking at the changes (`node build/release.mjs kind`); the owner
can change it with the repository variable `UPDATE_KIND_OVERRIDE`.

| Label | When | Number |
| --- | --- | --- |
| **Hotfix** | fixes, performance and maintenance only | raises the last digit |
| **Minor update** | there's some new feature (`feat`) | raises the middle one |
| **Release** | doesn't fit in a small zip: touches the engine, dependencies, pi or the identity | whatever the owner decides |

The label doesn't decide the download: a Minor update can arrive as a small zip, and a Hotfix
can arrive whole if needed. In the editor it reads "Latest Version: Minor update 0.5.0".

A **Hotfix** doesn't wait the 120 h of `update.minReleaseAge`: it's offered at 6 h. The feed date
isn't touched; what changes is the wait. The other labels wait the usual.

## ✅ What can travel in a small zip

It's a **list of what's allowed**, not of what's forbidden: anything not on the list forces a
full release, without anyone having to remember.

| Goes in | Doesn't go in (→ full release) |
| --- | --- |
| `resources/app/out/` (the editor, the chat, the screens, the styles) | Electron: the `.exe`, the `.dll`, `.pak`, `locales`, snapshots |
| `resources/app/extensions/` (including the `extensions/picode` connector) | dependencies (`node_modules.asar`, native modules `.node`) |
| `resources/app/resources/` (icons and media) | pi and its pinned packages (`resources/pi-runtime`) |
| `resources/onboarding/` (the first-run wizard) | engram (`resources/memory`) |
| `product.json` and `package.json`, **only** the `version`, `picodeVersion`, `commit`, `date` and `checksums` fields | the product identity (name, AppId, mutex, `updateUrl`…) |

Also, no `.exe .dll .node .asar .pak .dat .bin .so .dylib .sys .msi` file ever travels, even if
it's in an allowed folder. A change that migrates user data (chats, settings, `~/.engram`)
doesn't go in either: **undoing** gives the files back, not the data that was already
transformed. That rule can't be checked by a tool; it's applied by whoever reviews the change.

To add a folder to the list you have to change `DELTA_ALLOWED_PREFIXES` in
[`deltaPackage.ts`](../src/vs/platform/update/node/deltaPackage.ts) and note it in the ADR.

## 🛡️ What protects the person

| What could happen | What covers it |
| --- | --- |
| the zip is for another version | the editor compares the version and, file by file, that the original is the expected one; if not, it downloads the full one |
| someone tampers with the zip or the server | the manifest is **signed** (Ed25519); without a valid signature with the product key, it isn't applied |
| the zip brings a path that leaves the folder (`..`, absolute, `C:`) | the whole package is rejected before touching anything |
| the zip is cut off or corrupted | SHA-256 check of the zip and of every file, before and after copying it |
| it's applied halfway | it's applied on a **copy** of the installation, not on the open one; if anything fails, the copy is deleted and nothing happened |
| Windows doesn't let open files be changed | the change is made with the app closed, by a script that waits for it to finish |
| the new version doesn't start | the script doesn't delete the previous one until the new one **proves it started**; if it doesn't within about 3 minutes, it closes it (only what runs from that folder, never another PiCode) and **puts the previous one back with the profile** |
| the folder can't be moved (another program is using it) | the script tries for about 30 seconds and then **opens the version that was there**: PiCode never stays closed |
| the portable profile (`data/`) | it's never in the zip and is always kept |

The proof that the new version started is: the script leaves an `update-verify`; the editor,
with the window open for a few seconds, deletes it and writes `data/.update-ok`. It's a test of
**startup**, not that every screen works.

## 🏗️ How it's done (CI)

The "Make the small update…" step of [`release.yml`](../.github/workflows/release.yml), with every release:

1. downloads the **previous** release of the channel (not deleted yet) and checks its hash;
2. `node build/hotfix.mjs make` compares the two real builds and generates the package, signed;
3. `node build/hotfix.mjs check` **tests equivalence**: copies the old build, applies the
   package to it and compares the result with the new build, file by file. If they aren't
   identical, the package isn't published (and a notice appears in the run);
4. uploads it as one more file in the release and announces it in the feed (`delta`, `kind`).

Any failure in those steps ends the same way: **no small package** and the full release, which
always works. A package is never published without checking.

The package comes from the two full builds, so **it doesn't avoid building the release**; it avoids
people downloading it whole. To see a change while working, `build/build-fast.sh` (without type
checking) or the loop in `docs/howto-build.md` still works.

> 🩹 **Fixed on 2026-10-28:** since 0.5.1 the step always said "the previous release doesn't match its hash" and
> every release came out whole. Cause: the working folder was in `RUNNER_TEMP` (`D:\a\_temp`); with those
> backslashes `sha256sum` prepends a `\` to the hash and `require()` loses the drive. Now the work goes in a
> folder relative to the repository and the hash is read from standard input. Checked on a real runner, end to
> end (signed small zip, identical files). A failure like that now comes out as a warning (`::warning::`), not as a note.
>
> 🧱 **And the build noise (2026-10-28):** with the hash right, 0.5.4 still came out whole because every build
> changes bytes in the binaries without changing what they do: the link time and debug GUID of each `.exe`/`.node`,
> the version number stamped into all of them, the commit and version of the `bin/picode` launcher, and the order of
> the files inside `node_modules.asar`. `build/hotfix.mjs` now recognises those differences (and only those) and **leaves
> the copy the person already has**; the zip doesn't carry them. The CLI (`bin/*-cli*`) is recompiled with new
> identifiers on every build: it's kept only if `cli/` didn't change between the two releases. `check` tests each kept file again.
> Measured with the real builds 0.5.3 → 0.5.4: 28 binaries kept, 15 files in the zip (~48 MB uncompressed versus
> 275 MB). The `build/hotfix.test.mjs` tests now run inside the step; if they fail, there's no small zip.
>
> 🌹 **And Gentle AI (2026-12-28):** 5.1.6 and 5.1.7 came out whole because Gentle AI is compiled on every release
> in a randomly named folder, and Go writes that folder into the program. `build/hotfix.mjs` now compares the
> `integrity.json` each build carries: if the version, source checksum, compiler and the rest match, and each program
> matches its own record, the person keeps the program and the record they have. `pin.json` is kept too when only
> `gentlePiVersion` changed, because the app reads only the Gentle AI version from it. Anything else needs the full download.
> Checked by compiling it twice for real on top of the published 5.1.7: 2 files kept, 19,156 identical.

## 🔑 The signing key

- The **public** part lives in `product.json` (`hotfixPublicKey`).
- The **private** part is the repository secret `HOTFIX_SIGNING_KEY` (the contents of the `.pem`).
  **It's required:** the pipeline checks it at the start (`check-signing-key`) and stops if it's missing or doesn't
  match the public one, because it also signs the full update notice (ADR-040).
- It's created with `node build/hotfix.mjs keygen --out <file.pem>`, which prints the public key.
- Changing the key requires a **full release** with the new public key inside: packages
  signed with the new one aren't valid for anyone still on the old one.

## 🧪 How it's tested

```bash
node --test build/hotfix.test.mjs
```

Tests without mocks: allowed and forbidden paths, package and equivalence, engine /
dependency / pi / identity changes (rejected), Gentle AI compiled again (kept) or changed (rejected), tampered file, original different from expected,
signature (missing, tampered, from another key) and the folder change script on Windows, both
when the new version starts and when it doesn't.

## 🧹 Copies left behind

A portable update is prepared in `<app>.update`, next to the app. Until 5.1.6 PiCode could never delete that
folder: Electron's own `fs` takes the `node_modules.asar` inside for a folder and always answers EBUSY. Every
full update then used a new `<app>.update-<timestamp>` of about 900 MB, and the small update, which starts by
emptying the folder, was never used on those computers. Since 5.1.7 it is deleted with `original-fs`
([`archiveStaging.ts`](../src/vs/platform/update/node/archiveStaging.ts)), and PiCode clears earlier copies once
per start. `<app>.old` and `<app>.bad` are left alone: they can still hold the profile.

## 🔁 The script that changes the folder

[`archiveSwapScript.ts`](../src/vs/platform/update/electron-main/archiveSwapScript.ts). Four conditions, each one
measured on Windows, and without any of them a portable update downloads and never installs:

- **It outlives the editor.** Windows closes the editor's children when it quits, so PowerShell starts the
  script through the Windows shell, hidden, which leaves it outside that group.
- **It inherits nothing open.** Electron keeps files of its own folder open and a plain child inherits them, so the
  script itself stopped Windows from moving the folder. The Windows shell passes none on.
- **It works from outside the app.** The editor's working folder is the app folder; a script that inherits it stops
  Windows from moving that folder.
- **It lives beside the app** (`picode-update-<pid>.cmd`), not in the temporary folder, because a portable copy keeps
  its own in `data/tmp`. It deletes itself when it finishes.

Copies up to 5.1.7 carry the earlier script, so they need one last manual download.

## ⚠️ Known limits

- **Only the portable version** receives the small zip. The installed one (Inno) updates with its
  installer; giving it a folder of changes makes no sense.
- **Only from the previous version.** The "one release per channel" rule deletes previous
  ones; anyone two versions behind receives the full one.
- **Pi, engram and dependencies** never travel in a small zip (see the table). When we
  look at what's in `resources/pi-runtime`, that door can be opened with its own check.
- **The startup test isn't a functional test:** a broken screen that doesn't stop the window
  opening doesn't undo itself.
- **There's no channel yet to push a fix to whoever already has the latest version** without raising the
  number: every hotfix is a new version.
- **When the internal version changes length** (`1.142.9` → `1.142.10`, `1.142.99` → `1.142.100`)
  the release comes out whole: that version is stamped into all binaries, and with a different length the rest of the file shifts, so you can no longer prove only the stamp changed. It happened in 0.5.6;
  the following ones (`1.142.10` → `1.142.11`…) carry a small zip again.

## 📱 Remote Mobile

The first release that carries Remote Mobile adds `selfsigned` to the dependencies (`node_modules.asar`), so it must be a **full release**. The bridge and its screens live under `resources/app/out/`, so later changes to them can travel as a hotfix, as long as they add no dependency and migrate no data. Details: ADR-058.
