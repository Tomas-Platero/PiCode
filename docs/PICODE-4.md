# PiCode 4.0

Branch: `feat/4.0` (from `master`, after 3.2.1). Everything ships together; nothing is published without the owner saying so.

> What happens on your computer is **FREE**. What uses our cloud is **PRO**. Nothing that is free today becomes paid.

## What it brings

- **S1 · See everything inside** (free): in *Artifacts*, PDF, video, audio, CSV, Excel and Word are viewed inside PiCode. PowerPoint still outside.
- **S2 · Time machine** (free): improves today's *Undo*. It also recovers what the AI deletes with a command, stays there after closing PiCode and lets you return to any earlier task.
- **S3 · Unread code** (free): marks what the AI changed and has not been looked at yet, like unread email, and explains it on request.
- **S4 · Checked** (free): when done, point by point what was asked and the proof it is done.
- **S5 · Pulse** (free): which AI does better, based on how much is undone or repeated.
- **S6 · Savings** (free): how much is saved with the cache and a notice before switching AI in the middle of a conversation.
- **S7 · Safe copies** (Pro): the time machine also in the cloud and encrypted.
- **S8 · Your memory everywhere** (Pro): project memory travels to every computer.
- **S9 · Your client's comments** (Pro): anyone opening a shared link writes a comment under the file; it reaches PiCode, the owner decides whether the AI fixes it and the same link shows the new version.

For later: PiCode on mobile and the community pulse.

## Tasks

| Task | Specs | Status |
| --- | --- | --- |
| T1 See everything inside | S1 | Done (`4ac5a362`) |
| T2 Time machine | S2 | Done (`62aab6e4`) |
| T3 Unread code | S3 | Done (`462b54a4`) |
| T4 Checked | S4 | Done (`98933c0f`) |
| T5 Pulse and savings | S5, S6 | Done (`656dccaa`) |
| T6 Safe copies | S7 | Done (`132f834d`), not tested against the real cloud |
| T7 Memory and comments | S8, S9 | Done (`132f834d`, `34a846cb`; web `8f9db2a`), not published |
| T8 Review, What's New, build | all | Done; tested in the build for what does not need a model or an account |

## To publish (the owner decides)

Done on 2026-12-11: server (#467), web with comments (PiCode-Website #21 and #22) and privacy policy.

Remaining:

1. Push `feat/4.0`, merge it into `master` and tag `v4.0.0`.
2. Replace "What changed" with the one in [`RELEASE-4.0.0.md`](RELEASE-4.0.0.md).
3. Publish the news on the web (PiCode-Website, branch `feat/whats-new-4`) and update the wiki.
4. Clean up temporary branches.

## Log

- L1 · 2026-12-11 · The owner: «pues ponte a ello en una rama nueva desde master», «la rama es sobre la 4.0 todo esteo va a al 4.0», «y haz también lo que había en el plan».

## Tested in the build (2026-12-11)

- With a real model: changes and *Undo*, going back (recovered a file deleted with a command), unread code, *Checked*, savings and a CSV in *Artifacts*.
- With the Pro account: safe copies (upload and recover), memory in the cloud (no duplicates when repeated) and a web comment to PiCode.
- Not tested: the notice when switching models (needs a very long conversation) and memory reaching a second computer.
