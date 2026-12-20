# cloud/ — ☁️ The PiCode cloud

**Everything that lives in the cloud**: the only paid part of the product. The editor is free and complete; this is the sync and backup of settings, which is what we sell.

## 🗂️ Inside

| Folder | What it does |
| --- | --- |
| [`sync-api/`](sync-api/README.md) | **The sync API**: the REST backend the editor's *Settings Sync* engine expects, with Firebase authentication and Firestore storage. Its file-by-file sheet is there too (`lib/` and `app/api/` routes). |

## 🧱 How it relates to the editor

- The editor points at the API with `configurationSync.store` (the value comes from `product.json`).
- All content is encrypted on the server (AES-256-GCM) before touching Firestore; the editor uploads and downloads plain text and does not see it.
- Sync is **Pro**: every route answers `402` if the account is not `pro`.

📖 The full strategy (what is uploaded, what is encrypted, consent) is in [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) and ADR-017 in [`docs/DECISIONS.md`](../../docs/DECISIONS.md).

**When to edit it:** when the sync contract, quotas, plans or deployment change. Deployment is Vercel (`vercel deploy --prod` inside `sync-api/`).
