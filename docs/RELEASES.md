# 🚀 Releases

How a change travels from when it's written to when it reaches everyone. The rules for each
piece live in their place: the decision in [ADR-048](DECISIONS.md), the workflow in [`CI.md`](CI.md),
the feeds in [`DISTRIBUTION.md`](DISTRIBUTION.md) and [`updates/README.md`](../updates/README.md).

## 🗺️ The journey at a glance

```mermaid
flowchart LR
    dev["💻 New work<br/>(branch + PR)"]
    local["🧪 Local build<br/>PiCode portable"]
    ok{"All good?"}
    rel["🏷️ tag vX.Y.Z<br/>on master"]
    out["📦 release + feed<br/>updates/stable/"]
    dev --> local --> ok
    ok -- no --> dev
    ok -- yes --> rel --> out
```

1. Work enters by **pull request** (no branch accepts direct push except Admin).
2. It's tested in a **local build**: `npm run build` produces PiCode portable, with its data inside
   its folder, so it doesn't touch the installed PiCode's data.
3. When the owner approves it, a release PR bumps both versions in `product.json` and,
   after the merge into `master`, the tag:

   ```bash
   git tag v2.5.0 && git push origin v2.5.0
   ```

4. The **Release** workflow does the rest.

New versions of pi or Gentle AI are prepared and tested by the [daily agent](AGENTE-DIARIO.md), and they too wait for the owner's yes.

## 🔢 `product.json`'s two versions

**Both** have to be moved on every release, or the pipeline stops:

| Field | What it is | Rule |
| --- | --- | --- |
| `picodeVersion` | The release name (`2.5.0`). What the user sees. | Must be **greater** than the last release's. The tag is `v<picodeVersion>`. |
| `version` | The editor number (`1.148.0`). What the updater compares. | Must be **greater** than the one in the feed. If it doesn't grow, nobody gets the update. |

## 🩹 How it reaches each person

Every release is a full version. Unless the engine (Electron) changed, the pipeline also publishes a
**small zip** with only what differs from the previous release, tests it (old build + zip = new build) and
announces it in the feed next to the **Hotfix**, **Minor update** or **Release** tag. Portable and installed copies
download the small ones, adding up those of the versions they skipped; whoever has no complete chain, or meets any
failure, downloads the full version. Copies on 5.1.8 or earlier download the next release whole. All the detail, in
[`HOTFIX.md`](HOTFIX.md).

## 🛡️ What the pipeline watches by itself

| Guard | If it fails |
| --- | --- |
| The tag matches `v<picodeVersion>` | Stops: re-tag or fix `product.json` |
| `picodeVersion` is newer than the last release | Stops: bump `picodeVersion` |
| `version` is newer than the feed's | Stops: bump `version` |
| The feed generator accepts the version (never `--force`) | Stops |
| The feed is live on `master` | Retried 10 times; if not, the run fails |
| The small zip: signed, equivalent to the new build | Not published; the release ships whole |

And also, on every release:

- 🗑️ **A single release on GitHub**: the previous one is deleted (with its tag) *after* publishing the
  new one, so it's never left empty.
- 📝 **Release notes**: the description ([`build/release-notes/stable.md`](../build/release-notes/)),
  on top a summary grouped by type of change with icons and below GitHub's changelog.
- 📦 **Portable pack only** locally; the installer, only if asked.

## ⏳ When it reaches the user

The updater waits `update.minReleaseAge` (**120 h** by default) from publication before
offering the version: a release can take **up to 5 days** to arrive. It's on purpose; the feed date is never
touched to speed it up.

## ✅ Quick release checklist

- [ ] Tested in a local build.
- [ ] `picodeVersion` and `version` bumped in `product.json`.
- [ ] PR merged into `master`.
- [ ] Tag `v<picodeVersion>` pushed.
- [ ] **Release** run green and summary reviewed (version, SHA-256, live feed).
- [ ] Only that release remains on GitHub.

## 🌉 People coming from beta or experimental

Those channels don't publish anything anymore: the pipeline stops if `picodeVersion` carries a suffix (`3.1.0-beta`).
Their last version, the bridge, moves those people to stable on its own. The detail, in [`UN-CANAL.md`](UN-CANAL.md).
