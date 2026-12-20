# updates/experimental/ — The update feed for experimental installs

**The documents read by the updater of a PiCode Experimental installation.** Its latest version is the bridge that installs stable PiCode and brings the user's data along ([`docs/UN-CANAL.md`](../../docs/UN-CANAL.md)). The update server serves it from `master`.

| Path | What it does |
| --- | --- |
| `win32/x64/user/latest.json` | The latest build for the channel. |
| `win32/x64/archive/latest.json` | The archived version of the channel itself. |
| `whats-new.json` | The *What changed* summary of releases the channel already removed, so the What's New window also shows versions someone skipped. |

🔗 How it is generated: [`updates/README.md`](../README.md) and [`docs/DISTRIBUTION.md`](../../docs/DISTRIBUTION.md).

**When to edit it:** never by hand. It is written by `build/release.mjs update-feed` from the release pipeline (`--force` is never passed: if the generator refuses, the release stops).
