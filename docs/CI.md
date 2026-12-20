# CI and releases on GitHub

## ✅ Current state: active workflows (owner's decision, 2026-09-28)

The workflows were removed on 2026-09-27 (they used up minutes and money); on
2026-09-28 the owner asked to have build and release on GitHub again, and fast.
The previous decision is **reverted and dated here**.

There are two workflows:

- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — **CI**: on every
  push to `master`/`feat/**` and on every PR (ignoring `.md` and `updates/`),
  it compiles, runs the extension tests and uploads the packaged editor as an
  artifact. `cancel-in-progress` per branch: consecutive pushes don't pile up runs.
- [`.github/workflows/release.yml`](../.github/workflows/release.yml) —
  **Release**: triggered by a `v*` tag or manually (`workflow_dispatch`).
  It builds, creates the GitHub release with the zip and its SHA-256, generates the update feed
  and lands it on the channel branch **by opening and
  merging a pull request** (branches don't accept direct push except
  for the Admin role), and
  verifies the live feed.

## ⚡ Why it's fast

- **Caches**: `node_modules` + npm cache (pi's runtime covered too)
  and the electron binary, with a key per `package-lock.json`. With a warm
  tree, `build/build-helpers.mjs deps-current` skips the whole `npm ci` — it's the step that
  cost 5-8 min cold.
- **esbuild path**: the product build uses Microsoft's factory path re-enabled
  in `build-veloz` (compiling `src/` in seconds, not
  minutes), with `tsgo` stitched into the prepack as a type check.
- **One job, 4 cores**: the realistic target is ~10-15 min warm and
  under the 40 timeout. Cold (first time or lockfile moved) takes
  longer: that's `npm ci`, not a failure.

## 🔒 The hard rules the release enforces

The `picode-release` guide (skill) documents the procedure and its rules. The
workflow carries them inside so they can't be run wrong:

1. The **editor** version lives in `product.json →
   version`; **PiCode's** (the one that names the release and the
   updater shows) lives in the same file, `picodeVersion`. The tag must match
   `v<picodeVersion>`, and `version` must be strictly greater than the previous
   feed's.
2. The new `picodeVersion` must be **strictly greater** than the last
   published release (numeric comparison segment by segment, without the suffix).
3. The feed commit is read from the **built** `product.json`, not from HEAD.
4. The feed is generated **twice** with `build/release.mjs update-feed --platform win32
   --arch x64` and `--installed <previous editor version>`, one per target:
   `--target archive` (portable zip) and `--target user` (Inno's `user-setup`
   `.exe`, which is the target the installed product carries injected). Both carry
   `--picode-version`. `--force` is **never** passed — if the generator refuses,
   the release stops.
5. Both feeds are landed on the channel branch **through a pull
   request**: the workflow pushes an ephemeral branch
   `feed-ship-v<picodeVersion>` built from the channel branch, opens the
   PR and merges it right away (branch rules require a PR on all
   branches and the GitHub Actions app can't be an exception here). Then they're
   verified against `raw.githubusercontent.com` until they're live (10
   attempts of 20 s, with CDN cache bust), and the job summary warns if
   the repository is still **private** — the feed only reaches users with the
   repository public.

The zip is made with 7-Zip excluding `data/` (the portable profile isn't
product). The zip is also uploaded as a run artifact to debug without
downloading the release.

## 🚀 How a release is published

1. Version bump in `product.json`: `picodeVersion`
   (the release name, `2.5.0`) and `version` (the editor number,
   strictly greater than the previous feed's).
2. Commit, **pull request and merge** (branches don't accept direct push
   except for the Admin role),
   and then the tag: `git tag v<picodeVersion> && git push origin
   v<picodeVersion>`. The workflow does the rest: release + zip + SHA-256 +
   feed on the channel branch.
3. The run summary (Actions → Release → summary) carries the version, the
   commit, the SHA-256, the release and feed URLs, and the visibility notice
   if applicable.

The **manual route** of the `picode-release` skill is still valid as a backup
(for example, if Actions isn't available); the rules are the same.

## ⚠️ Known build traps (still current)

- **Runner/machine RAM**: packaging asks for more than 6 GB of heap. On a
  machine with 8 GB, `NODE_OPTIONS="--max-old-space-size=5632"`; with 16 GB,
  12288 is plenty. Ubuntu 24.04 also ships `systemd-oomd`, which kills the
  whole cgroup under memory pressure without writing "Killed" — disable it
  before building (`sudo systemctl stop systemd-oomd`).
- **GitHub asset downloads** during the build (`js-debug` etc.):
  anonymous ones run out (403 rate limit); with `GITHUB_TOKEN` in the environment,
  `fetch.ts` authenticates by itself.
- **Debian renames the arch**: `.deb` files are generated under `amd64`, not `x64`;
  `.rpm` under `x86_64`.
- **Installers in sequence**: `prepare` and `build` of each format are two
  invocations — in parallel, `build` runs before `prepare` creates the
  directory (`spawn /bin/sh ENOENT`).
- **npm 11 blocks install scripts** without explicit approval per full
  `name@version`: native package approvals live **in the tree**
  (committed) and `npm ci` reads them from there. If a dependency change makes them
  outdated, they have to be regenerated in the tree itself, not in a prepare script that no longer exists.
- **Windows looks for Visual Studio in fixed paths**: if the tree is another
  path, `vs2022_install=<path>` is the override it honors.
- **`zip` doesn't exist on Windows runners**: the release zip is made
  with 7-Zip (`7z a -tzip`), preinstalled there; the local release binary
  follows the same rule of excluding `data/`.
- **The Rust CLI asks for Perl, not installed OpenSSL**: `cli/Cargo.toml` turns on
  `vendored-openssl`, so OpenSSL is compiled into the build and the binary carries it
  inside. All that's needed is a complete Perl (Strawberry); the one
  Git ships is trimmed and won't do, but Windows runners already have one.
  CI caches `cli/target` (cold ~13 min, warm ~4) and
  `PICODE_REQUIRE_CLI=1` prevents publishing a release without the binary.

## 📌 The pin, without automatic watching

The VS Code pin (`host/upstream/stable.json`) is moved by hand (steps in
[`howto-build.md`](howto-build.md)). The workflow that watched it
(`pin-watch.yml`) is still removed; its logic was in git history.
