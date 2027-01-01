# resources/quick-entry/ — ⌨️ The boxes that open over any program

**Two small pages a shortcut opens over any program: one to write to PiCode and one to search in it.** They have
no Node and only talk to `picodeQuickEntryWindow.ts` and `picodeSearchWindow.ts`, in `src/vs/code/electron-main/`.

| File | What it is |
| --- | --- |
| `index.html`, `quick-entry.css`, `quick-entry.js` | The box: the text, the project and the two ways to send. |
| `search.html`, `search.css`, `search.js` | The search: what is written, the filters and the results. Shares `quick-entry.css`. |
| `preload.cjs`, `search-preload.cjs` | The only calls each page can make. |

How it works: [`docs/ALWAYS-AT-HAND.md`](../../docs/ALWAYS-AT-HAND.md).
