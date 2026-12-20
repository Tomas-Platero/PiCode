# VS Code 1.147–1.148 in PiCode

What PiCode brings over from VS Code 1.147 and 1.148, and the Copilot ideas that adapt to pi's chat.
Branch: `experimental`. Each piece goes in its own commit. Tests: `node --test` in the extension and
`node --test` over the compiled code in `out/` for the editor.

## Specs

- **S1** · *"revisa actualizaciones de vscode que podamos añadir"* · *"de copilot revisa ideas para nuestro vscode y esas cosas"* · *"haz todo"* (2026-11-28). Every piece in the list the owner was shown:
- **S2 · A** — The editor declares VS Code 1.148.0.
- **S3 · B** — Marking an image before sending it: crop, arrows, boxes and text.
- **S4 · C** — The computer doesn't sleep while pi works.
- **S5 · D** — Integrated browser: open any link in it, remove the dimming, choose the user agent, and sign in to sites with the browser's username and password (HTTP Basic).
- **S6 · E** — **+** button in the tab bar to create a file, a Markdown document or a browser tab.
- **S7 · 1** — Send later: schedule a message for a time, from the send button or by asking pi.
- **S8 · 2** — Drafts: unsent messages from new sessions, saved in the sessions column.
- **S9 · 3** — Attention inbox: sessions waiting for you at the top, mark them as seen, and they come back if there's news.
- **S10 · 4** — Attach a screenshot of another window on the computer to the chat.
- **S11 · 5** — Passwords in the chat: when a pi command asks for `sudo`, `ssh` or `git`, it's asked in the chat and doesn't reach the model.
- **S12 · 6** — Replies with charts: tables, bars and numbers drawn in the chat with the theme colors.
- **S13 · 7** — Scheduled tasks: pi does something on its own every so often.

## Tasks

| Id | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S2 | inline | done | `eeb34fce` |
| T2 | S4 | inline | done | `55301478` |
| T3 | S5 | inline | done | `03803e16` |
| T4 | S6 | inline | done | `d0b13a34` |
| T5 | S3, S10 | inline | done | `cc157f2c` |
| T6 | S7, S13 | inline | done | `dbef311d` |
| T7 | S8, S9 | inline | done | `692cc6a6` |
| T8 | S11 | inline | done | `ad87817d` |
| T9 | S12 | inline | done | `e74a1519` |

## Log

- **L1** (2026-11-28) · *"haz todo"*, on the list of VS Code 1.147–1.148 and Copilot ideas.
- **L2** · T1: the stable API is identical in 1.146.0, 1.147.0 and 1.148.0 (same MD5); only the number changes (ADR-016).
- **L3** · T2: `picode.chat.keepAwake` (*When plugged in* by default, *Always*, *Never*), in *Settings › Chat and agent*. It keeps the computer from sleeping while pi replies, has queued messages or background jobs (the same the status pill shows), and releases it a minute after finishing. The screen can still turn off. Unlike VS Code, it doesn't keep going with the window closed: pi lives in the window. Rule tested in `picodeKeepAwakeData.test.ts`.
- **L4** · T3, integrated browser:
  - `workbench.browser.dimOnOverlay`: ported from VS Code (#347490); notices still dim.
  - `workbench.browser.userAgent`: ported from 919bd411d0; device emulation still wins.
  - The integrated browser as a target for `workbench.externalUriOpeners` (`"*.contoso.com": "workbench.integratedBrowser"`): only used where the setting names it.
  - HTTP Basic sign-in, written by PiCode and not ported (VS Code's goes with its dialog system, #349555): a card over the paused page asks for username and password, which go only to that site and aren't saved. Closing the page or cancelling answers "no" to the site.
- **L5** · T4: VS Code's button (#347851 and following) relies on `editorAddTabControl`, which came with its agents window and isn't in the tree. PiCode puts its own **+** in each group's bar (`picodeNewTabButton.ts`): a split button that repeats the last option and unfolds *New Text File*, *New Markdown Document*, *New Browser Tab* and *New Chat in a Tab*. It's hidden with `picode.editor.newTabButton` (*Settings › Editor › Editing*).
- **L6** · T5: the image viewer gains **Mark up** (`D`): arrow (`A`), box (`B`), pencil (`P`) and text (`T`) in six colors, with a stroke proportional to the image size; each mark is a change that *Undo* undoes. An image attached in the chat box opens in the viewer when clicked, and **Use in chat** (`Ctrl+Enter`) puts the marked version in its place. *Add Context › Screenshot of Another Window* opens a grid with previews of other apps' windows (PiCode's don't show) and attaches the chosen one at full size (`getAppWindows` / `captureAppWindow` from the native service).
- **L7** · T6, send later and automations (`picodeScheduler.ts`, rules in `picodeScheduleData.ts` with their tests):
  - A clock next to the send button opens *Send later*. There you choose when (in 10 minutes, in an hour, tomorrow at 9:00, or a date and time), whether it repeats (every hour, day or week), when it ends and where: this chat or a new one each time.
  - *Scheduled Messages and Automations* (command palette) lists what's waiting and the automations, with *Send now*, *Pause* and *Delete*.
  - pi has the `schedule_message` tool (`schedule-tool.ts`), so "check the build in 10 minutes" schedules it itself.
  - It's saved only on this computer, so another one can't send it twice. If the chat is replying, the message waits its turn. What came due while PiCode was closed goes out once on opening, and an automation doesn't recover missed runs.
  - It doesn't wake a sleeping computer.
- **L8** · T7 (`picodeAgentInbox.ts`, rules in `picodeInboxData.ts` with their tests), two sections at the top of the sessions column in the *Agent* layout. Each one is hidden if empty.
  - **Needs attention**: sessions waiting for you, most recent first. They're the ones with a question, still working or with an unread reply. The eye marks them as seen, and they come back if there's news.
  - **Drafts**: what you left written in a new chat without sending is saved when you leave that chat. Opening it creates a new chat with the text ready to send. Up to 20 are saved, without attachments.
  - VS Code adds filters by workspace and environment: they're not needed here, because the column is already per window.
- **L9** · T8, passwords for pi commands (`askpass.ts`, `askpass/`):
  - When `git`, `ssh` or `sudo -A` ask for a password, a passphrase or a yes/no, they call a helper. The helper asks the window over a local channel: a pipe with a random name and a 32-byte code compared in constant time.
  - The window asks in an editor box, hidden if it's a secret, and the answer goes only to that program: not pi, not the model, not the chat, not the log.
  - Cancelling makes the command fail instead of giving it an empty password.
  - It's turned off with `picode.chat.askForPasswords` and applies on reload.
  - Tested end to end with the real helper (correct code, wrong code and cancelling) and with `git credential fill` on Windows through the `.cmd`.
  - Risk: item 2 (credentials).
  - Limit: `sudo` only uses the helper with `-A`, as in VS Code.
- **L10** · T9, charts and numbers in replies:
  - pi writes a ` ```picode-visual ` block with JSON and the chat draws it with the theme colors (`picodeChatVisual.ts`). It can carry numbers in boxes, labels, bars, a table and collapsible sections, with good, bad, warning or neutral tone.
  - While the reply arrives, the block says "Drawing…".
  - If it can't be read, it's shown as text. The code button shows what pi wrote.
  - The chat has a small registry of blocks that draw themselves (`chatNativeCodeBlocks.ts`), so it doesn't depend on PiCode.
  - The `chat-visuals` skill teaches pi when to use it and forbids it from inventing data.
  - The reading rules are in `picodeChatVisualData.ts`, with their tests.
  - VS Code also has HTML views: they're not brought over, because tables and bars cover what the owner asked for without opening foreign HTML in the chat.
- **L11** · Closing: the nine pieces are done and each has its commit. The extension tests and the editor rule tests pass, the types are clean and the language and documentation checks pass. Still to test in a build. *What's New* and the README are written when the release ships.
