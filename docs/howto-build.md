# How to build PiCode from source

This document describes how PiCode is built from its own source: what the tree is, what each
build phase does and what we do on the day it's time to bring in a new version of VS Code.

It doesn't replace the release. The **precompiled ZIP** is still the path for anyone who just
wants to use PiCode (assembled by `build/stage-distribution.sh`, described in
[`DISTRIBUTION.md`](DISTRIBUTION.md)). This is the path for anyone working on the core who
needs to rebuild.

Building from source lets the product be applied to `product.json` **before** compiling, lets the `checksums` be calculated over the result and lets a behaviour change be written in TypeScript, in the tree itself: no patching a minified bundle.

**What changed on 2026-09-27**, and the reason this document reads differently: the tree
stopped being the throwaway result of applying patches on each build and became **PiCode's source**, versioned in this repository. There's no download or patch phase anymore, and dependencies are installed once.

## 🗺️ Index

- [What the tree is](#what-the-tree-is)
- [The chain, by layers](#the-chain-by-layers)
- [Dependencies on Windows](#dependencies-on-windows)
- [How to build](#how-to-build)
- [Bringing a new VS Code version](#bringing-a-new-vs-code-version)
- [The retired path: the patches (deleted)](#the-retired-path-the-patches-deleted)
- [Verification status](#verification-status)

## What the tree is

The editor tree **with PiCode's changes already inside**. It came from here:

```text
  Microsoft VS Code 1.135.0  (commit 08d4889f, el tag y el commit de host/upstream/stable.json)
        │
        │  el juego de parches heredado   patches/vscodium/**
        │  (verbatim de la revisión de VSCodium fijada en upstream/vscodium.json)
        │
        │  los cambios propios            patches/picode/**
        │
        │  la capa de producto            product.json
        ▼
  la raíz del repositorio   ←  esto es PiCode, y aquí se trabaja
```

That work was done **once**: first it was recorded as a commit in the git that lived inside the tree, and the same day **the tree moved to being versioned in this repository** (owner's decision, 2026-09-27 — commit `396b3d7`). From then on:

- **nothing is downloaded**: the tree is already there;
- **no patch is applied**: the changes are the code;
- `patches/**`, `upstream/vscodium.json` and the history bundle **were deleted** on 2026-09-27:
  they aren't build input, and the provenance that matters is `host/upstream/stable.json`.

What that step brought, and worth not confusing: since Microsoft's source now lives **inside this repository**, the `CONTRIBUTING.md` prohibition went up a level — what can't be done is **pushing this repository to a public origin**. Publishing it is the owner's decision alone. The history before the import was saved in a bundle outside the repository (`.scratch/picode-source-history.bundle`, 54 MB).

## The chain, by layers

The layers that formed the tree, and what the build does with them today. The order of the first three isn't negotiable —that's how the tree was built— but **the build no longer runs them**.

| Layer | Source of truth | What it contributed | Does the build run it? |
| --- | --- | --- | --- |
| Source | `host/upstream/stable.json` | The exact VS Code the tree descends from. | No (provenance) |
| Inherited changes | *(were `patches/vscodium/**`)* | Everything VSCodium already removes (telemetry, Copilot, cloud, updates, signing, onboarding…), today **code inside the tree**. | No |
| Own changes | *(were `patches/picode/**`)* | PiCode's source changes, today **code inside the tree**. | No |
| Product | `product.json` | Branding, gallery, URLs, key pruning, **version**. It's the **only** source of PiCode identity. | **Yes** — phase 1, idempotent and **it undoes itself**: a channel build stamps it, uses it to package and puts it back as it was when it finishes |
| The tree | the repository root | All of the above already applied, and it's where you edit. | It's the input |
| Packaging | `build/stage-distribution.sh` | Portable profile, first-run settings, panel as a built-in extension, icons and names. | **Yes** — phase 5 |

## The channel stamp and its rollback

A build with a channel (`PICODE_CHANNEL=stable|dev`) writes the channel **into the tree's `product.json`**: `quality`, the `updateUrl` branch, the install identity and the folder names are what the compiler and the packager read. That's a stamp, not a change: the channel belongs to the **packaged** product, and the tree goes back to what it was.

The original is copied to `.scratch/product.json.source` before stamping and restored on exit — good build, failed build or `Ctrl-C` — so after compiling the tree is clean. If the build dies abruptly (no exit trap), the copy is still there and the next phase 1 puts it back **before** reading anything.

### A local build doesn't pass as the installed copy

A build made on your machine (`npm run build`) is PiCode, the same product that gets published, as a portable (`PiCode-Win32-x64`): its data lives inside its folder (`data/`), not in the installed copy's. Outside GitHub Actions it comes out as `PiCode - … (local build)`, with its own identity for Windows. With the same one, Windows treated them as a single program and its shortcuts ended up opening the `D:` build.

It doesn't keep the `picode://` links either if another copy already has them. To test sign-in with a local build, start it with `PICODE_CLAIM_LINKS=1`, and then open the installed copy so it gets them back.

## Dependencies on Windows

The scripts are in **Bash**, so on Windows they run from **Git Bash** (included in Git for Windows). PowerShell doesn't work for these scripts.

| Tool | What for | Installation |
| --- | --- | --- |
| **Git for Windows** | Git **and Git Bash**: without it there's no shell for the scripts. | `winget install --id Git.Git -e` |
| **Node.js 24.20.0** (what [`.nvmrc`](../.nvmrc) says) | `npm ci` and the gulp tasks. With nvm-windows: | `nvm install 24.20.0` and then `nvm use 24.20.0` |
| ~~**jq**~~ | **No longer needed for anything.** The build reads and writes JSON with `node`; the last script that used `jq` (`build/utils.sh`) was deleted on 2026-09-27 along with the patch apparatus. | — |
| **Python 3.11** | VS Code's build system asks for it for native modules (`node-gyp`). Measured: with **3.14.7** `node-gyp` got as far as MSBuild without complaining, so the version **wasn't** the obstacle; 3.11 is what upstream documents and what's recommended. | `winget install --id Python.Python.3.11 -e` |
| **Rustup** | Compiles some of VS Code's native modules. It rewrites `PATH` when done: restart the shell. | [rustup.rs](https://rustup.rs/) or `winget install --id Rustlang.Rustup -e` |
| **7-Zip** | Packages `.zip` files. | `winget install --id 7zip.7zip -e` |
| **Visual Studio 2022** (Community or Build Tools) with *Desktop development with C++* **and the Spectre libraries** | `node-gyp` compiles native modules with MSBuild. **Without the Spectre libraries the build stops** with `error MSB8040` in `@deviceid` and `@windows-registry`. | See the command below |

The Spectre component is added to an existing installation with the Visual Studio installer. It needs elevation and it's worth closing Visual Studio first:

```powershell
& "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vs_installer.exe" modify `
  --installPath "C:\Program Files\Microsoft Visual Studio\2022\Community" `
  --add Microsoft.VisualStudio.Component.VC.Runtimes.x86.x64.Spectre `
  --quiet --norestart
```

Checked without installing anything:

```bash
VSW="/c/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe"
"$VSW" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Runtimes.x86.x64.Spectre -property installationPath
# sin salida = el componente NO está, y la instalación de dependencias se parará con MSB8040
```

Node can also be downloaded from [nodejs.org](https://nodejs.org/); if you use the installer, it's worth ticking the option to install the C++ build tools.

Quick `PATH` check, from Git Bash:

```bash
node --version    # debe casar con .nvmrc (24.20.0)
npm --version
python3 --version # debe ser 3.11.x
cargo --version
7z i 2>&1 | head -1
git --version
```

If anything doesn't show up, add its directory to `PATH` (System Properties → Environment Variables → Path) and open a new shell.

### Actual state of the dependencies on the machine where the pipeline was written

Measured on 2026-09-23. It's noted here so nobody takes it for granted:

- **All of them are installed, and none is visible to the `bash` of the session where it was measured.** The shell inherits a `PATH` *snapshot*: what gets installed with `winget` or `rustup` **during** a session doesn't appear in that session, even though a new terminal does find it. Paths: `jq` → `…\WinGet\Packages\jqlang.jq_…\jq.exe`; `7z` → `C:\Program Files\7-Zip\7z.exe`; `cargo`/`rustc`/`rustup` → `C:\Users\%USERNAME%\.cargo\bin`.
- **MSVC is there**: Visual Studio 2022 Community with `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` (checked with `vswhere`). `cl.exe` isn't on `PATH` and isn't needed: `node-gyp` finds it through `vswhere`.
- **The Spectre component is missing** (`Microsoft.VisualStudio.Component.VC.Runtimes.x86.x64.Spectre`). This is the only missing dependency that has been checked, and **it was the one that stopped the build**.
- **Node is 24.20.0**, not the 24.18.0 that `.nvmrc` pinned that day (today `.nvmrc` also says 24.20.0). It's the same 24 line, and VSCodium skips the check with `VSCODE_SKIP_NODE_VERSION_CHECK=yes`.
- **Python is 3.14.7**, not 3.11. It wasn't the obstacle: `node-gyp` invoked MSBuild and the failure came from there.
- **`shellcheck` isn't installed**, so the scripts have only been validated with `bash -n`.

## Bringing a new VS Code version

The two pins no longer **drive the build**: they are the tree's provenance.

| Pin | What it records |
| --- | --- |
| [`host/upstream/stable.json`](../host/upstream/stable.json) | The **VS Code** commit the tree descends from: `tag`, `commit`, `repository`. **It's the only pin left**: `upstream/vscodium.json` and `build/vscodium-product.json` were deleted with the patch apparatus. |

On the day a new version comes up, the work **isn't** reapplying patches: it's **merging the two versions**. This repository received the tree as a squashed import (without VS Code's history inside), so the merge happens in a disposable clone that does have that history, and the result comes here as a normal commit. **None of the steps below has been run yet**: read it as a plan, not a tested recipe.

1. Set up a working clone **with VS Code's history**: `git clone
   https://github.com/microsoft/vscode .merge-work` and check out the commit that
   `host/upstream/stable.json` names. The shallow bundle used the first time **no longer exists** —
   it was never committed; a full clone serves the same purpose and doesn't depend on this machine.
2. Merge there: `git -C .merge-work merge <new-commit>`. Conflicts come up one by one with
   context, instead of a `git apply` that stops without saying where.
3. Bring the result home: copy the merged tree over the repository root (without touching
   `node_modules` or `out*`) and commit here — the merge commit is the new
   provenance. `git status` in the parent is the control: if only what the merge changed changed,
   it came in clean.
4. Update `tag` and `commit` in `host/upstream/stable.json`, and — if the product delta needs
   adjustments for the new version — apply them in `product.json`. There are no
   patches to re-vendor: they were retired on 2026-09-27.
5. Check the tree is still what the build expects: `./build/build.sh -o`. And save the merged
   history as a bundle again, for the next version.
6. Build and confirm it starts.

`RELEASE_VERSION` comes from `product.json` (`version`), which has been the **only**
home of the version since phases 1-5 were retired. `host/upstream/stable.json` no longer pins it.

The pin moves **by hand**: the weekly CI watcher that opened the PR with the new pin was
removed, and [`docs/CI.md`](CI.md) explains it.

## How to build

```bash
npm run build                      # lo mismo, en un comando: PiCode portable (--installer añade el instalador)
./build/build.sh          # comprueba la fuente, instala si falta, compila, empaqueta y remata
./build/build.sh -o       # solo comprobación: segundos, sin instalar ni compilar
./build/build.sh -i       # fuerza la instalación de dependencias aunque el estado cuadre
```

- **`./build/build.sh`** runs the 5 phases. It needs the full dependencies from the previous
  section, but only the **first time**: `npm ci` repeats only when the state VS Code recorded
  stops matching, which is what `build/build-helpers.mjs deps-current` answers.
- **`./build/build.sh -o`** stops **inside phase 1**, after checking the source and the
  identity and before installing anything; it exits with code 0 and **builds nothing**. In
  practice it takes seconds, and it's how to know the tree is the right one before paying for a
  long build.
- **`-f` doesn't exist**, on purpose: it used to delete the tree. That tree is the source and the only
  place it exists; the flag errors and explains it.
- **`-s`** is accepted with a warning: it meant "reuse the tree instead of downloading it", and since
  2026-09-27 that's the only thing that can happen.

`OS_NAME` is derived from `OSTYPE` (Git Bash → `windows`) and is **required**: an `OSTYPE` from which
`windows`, `osx` or `linux` can't be derived is a hard error.

**Where everything ends up:**

| Path | What it is |
| --- | --- |
| The tree | **PiCode's source.** It's edited, committed and lives in **this** repository. |
| `./PiCode-Win32-x64` | The packaging output (phases 4 and 5). |
| `./PiCode-Win32-x64/PiCode.exe` | The executable built from source. |

The tree **is versioned in this repository** since 2026-09-27; `./PiCode-Win32-*` is packaging output and stays ignored. Microsoft's source lives in here, so the publishing rule is the one in `CONTRIBUTING.md`: this repository isn't pushed to a public origin without the owner's decision.

### The development loop (see a change in seconds, without packaging)

To change code and see it in the editor you don't need to go through the 5 phases. With the factory path reactivated (esbuild):

```bash
cd the tree
npm run transpile-client      # src/ → out/ : 7.559 ficheros en ~7 segundos
npm run watch                 # y a partir de ahí, re-transpilación al guardar
scripts\code.bat              # arranca el editor DESDE out/ (la primera vez baja Electron)
```

Things worth knowing in this mode, so they don't surprise you:

- The interface comes out **in English**: development mode deliberately skips the translation step.
  Spanish is added by packaging, and that's what `./build/build.sh` is for.
- `transpile-client` **doesn't type-check**. The check waits until building the product (and in
  the loop you can have it separately with `npm run gulp watch-client`).
- Development's `out/` **is never packaged**: the product build writes its own
  outputs (`out-build`, `out-picode-min`) and isn't overwritten by this.
- `npm run build-fast` is dead (it inherited references to an extension VSCodium deleted);
  don't use it until it's cleaned up.

### What was measured when the build used patches

This list is from the **retired** path (the download and patch phases). It's kept because it was
the real verification work of that chain and because the defects it found — above all
the icon one — are still true today.

**Note on numbering:** the phase numbers that appear here (and in the whole retired section) are those of the **old, 8-phase** build. Today's build has 5, and in it "compile and package" is no longer phase 7.

- `./build/build.sh -o` has been run **twice**, output **0** both times, with
  **50 patches applied** (43 from `patches/vscodium/*.patch`, 6 from
  `patches/vscodium/windows/*.patch`, 1 from `patches/picode/*.patch`) and the **2 JSON actions**
  of deletion (`52-ext-copilot-remove-it.json` and `80-ui-disable-onboarding.json`,
  148 paths). Zero `.rej`.
- `./build/build.sh -s` has been run on an already prepared tree, output **0**.
- Phase 8 (`build/stage-distribution.sh`) has been run on a **synthetic** packaging output,
  output 0.
- **The full chain to `PiCode.exe` has been run** on this machine, after installing Visual Studio's Spectre component. Result: `compile-src … with 0 errors`,
  phase 7 complete, phase 8 applied, and the tree in `./PiCode-Win32-x64/` with its `PiCode.exe`
  (221,987,328 bytes, `ProductName "PiCode - Agentic Code Editor"`, `CompanyName "PiCode"`,
  `FileVersion 1.135.0`) and its portable profile `data/`.
- **Defect found when running it, already fixed:** the first compile's `PiCode.exe` carried
  **VS Code's icon**. The executable's icon is decided **when packaging**: `build/lib/electron.ts` declares `winIcon: 'resources/win32/code.ico'` and
  Windows packaging applies it with `rcedit(executablePath, { icon })`
  (`build/gulpfile.vscode.win32.ts`). Phase 8 only replaced the **internal** copy
  (`resources/app/resources/win32/code.ico`) and **after** packaging, so the icon already embedded didn't change. Now the icon branding — and the redrawing of the two Start menu tiles — is **in the tree**: the branded files live in
  `resources/win32/` and are committed; to change them, change them there before
  packaging (the `build/prepare_vscode.sh` that did this branding died with the patch apparatus).
- **Verified after the fix, beyond doubt:** parsing the PE resource directory, the **7 frames** of `build/distribution/picode.ico` (16, 24, 32, 48, 64, 128 and
  256) are present in `PiCode.exe` **byte for byte**. Watch how you measure it:
  `System.Drawing.Icon` can't read `picode.ico` (its frames are compressed in PNG) and
  `ExtractAssociatedIcon` returns a rescaled bitmap, not the native frame — comparing that way
  gives "different" even with the right icon in place.

## The retired path: the patches (deleted)

On 2026-09-27 the owner decided PiCode isn't maintained with patches, and the whole apparatus was **deleted**: `patches/**` (our own and the ones inherited from VSCodium), `build/get_repo.sh`,
`build/prepare_vscode.sh`, `build/patch.sh`, `build/update_patches.sh`, `build/version.sh`,
`build/utils.sh`, `build/vscodium-product.json`, `upstream/vscodium.json` and `build/ci/pin-check.sh`.

What was worth keeping from that path is in other hands:

- **The changes are the source**: the tree, versioned in this repository.
- **Provenance is a single pin**: `host/upstream/stable.json` (commit `08d4889f`, VS Code
  1.135.0) and the plan for the next version is higher up, in *Bringing a new VS Code version*.
- The full before/after history of patching also exists in the local bundle
  `.scratch/picode-source-history.bundle` (outside version control: backup of this machine).

The `!!APP_NAME!!` placeholders and the suffix rules `.patch.no` / `.patch.yet` died with
the machinery: nothing expands or applies them. What a patch once did is today written
straight in the tree and committed.

## Verification status

### The tree's own source (2026-09-27): what was measured when phases 1-5 were retired

- Full chain `./build/build.sh`, in normal mode on this machine (16 cores):
  compile and package → `PiCode.exe` → stage. Measured separately with the build's exact commands and output 0 in every phase: **compile 5 min 05 s**
  (`compile-src` with gulp-tsb = 264 s, 85 % of the time), **package 36 s**,
  **stage 17 s**. Full build in normal mode: **≈ 6 minutes** with the dependencies already
  installed. The raw log is in `.scratch/baseline-{prepack,pack,stage}.{log,time}`
  (outside the versioned tree).
- **Updated the same day, with the esbuild switch returned to its factory value**: the chain was measured again end to
  end and **smashed its own numbers** — compiling went from 5 min 05 s to **41 s** (inside are
  14 s of type checking, zero errors), packaging from 36 s to 2 min 23 s (bundling from
  source costs ~100 s) and the **full build, from ~6 min to 3 min 34 s**, with the editor
  starting afterwards. The `rimraf` of `out-build/` still costs ~3 s: not a lever, and now
  less so.

- The prepared tree was recorded as a commit in the tree's git (`5945775f`, on top of
  the virgin commit `08d4889f`). After that `git status` is **clean**: the 5,053 deleted paths, the 327 modified and the 40 added become history.
- The source and identity check of phase 1 was run against the real tree and passes:
  product name, company name in `electron.ts`, Windows icon that the packager reads,
  server and connector manifest, all present.
- `build/build-helpers.mjs deps-current` was run against the real state and answered that it **matches** (node
  24.20.0). That's what lets `npm ci` not run again.
- `bash -n` and static analysis of the touched scripts come out clean. On that date CI was
  off; it came back on 2026-09-28 (`.github/workflows/ci.yml` and `release.yml`), and
  [`docs/CI.md`](CI.md) documents it.
- **Not measured:** the full compile and packaging with the new build. They take hours and haven't
  been run in this session. The first real build is what confirms it, and until then
  this isn't verified end to end.

### The retired path (measured on 2026-09-23)

Also with the old 8-phase numbering: here "phase 5" was the product delta and
"phase 7" compiling and packaging.

- The patch composition applies cleanly on the pinned source: VSCodium's set
  (43 + 6) plus `patches/picode/` give `exit 0` and **zero `.rej`**. It was reproduced three times in
  a separate clone and once more after this round's fixes.
- The vendored patches aren't mutated: the real check is a **manifest of content hashes**
  calculated before and after (`sha256` identical), not `git status` — while
  `patches/**` isn't tracked, a mutated patch would look the same as the current state. The
  pipeline expands templates in a temporary directory (`mktemp -d`) and the copy of
  `patches/` is never touched.
- What's vendored is **byte-identical** to the pinned VSCodium revision: it was extracted with
  `git show HEAD:<path>` from the *blobs*, which are LF, instead of copying the working
  tree (Windows' `core.autocrlf=true` left it in CRLF). `.gitattributes` pins
  `*.patch text eol=lf` so a new checkout doesn't convert it back.
- The `patches/picode/` patch applies **on top of** the VSCodium set (two hunks with
  *offset*, which is exactly what proves it composes) and also applies on unpatched source;
  `git apply --check` and `git apply -R --check` come out clean.
- Phase 5 was idempotent (the applier no longer exists): `apply-product-delta.mjs --check` on
  the full chain's `product.json` declared all keys present and, after
  `--write`, a second `--check` answered "already current" (`exit 0`). Today that role is
  filled by `product.json`, versioned in the tree.
- The `product.json` produced by phases 2–5 is **identical** to the
  `resources/app/product.json` of the shipped PiCode, excluding only the build stamps
  (`commit`, `date`, `version`, `checksums`, `serverDownloadUrlTemplate`): the path from
  source reproduces the ZIP path's product.
- `./build/build.sh -o` exits with `exit 0` (three times in a separate clone, plus one after the
  fixes) and leaves the tree prepared.
- The `package.json` branding and the electron metadata actually apply: after
  `./build/build.sh -o`, `package.json` has `version 1.135.0` and `author.name
  "PiCode"`, `build/lib/electron.ts` has `companyName: 'PiCode'` and the copyright with
  `PiCode`, and `resources/server/manifest.json` has `name`/`short_name` `PiCode`.
- Phase 8 on a synthetic packaging output exits with `exit 0` and is idempotent.

**Dependency failures, with the exact error (resolved):**

- **`./build/build.sh -s` stopped in phase 6 (`npm ci`).** It wasn't Python or Node:
  `node-gyp` invoked MSBuild and it answered
  `error MSB8040: Spectre-mitigated libraries are required for this project` in
  `@deviceid` and `@windows-registry`. The component
  `Microsoft.VisualStudio.Component.VC.Runtimes.x86.x64.Spectre` was missing. **Installed, the full chain finishes**; the symptom and its check are in the dependencies table.

**Not measured, and therefore not claimed:**

- `build/patch.sh` and `build/update_patches.sh` haven't been run (they're interactive and
  rewrite `patches/picode/*.patch`); only their syntax has been validated with `bash -n`.
  Both files, and the patches they wrote, were **deleted** on 2026-09-27.
- Phase 8 has been run on the real packaging of a full compile, but the resulting
  `PiCode.exe` hasn't been started on this machine.
- There's no static analysis of the scripts (`shellcheck` isn't installed).
- VSCodium's `undo_telemetry.sh` isn't run, but its effect has been in the tree since 2.4.1:
  the `mobile.events.data.microsoft.com` collector in `src/vs/platform/telemetry/common/1dsAppender.ts`
  points to `0.0.0.0` (ADR-045). It was the only URL of that kind left in `src/`.
- The Start menu PNG tiles (`code_150x150.png`, `code_70x70.png`) **are redrawn**
  from `build/distribution/picode.ico`, during preparation: packaging copies them
  before phase 8 can touch them. `build/README.md` explains why it's there and not in the
  *stage*.
- **Product configuration is read at runtime**, from
  `resources/app/product.json`. The marker `/*BUILD->INSERT_PRODUCT_CONFIGURATION*/` is a
  **comment inside an object literal** (`src/vs/platform/product/common/product.ts`)
  that's only replaced for the *web* target (`build/gulpfile.vscode.web.ts`); desktop packaging leaves it as is, so the app takes the
  `vscode.context.configuration()` path and reads the product from that file. Measured: the packaged bundle **doesn't contain `.picode`** anywhere and the packaged `product.json`
  has all the branding keys. Practical consequence, the opposite of what one might
  assume reading `build/next/index.ts`: **the delta phase 8 applies does take effect**, and
  branding can be fixed after packaging.
- **The only thing that has to be right BEFORE phase 7 is what the packager writes into
  the binaries**: the icon and the version strings that `rcedit` writes. That does get
  burned into the `.exe`, and fixing it afterwards requires running `rcedit` again
  (`node_modules/rcedit/rcedit.exe`), not copying a file.

**On `defaultChatAgent` and the limit of the minified core:** this path removes the limit of the binary path, because the source change is written in TypeScript before
compiling and the `checksums` are calculated over the final product. That said, with the
**current** `product.json` the `defaultChatAgent` object is still
declared (its URL subkeys are pruned one by one, keeping
`extensionId`, `chatExtensionId`, `provider` and `providerScopes`), so today the guards
that `patches/picode/` wrote —now code in the tree— are **defensive**: they protect the workbench on the day the tree stops
declaring the key, but they don't change the built binary's behaviour. For PiCode not to
declare Copilot by default also requires a change in `build/distribution/`, which is frozen.

## ⚖️ License

PiCode is a distribution of VSCodium, which is in turn a build of MIT-licensed VS
Code source. This path reproduces that chain; upstream licenses and attributions are
kept and documented in [`DISTRIBUTION.md`](DISTRIBUTION.md).
desktop, to try it without changing machine.
