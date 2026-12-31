# resources/quick-entry/ — ⌨️ The quick entry box

**The small page a shortcut opens over any program to write to PiCode.** It has no Node and only talks to
`src/vs/code/electron-main/picodeQuickEntryWindow.ts`, which gives it its words, colors and projects.

| File | What it is |
| --- | --- |
| `index.html`, `quick-entry.css`, `quick-entry.js` | The box: the text, the project and the two ways to send. |
| `preload.cjs` | The only calls the page can make. |

How it works: [`docs/ALWAYS-AT-HAND.md`](../../docs/ALWAYS-AT-HAND.md).
