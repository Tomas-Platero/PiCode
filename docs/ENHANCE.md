# ✨ Improve the message (Enhance)

> *"Sobre lo primero, mola, podríamos integrarlo."* — 2026-12-04, about [pi-prompt-enhancer](https://github.com/tercumantanumut/pi-prompt-enhancer)
>
> *"Esto siempre se vería, es normall?; piensa en el usuario."*

You type a quick note in the chat, press ✨ and PiCode turns it into a clear request, using what it already knows about that conversation and the project. The result stays in the box for you to review: **it is never sent on its own**. Decision: ADR-053 in [`DECISIONS.md`](DECISIONS.md).

## What the user sees

1. With an empty box there is nothing new. Once you type something, a ✨ appears next to *Send* (tooltip *Improve This Message*).
2. Pressing it (or **Ctrl+Alt+E** in the box) leaves the ✨ in place, in colour, swaying and twinkling in gold while it works (2026-12-05: it used to turn into the editor's loading circle, which looked nothing like it). Hovering over it spins it once and sheds a few sparkles. They are our own drawings (`enhance` and `enhanceWorking` in `picodeIcons.ts`): with *Playful animations* off it only pulses softly while working, and with *Reduce motion* it stays still. **Esc** or a click on it stops it and leaves the text as it was.
3. The improved version arrives and replaces the draft in the box. **Ctrl+Z** brings back the original draft.
4. If you kept typing in the meantime, your text wins: the improvement is not placed on top and a notice says so.
5. If something fails (no model, no network), a notice says what happened and the draft does not change.

**To hide it:** *Settings › Chat and agent › Show the Enhance button* (`picode.chat.enhanceButton`, on by default). The shortcut still works when the button is hidden.

## What it reads

| Source | Limit |
|---|---|
| The latest from **that** conversation (user and agent, no reasoning or tools), newest first | 12,000 characters, 2,000 per message |
| What the agent did in the chat: files read and changed, commands, errors | 24 of each |
| `AGENTS.md` and `CLAUDE.md` from the chat's folder | 8,000 characters |
| Git branch and files with unsaved changes | 40 files |
| Engram memories that match the draft, in the open projects | 8, 600 characters each; if engram does not answer in 4 s, it carries on without them |
| The files picked in the `@` list and the ones the draft names with `@path` | 4, 6,000 characters |

## Which model it uses and what it costs

- The **model chosen in that chat**; if the picker gives none, the one the running chat uses.
- **One direct request to the model** (`modelRuntime.completeSimple`) with a short system prompt of its own. It is not a pi session: a session sends pi's whole system prompt (skills, extensions and the full AGENTS.md) on every press.
  - Measured on 2026-12-04 in this repository: **≈ 9 cents** with a session versus **≈ 0.05 cents** with the direct request (2,300 input tokens, 2.3 s).
- The cost is recorded on the chat session as spending outside the conversation (`appendUsage('enhance', …)`), so it shows up in *Status* cost.
- It answers in the draft's language.

## Inside

| Piece | Where |
|---|---|
| ✨ button, stop, shortcut, replacement with undo | `src/vs/workbench/contrib/picode/browser/picodeChatEnhance.ts` |
| Setting `picode.chat.enhanceButton` and its row | `picodeConfiguration.ts`, `settings/picodePreferencesPages.ts` |
| Commands `picode.chat.enhance` / `picode.chat.enhanceCancel` | `extensions/picode/src/agent.ts` |
| What is read and how the request is written (no `vscode`, with tests) | `extensions/picode/src/prompt-enhance.ts`, `test/prompt-enhance.test.ts` |
| Changed files | `changedFiles()` in `extensions/picode/src/session-git.ts` |
| *What's New* page with demo | `picodeWhatsNewHighlights.ts` (`enhance`, 3.1.15), `picodeWhatsNewWindow.ts` |

- The editor sends `(chatKey, draft, {vendor, id} of the chosen model)` and receives the new text or `undefined`.
- The replacement uses `executeEdits` between two `pushUndoStop` calls, not `setInput`: `setInput` wipes the undo history.

## What was left out of the original package

- **Claude Code CLI:** the original rewrites with `claude -p` on the Claude account. Here, the chat's model.
- **Selene Retrieval:** folder search is done by engram with what it already remembers about the project.
- **`~/.pi`:** nothing is installed or stored there.
- **The terminal (Alt+E) and `/enhance`:** the editor chat is the surface. `/enhance` can arrive later if it is missed.

## Tested

- In the local build (2026-12-05): the ✨ animation on hover and while working, frame by frame; the improvement took about 2 s.
- In the local build (2026-12-04): the ✨ appears only with text, spins while working, Esc stops it and keeps the draft, Ctrl+Alt+E does the same and a Ctrl+Z brings the draft back.
- Not tested by hand: hiding the button from *Settings*.

## Pending

- Improving an improvement does not remember the previous one: each press starts from what is in the box.
