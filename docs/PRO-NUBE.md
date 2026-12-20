# ☁️ Safe copies and memory everywhere (Pro)

Both off by default (*Settings › Chat and agent*) and no changes on the server: they use new sync API resources (`picodeSafeCopies`, `picodeMemory`), which already require Pro and encrypt what they store.

## Safe copies

- After each response that changes files, they are sent as they ended up.
- Files with keys or passwords are not sent by their name (`.env*`, `*.pem`, `*.key`, `auth.json`…) nor what `.gitignore` ignores.
- Up to about 3 MB per response; the server keeps the 20 most recent.
- *PiCode: Recover Files from the Cloud* downloads them to a new folder; never overwrites.

## Memory everywhere

- On opening and every 30 minutes: imports the latest from the cloud and sends the whole memory if it changed. Merging is done by engram itself (`export` / `import`); importing twice does not duplicate (checked on 2026-12-11 with a test store).
- Exported memory also includes messages written to PiCode and to other agents sharing the store; the setting and the privacy policy say so.
- *PiCode: Sync Memory Now* does it immediately.
- Current limit: 3 MB compressed.

## Not tested

Against the real cloud: requires a Pro account.

## Your client's comments

- On the link page, a *Comments* box below the file: write and send, no account. Up to 1,000 characters and 100 unattended comments per link.
- Only the owner reads them. In PiCode a notice appears (checked every 10 minutes) and *PiCode: Comments on Shared Files* offers: request the fix (leaves it written in the chat, unsent), put the new version on the same link or mark it as done.
- Server: `POST /api/v1/share/:id/comments` (public), `GET /api/v1/share/comments`, `DELETE /api/v1/share/:id/comments/:comment`, `PUT /api/v1/share/:id`.
- Not deployed: until server and web are published it does not work.
