# ⏪ Time machine

PiCode saves how the project looked before each task, so you can go back.

## What the owner sees

- **Undo these changes**, under each response card: it now includes what a command created, changed or deleted, and keeps working after closing PiCode.
- **The changes card** also lists the files a command touched.
- ***PiCode: Go Back in Time*** (palette): list of tasks; when you choose one, the project goes back to how it was before it (that one and later ones).
- It never overwrites the owner's work: a file changed afterwards stays as it is.

## What it covers and what it does not

It covers the files in the chat folder. Out: what `.gitignore` ignores, `node_modules`, `.git`, files over 2 MB and projects with more than 40,000 files (in that case the earlier *Undo* remains, only for what tools write). The last 100 tasks or 14 days are kept.

## How it works

`turn-snapshots.ts` (without `vscode`) saves each content once, compressed, in the extension storage (`time-machine/`), never in the project or its `.git`, and it does not travel with sync. `time-machine-live.ts` connects it to the editor.

Measured on 2026-12-11 in this repository (14,500 files): first copy 6.8 s and 114 MB; the following ones 0.8 s.
