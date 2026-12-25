# PiCode Cloud Sync API

The backend of PiCode's sync service: it implements the REST contract the editor's
Settings Sync engine expects, authenticates against Firebase Auth, and stores each
user's data in Firestore.

- Firebase project: `picode-7f24f`
- Client REST contract: `src/lib/contract.ts` (types) and the route table below

## 🔨 Development

```bash
cd cloud/sync-api
npm install
npm run dev   # http://localhost:3400
```

## 🔑 Environment variables

Create `.env.local` (it is not committed) with:

```bash
FIREBASE_PROJECT_ID=picode-7f24f
FIREBASE_CLIENT_EMAIL=<firebase-adminsdk@picode-7f24f.iam.gserviceaccount.com>
FIREBASE_PRIVATE_KEY=<the service account's private key, with escaped \n>
PICODE_WEB_ORIGIN=http://localhost:3600
PICODE_ALLOWED_CLIENTS=picode
```

`FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` come from the service account JSON:
Firebase console → Project settings → Service accounts → Generate new private key.
On Vercel they are set as project environment variables (never in the repository).

## 🗂️ Layout

```text
src/
  lib/                    # shared rules (no route logic here)
  app/api/                # contract routes (manifest, collection, resource, ...)
test/                     # pure rules: plans, retention
```

### `src/lib/` — shared rules

| File | What it does |
| --- | --- |
| `firebase-admin.ts` | The single initialization of the Firebase Admin SDK (one app, not one per request). |
| `auth.ts` | Verifies each request's Firebase token (sync headers). |
| `contract.ts` | The REST contract types the sync client expects (extracted from the editor). |
| `errors.ts` | The error routes turn into a response (no Next.js, so it can be tested on its own). |
| `http.ts` | Response helpers: the `x-operation-id` (UUID) carried by every response. |
| `store.ts` | The Firestore data model (paths alternating collection/document) and its transactions. |
| `crypto.ts` | Encryption at rest: brotli + AES-256-GCM in binary before writing (also reads the old formats). |
| `plans.ts` | What plan the profile declares (anything unrecognized is `free`). No Firestore. |
| `quota.ts` | Reads the user's plan and caches it briefly (the policy lives in `plans.ts`). |
| `retention.ts` | How many revisions per resource are kept (20) and what history is dropped when the quota fills. |
| `usage.ts` | 📊 The anonymous usage rules: which feed path is valid, which counters each check adds and the public summary. No Firestore. |
| `usage-store.ts` | The daily counters in Firestore (`usage/{day}`) and how they are read for the summary. |
| `connect.ts` | 🔌 Connecting GitHub and Jira: what is asked of the provider (with the server secret) and the `picode://` address back. Tokens never return to the editor. No network or Next.js. |
| `connect-proxy.ts` | 🔌 The closed list of GitHub and Jira calls the editor may request. No network or Next.js. |
| `connect-attempts.ts` | 🔌 Each Jira connection attempt: the account that opened it, how it is going and who may ask. No Firestore or network. |
| `connect-seal.ts` | 🔐 Token encryption, with its own key and bound to their owner and service. Without a key nothing is stored. |
| `connect-store.ts` | 🔌 Connections in `/users/{uid}/connectors/{service}`, attempts in `/connectAttempts` and redeeming the Jira code. |
| `connect-renewal.ts` | 🔌 Token renewal, one at a time, without losing a connection to a transient failure. No Firestore or network. |
| `stats-auth.ts` | Who may read `/api/stats`: only a caller carrying `STATS_TOKEN`; with no token configured, nobody. |
| `downloads.ts` | Downloads of each channel's current release, read from GitHub. |

### `src/app/api/` — routes

| Route | What it does |
| --- | --- |
| `../cron/backup/route.ts` | 💾 Weekly copy of the whole database to R2 (`backups/<date>.bin`, encrypted, two months kept; read it with `decrypt` then `openBackup`). Needs `CRON_SECRET`, `PICODE_ENCRYPTION_KEY` and the R2 variables. Keep `PICODE_ENCRYPTION_KEY` somewhere else too: without it the copied sync content cannot be read. |
| `health/route.ts` | Liveness: does not touch Firebase, useful to validate the deployment. |
| `feed/[...path]/route.ts` | 🔄 The editor's update check: counts and redirects to the GitHub feed. |
| `stats/route.ts` | 📊 Usage summary for the website's private dashboard (only with `STATS_TOKEN`). |
| `v1/manifest/route.ts` | Returns the manifest with `ETag` and answers `304` if unchanged. |
| `v1/resource/[r]/route.ts` | Lists a resource's revisions / adds one / deletes them. |
| `v1/resource/[r]/latest/route.ts` | The latest revision of a resource (`ETag`, `304`). |
| `v1/resource/[r]/[ref]/route.ts` | One specific revision by its ref. |
| `v1/resource/route.ts` | Deletes all the user's data + manifest. |
| `v1/collection/` · `v1/collection/[id]/` | Lists, creates and deletes collections (idempotent). |
| `v1/account/route.ts` | The account, its plan and what it has connected, with CORS (called by the editor renderer). |
| `v1/connect/atlassian/route.ts` | 🔌 Opens a Jira connection attempt and reports how it is going. Pro only (`402`). |
| `v1/connect/token/route.ts` | 🔌 For versions before attempts: exchanges an Atlassian code for the connection and stores it. Pro only (`402`); returns no tokens. |
| `v1/connect/proxy/route.ts` | 🔌 Makes a GitHub or Jira call with the stored connection. Pro only (`402`), on every call; without Pro, deletes the connections. |
| `v1/connect/disconnect/route.ts` | 🔌 Deletes a connection. Any plan. |
| `v1/connect/atlassian/callback/route.ts` | 🔌 Where the browser returns from Atlassian: asks to confirm the account and redeems the code. Without an open attempt (older versions), it sends it back to the editor through `picode://connect/callback`. |
| `v1/download/` · `v1/download/latest/` | `404` in v1 (unused), but authenticated and with plan checks. |

The full table of methods and response codes is below, under *API endpoints*.

## 🔌 API endpoints

All routes live under `/api/v1` (the client computes `<storeUrl>/v1`), require
`Authorization: Bearer <firebaseIdToken>` plus `X-Account-Type`, and always
return an `x-operation-id` header (UUID) for diagnostics.

| Method & path | Behavior |
| --- | --- |
| `GET /api/v1/manifest` | Manifest `{ latest, session, ref }` with `ETag`; `If-None-Match` → `304`. |
| `GET /api/v1/resource/:r` | Ref list `[{ url, created }, ...]`; `:r` sanitized to `[A-Za-z0-9_-]+`. |
| `GET /api/v1/resource/:r/latest` | Latest ref's ISyncData with `ETag`; `If-None-Match` → `304`; no data → `200`, `ETag: "0"`, empty body. |
| `GET /api/v1/resource/:r/:ref` | That ref's ISyncData with `ETag`; unknown ref → `404`. |
| `POST /api/v1/resource/:r` | Append new revision (server-minted UUID ref, manifest bump, transactional); optional `If-Match` → `412` (stale) / `409` (unknown ref); body > 4 MiB → `413`, or a revision that would not fit the store → `413`; answers `ETag: "<newRef>"`. |
| `DELETE /api/v1/resource/:r` | Delete the resource's refs; manifest entry reset to `"0"`. |
| `DELETE /api/v1/resource/:r/:ref` | Delete one ref; manifest updated if it was the latest. |
| `DELETE /api/v1/resource` | Clear all the user's data + manifest. |
| `GET/POST /api/v1/collection` | List `[{ id }]` / create (plain-text UUID id). |
| `DELETE /api/v1/collection/:id` | Delete one collection (idempotent). |
| `GET /api/v1/download(/latest)` | `404` (not used in v1). |

## 📏 Size limits

The request body cap is 4 MiB, but it is only a buffering guard: it bounds what
the server is willing to read, not what the store accepts. What is stored is
`content`, a binary envelope (brotli, then AES-256-GCM, plus 32 bytes of header)
in a Firestore Bytes field, and Firestore rejects any document over
1,048,487 bytes.

The limit that matters is therefore the stored envelope, checked after
compression in `writeResource`; the API answers `413 TooLarge` when a revision
would not fit the store. Compressible JSON (everything the editor syncs) fits
the full 4 MiB request cap; incompressible content tops out just under 1 MiB.

Error mapping follows the client contract: 401 Unauthorized, 403 Forbidden
(disallowed `X-Client-Name`), 404 NotFound, 405 MethodNotFound, 409 Conflict,
412 PreconditionFailed, 413 TooLarge; 429 responses may carry `Retry-After`.

Firestore layout (paths strictly alternate collection/document segments):

- `users/{uid}/sync/manifest` — `{ latest, session, ref, updatedAt }`
- `users/{uid}/sync/resources/{resource}/{ref}` — `{ content, machineId?, version, created, deleted }`
- `users/{uid}/collections/{id}` — `{ created }`

The manifest's `latest[resource]` entry is the authoritative latest ref and is
updated in the same transaction as every write.

## 🧾 Plans and quotas

Cloud sync is **Pro-only**. Every contract route calls `requirePro`, which
answers `402 PaymentRequired` for any account whose `users/{uid}.plan` is not
`pro`, so a free account can sign up and link the editor but stores nothing:
its quota is 0 on purpose and `PICODE_QUOTA_FREE_BYTES` is ignored.

The Pro quota is `PICODE_QUOTA_PRO_BYTES` (default 50 MiB), counted on stored
bytes and enforced inside the write transaction. A full quota costs **history,
not data**: before refusing a write, the oldest revisions are dropped (the
resource with the heaviest history first), and the latest revision of every
resource is never dropped. Only when every resource is down to its latest and
the write still does not fit does the API answer `413 TooLarge`, and the editor
then keeps syncing every other resource (`TooLarge` no longer stops the run).

## 🔐 Data encryption at rest

All synced resource content is **encrypted server-side before it is written to
Firestore** (AES-256-GCM, authenticated encryption). This is transparent to
clients: the editor still uploads and downloads plain content — encryption and
decryption happen entirely inside this API, so a leaked database dump never
exposes synced data in readable form.

- **What is encrypted:** every resource revision's `content`. The manifest
  (which only holds refs) and collection ids are not encrypted.
- **Algorithm:** brotli (quality 9), then AES-256-GCM with a random 12-byte IV
  and the 16-byte auth tag stored alongside the ciphertext.
- **Stored format (v3, written now):** a Bytes field,
  `"PCE3" | iv | tag | ciphertext`. It costs about half of the old text
  envelopes (`picode-enc:v1:` / `v2:`, base64 inside base64, ~1.78x their
  payload), which are still read so nothing has to be migrated.
- **Key:** the `PICODE_ENCRYPTION_KEY` environment variable must hold a
  32-byte key, base64-encoded (generate one with `openssl rand -base64 32`).
  Set it in Vercel like the Firebase credentials; never commit it.
- **When the key is unset:** encryption is bypassed and content is stored
  compressed but readable (`"PCZ3" | brotli`), so development works with zero
  configuration; the API logs a warning once per process. Setting the key later
  encrypts new writes, while previously stored values keep being served.
- **Client impact:** none. Reads always return plaintext; a value that cannot
  be decrypted (wrong key or corrupt data) answers `500 DecryptionFailed`
  instead of ever returning garbage.

## 📊 Anonymous usage

The editor's `updateUrl` is `https://www.getpicode.app/api/feed/HEAD/updates` (the build seals
the branch per channel). Every update check therefore passes through
`GET /api/feed/<branch>/updates/<quality>/<platform>/<arch>[/<target>]/latest.json`, which
answers `302` to the same path on `raw.githubusercontent.com/Tomas-Platero/PiCode` — GitHub
stays the only home of the feed — and adds to that UTC day's counters on the way. A failed
count is logged and ignored, and counting never holds the answer more than 1.5 s.

What is read, and nothing else:

- **The path:** channel (from the branch), OS, architecture and package (`user`, `archive`…).
- **`X-PiCode-Version`:** PiCode's own version (`picodeVersion`).
- **`X-PiCode-Active`:** `day,week,month` — which periods this is the install's first check
  in. The editor works it out from the last day it checked (stored locally), so active
  installs are counted with **no id, no IP and no stored request**.

Firestore layout: `usage/{YYYY-MM-DD}` → `{ checks, active: { day, week, month }, os, arch,
channel, version, package }`, numbers only. The breakdowns count only the first check of the
day, so they add up to the day's active installs. A check that sends `X-PiCode-Usage: off`
(the person turned *Help Improve PiCode* off, `picode.privacy.shareUsage`) is redirected and
not counted at all; that editor sends neither of the two headers above (ADR-045). Turning
updates off in the editor (`update.mode: none`) stops the checks too.

`GET /api/stats` is the summary behind the website's **private** dashboard. It answers only a
caller that sends `Authorization: Bearer <STATS_TOKEN>` (the secret is set in Vercel, in this
project and in the website's, and the website's server is the one caller); anyone else gets a
`404`, and with no `STATS_TOKEN` configured nobody gets in. The response:

```json
{
  "days": [{ "date": "2026-10-26", "active": 0 }],
  "activeToday": 0, "activeLast7Days": 0, "activeLast30Days": 0,
  "os": {}, "channel": {}, "version": {}, "package": {},
  "downloads": { "stable": { "tag": "v0.2.7", "downloads": 0 } }
}
```

`days` is the last 30 days; the 7- and 30-day figures sum the first-check-of-the-week/month
flags, so they are estimates (an install used across a week or month boundary can count
twice). The mix (`os`, `version`…) is the last whole day's. `downloads` is each channel's
current release only, because the pipeline keeps one release per channel.

## 🚀 Deploy (Vercel, free plan)

1. `vercel link` inside this folder.
2. Set the environment variables above on the Vercel project.
3. `vercel deploy --prod`.
4. The URL goes in the editor's `product.json` `configurationSync.store` **without** `/v1` —
   the editor appends it itself (`userDataSyncStoreService` joins `v1`). The shipped value is
   `https://www.getpicode.app/api`.
