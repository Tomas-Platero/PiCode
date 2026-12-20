# 🗂️ Artifacts

Everything pi creates in sessions (documents, pages, images, PDF, sheets, presentations), on one page with cards, and with Pro a share link for each file. Decision: ADR-050.

## What the owner sees

- **Where:** in *Agent*, the *Artifacts* row in the sessions column; the page takes the chat's place and Esc (or opening a session) brings it back. In *Editor*, *PiCode: Show Artifacts* opens it as a tab.
- **Tabs:** *All*, *This session* (the open chat's) and *Shared*. Search by name or by session, and filters by type.
- **Out, pi's work notes (3.1.6):** what pi writes to organise itself inside the session folder, in `odd/`, `openspec/` or a hidden folder (`.atl`, `.pi`…), does not appear as a card. Outside that folder it is judged by file type, because the profile stores generated images there.
- **Card:** thumbnail (the image, the first lines of a document or page, or its emoji), name, session, when and size. Click: opens in its viewer. Menu: *Open*, *Go to session*, *Show in folder*, *Copy path*, *Share link…* / *Copy link* / *Stop sharing*.
- **One-click sharing** (3.1.1): on hover, next to the menu, a link button: *Share link* if it is not shared yet, *Copy link* if it is. While uploading, the card says *Creating link…* and it cannot be shared twice; when done, the notice says the link is ready and copied.
- **Viewers, all inside PiCode (4.0):** image → PiCode's viewer; HTML → the integrated browser; Markdown → the preview; txt → the editor; PDF, video (mp4, webm) and audio (mp3, wav, ogg) → the editor's viewers; CSV, Excel and Word → their own tab, with tables and simple formatting and the *Open in another app* link. PowerPoint is still in the machine's program.
- **What the Excel and Word view reads:** `office-preview.ts` opens the zip and its XML without new dependencies. Excel: sheets, text, numbers, dates and percentages (up to 1,000 rows and 60 columns). Word: headings, bold, italic, lists, tables and images. Up to 20 MB. The tab does not run code and all text in the file is escaped.

## How the list is built

`extensions/picode/src/artifacts.ts` reads pi's transcripts for the window (the same ones as the sessions list) and pairs each call with its response:

| Tool | Counts as an artifact |
| --- | --- |
| `write` | the `path` it wrote, if it is still on disk |
| `read`, `ls`, `grep`, `find`, `glob` | never (they only look) |
| any other (`bash`, image generators, MCP) | files with an artifact extension that its call or response names and that changed after the call |

Extensions: png, jpg, gif, webp, svg, html, md, txt, docx, pdf, csv, xlsx, pptx, mp4, webm, mp3, wav, ogg. The same file made in two sessions appears once, with the most recent one. Command: `picode.artifacts.list`. The page asks again every 5 s while it is visible and only repaints if something changed.

## Sharing

- `POST /api/v1/share` (Pro): body = the bytes, `X-File-Name` = the name. Limit 4 MB and 200 links per account.
- `GET /api/v1/share` (mine), `DELETE /api/v1/share/:id` (owner only; anything else is 404).
- Public: `GET /api/v1/share/:id` (data) and `GET /api/v1/share/:id/raw` (the bytes, with sandbox). `?download=1` downloads.
- Firestore: `shares/{id}` and `shares/{id}/chunks/{n}` (≤ 900 KB each). The rules deny everything to clients.
- Public page: `PiCode-Website`, `src/app/s/[id]/page.tsx`. Privacy policy updated.
- The public page (3.1.1): *Download* first (large on mobile), *Copy link*, *Share* on mobile and *Open original*; images full screen (Esc closes); Markdown formatted (`src/lib/markdown-blocks.ts`, which never lets HTML through); the date in the time zone of whoever opens it; and pasting the link in a chat shows the name and, if it is an image, the image.

## Pending

- Files pi creates without naming them anywhere (they do not appear).
