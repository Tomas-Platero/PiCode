# ⚡ Performance

What's been improved, how it's measured and what's still pending. Always compared with numbers.

## 📏 How to measure

The `picode.perf.report` command (doesn't show in the command palette; it's run from developer tools
with `executeCommand`) opens a table with what this window has done: how many times, average, slowest and last.

| Row | What it measures |
| --- | --- |
| `activation` | Extension startup, until it returns control to the editor |
| `status: MCPs` | The light MCP read of the *Status* column |
| `status: lines changed` | The count of changed lines (runs git) |
| `status: full reading` | The full state read used by the settings pages |
| `sessions: listing` | The sessions list |
| `memory: reading` | A full read of the memory panel |

## ✅ Done (2026-11-05)

**Status column:**

- It no longer asks for the full state every 4 s (three git processes per folder, pi version, usage): it asks only for MCPs.
- Changed lines are recounted when files in the folder change, with a 60 s safety net, and only if there's something to show.
- With the window in the background it refreshes every 30 s instead of every 4 s, and on regaining focus it refreshes right away.
- Each read waits for the previous one of the same kind, and a slow one doesn't hold up the others.
- It only repaints if something it shows changed; so it doesn't flicker or lose *hover*.
- Memory commands don't wait for the rest of the reads.

**Memory panel:**

- A project's list isn't downloaded again on every repaint.
- In *Agent* there's *Show N more* and the expanded list follows the counters.
- Search asks for 20 rows per project, the engine's maximum, and marks `20+` when it hits that ceiling.
- A search with no results says so.
- The search state is no longer lost if the engine fails or reappears if it was deleted during a read.
- The engine version check doesn't delay the counters.
- A folder with a different name from its repository finds its memories.
- **Filters** (*Filter memories…*, in the tree and in the *Status* column): type, scope and date (7 or 30 days). They apply to the lists and to search. The engine only filters by scope and, in search, by type; the rest is filtered in the editor, so with a filter set up to 500 memories per project are read. With a filter, *Show more* is limited to what's already read.

**Rest:**

- The usage counter (`picodeUsageStatus`) no longer reads every 15 s with the window in the background; on regaining focus it reads right away.
- Search in previous conversations reads files without blocking and yields between one and the next, so the chat doesn't stall while searching.
- The sessions list describes each transcript by reading only its two ends (64 KB each) if it's long, and keeps its cache across launches in the editor storage (`sessions-listing.json`). It only rereads what changed. If an end cuts a reply, it reads the whole file, as before.

## ✅ Done (2026-11-21)

- **pi was prepared up to three times when opening the window** and each time loaded every extension of every package on the extension's single thread (20–30 s of frozen editor in the 2.4.4 log). Now: the model list is served from the saved one and isn't reread until the first chat has created its services (`refreshSubscriptionModels`, `liveChatServices`); the `/` menu is served from the last list discovered with the same key (`readSavedCommands`); only the first message prepares pi.
- **The memory engine version** was asked with a synchronous call of up to 10 s on every update check; now it's asynchronous and remembered while the binary doesn't change (`probeEngineVersionAsync`).
- Not measured in the app yet: published directly (2.4.5-experimental).

## ✅ Done (2026-12-17)

**The agent is prepared before the first message** (`agent-warmup.ts`). Before, with the model list already saved, pi wasn't loaded until you typed. Now, 2 s after opening the window, it loads pi and the profile extensions, without creating a session: it doesn't start anything, doesn't connect anything and doesn't write conversations. A message that arrives meanwhile waits for that load; one that arrives before replaces it.

Measured outside the editor (PiCode.exe as Node, copy of the profile without credentials, MCP or models), up to before calling the model:

| First message | Not prepared | Prepared |
| --- | --- | --- |
| Warm | ~5,6 s | ~1,8 s |

- **The new chat session is prepared when opened** (`prepareSession`): with its extensions already started, the first message doesn't wait for the ~1,4 s of `session_start` (measured: engram ~0,7 s, gentle-ai ~0,5 s, the rest ~0,25 s). Only one new unused chat at a time; saved conversations, tasks from other apps, chats with a pending worktree and those asking for a name aren't prepared.
- Cost: an open but unused chat shows up in the list other sessions see and engram records it as a session.
- The cost: loading pi occupies the extension's single thread, so the window may stutter on opening (about 3,5 s warm; cold it was seen up to ~47 s).
- **Measured in the local build (2026-12-17)**, from pressing Enter until the message is written to the model: 0,5–0,7 s with the session already prepared; ~1,2 s on the window's first chat; ~3,1 s sending right after opening the chat. Preparing pi when opening the window took 9,6 s (freshly compiled build) and each session 1,2–2,2 s.

## ✅ Done (2027-01-01)

**Preparing the agent no longer freezes the window** (`agent-preload.ts`). pi loads all its extensions in one go on the extension host's only thread, and the first time it also translates every TypeScript file of them: the owner's log had 26–48 s with everything waiting. Now a process apart loads them first, which leaves the translations and the files at hand, and then they are loaded here one by one, with the window free in between. A message sent meanwhile stops the process apart and is attended the way it was before. If any of it fails, pi loads as always.

The cost: the agent is ready a little later when everything was already warm, because the same work is done twice, the first time on another core.

| Longest stretch without answering | Before | Now |
| --- | --- | --- |
| First load (nothing translated yet) | 8.2 s | 1.2 s |
| Later loads | 2.4 s | 1.2 s |

Measured outside the editor with the packed agent and its packages. Inside the built PiCode, the first load went from 10 s marked as *unresponsive* to none. The second left is loading pi itself.

## 🔜 Pending

| What | Why | Effort |
| --- | --- | --- |
| Measure in the app, with `picode.perf.report`, before and after all of the above | None of this is measured in the app | Small |
| Preloading pi outside the editor process | **Tested and ruled out for now (2026-11-05):** with the files already cached, importing pi still costs ~1,2 s in the process itself, because it's running its modules, not reading them. It would only help on a cold start, which couldn't be reproduced, and it would double the CPU. Measure it again cold before trying | Large |
| Bundling the pi SDK into one file, or running it in another process | **Measured and ruled out for now (2026-11-05):** the import costs ~1,2 s spread across thousands of files, with no dependency over 33 ms; Node's compile cache makes it worse (~2,3 s). Only bundling would reduce it, and it forces installed packages to use the same copy of pi. The memory engine starts in ~0,7 s and isn't the bottleneck | Large |
| The engine filtering by type and date | Today it's filtered in the editor after reading up to 500 rows; it's a request to the engine, not the editor | Outside PiCode |
