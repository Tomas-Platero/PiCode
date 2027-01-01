# ☁️ Safe copies and memory everywhere (Pro)

Both off by default (*Settings › Account › Cloud sync*) and no changes on the server: they use new sync API resources (`picodeSafeCopies`, `picodeMemory`), which already require Pro and encrypt what they store.

## Safe copies

- After each response that changes files, they are sent as they ended up.
- Files with keys or passwords are not sent by their name (`.env*`, `*.pem`, `*.key`, `auth.json`…) nor what `.gitignore` ignores.
- Up to about 950 KB packed per response (what does not fit is left out); the server keeps the 20 most recent. One upload is one stored record, which holds just under 1 MiB.
- *PiCode: Recover Files from the Cloud* downloads them to a new folder; never overwrites.

## Memory everywhere

- On opening and every 30 minutes: imports the latest from the cloud and sends the whole memory if it changed. Merging is done by engram itself (`export` / `import`); importing twice does not duplicate (checked on 2026-12-11 with a test store).
- Exported memory also includes messages written to PiCode and to other agents sharing the store; the setting and the privacy policy say so.
- *PiCode: Sync Memory Now* does it immediately.
- With nothing new on either side, it is neither downloaded nor sent.
- Current limit: 10 MB packed and 40 MB unpacked (it was 3 MB until 2027-01-01, issue 559). Past it, or with the account full, PiCode says once that what is new doesn't reach the other computers; the memory stays whole on this one, and still receives theirs. Deleting memories doesn't make it smaller: the engine keeps what was deleted, so other computers delete it too.
- Over 1,000,000 characters it goes in parts (`picodeMemory-1`, `-2`…) and `picodeMemory` keeps the list. Older versions skip that list and send their own memory.
- The memory just sent and the one before stay; PiCode removes the older ones that went in parts. It removes only what an old list names: a part in no list may belong to an upload another computer has not finished. The server would keep twenty of each, and a big memory would push the history of everything else out of the 50 MB of the account.
- If a part is missing, the computer sends its own memory instead of failing for ever. If that, or two computers sending at once, leaves out something another one has, that one sends its memory again, once.

## Not tested

Against the real cloud: requires a Pro account.

## Your client's comments

- On the link page, a *Comments* box below the file: write and send, no account. Up to 1,000 characters and 100 unattended comments per link.
- Only the owner reads them. In PiCode a notice appears (checked every 10 minutes) and *PiCode: Comments on Shared Files* offers: request the fix (leaves it written in the chat, unsent), put the new version on the same link or mark it as done.
- Server: `POST /api/v1/share/:id/comments` (public), `GET /api/v1/share/comments`, `DELETE /api/v1/share/:id/comments/:comment`, `PUT /api/v1/share/:id`.
- Not deployed: until server and web are published it does not work.

## Free links, invitations and database copies (2026-12-22)

- **Free links:** a Free account with a verified email keeps 3 shared links (`assertMayShare` in the sync API). They need R2. Pro links still stop opening when Pro ends; free ones stay.
- **Invitations (website):** a Pro that has paid for 31 days, or was given Pro by hand, can invite 3 friends; each gets 30 days with no card. Only an account that never had Pro, with a verified email, once per mailbox. Rules in `PiCode-Website/src/lib/invites.ts`.
- **Database copies:** `/api/cron/backup` in the sync API writes an encrypted copy to R2 every Monday and keeps eight weeks. It needs `CRON_SECRET`, `PICODE_ENCRYPTION_KEY` and the R2 variables.
