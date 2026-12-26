# 🔄 Syncing the chat between the phone and the computer

> **Status (2026-12-19):** steps 1 to 5 built: the conversation can be seen and written from both
> sides. Decision: ADR-060. What Remote Mobile already did: [`MOBILE.md`](MOBILE.md) and
> [`MOBILE-RELE.md`](MOBILE-RELE.md).

The owner chose **full sync**: a conversation can be seen and followed from the phone and
from the computer, also while a PiCode chat has it open. The rule that makes it safe is **a single
owner per conversation**: the process that writes to the conversation file (`.jsonl`) is always one; the other side only reads or asks it to write.

## 🎯 The single-owner rule

| Where the conversation is | Who writes | What the other side does |
| --- | --- | --- |
| Open in a PiCode chat (the extension has it *held*) | The PiCode chat | The phone sees it mirrored and its messages go into the PiCode chat |
| Open from the phone (the bridge sent its file in `phone_files`) | The bridge's pi process | The editor sees it mirrored, follows the `.jsonl` and what's written there goes to the phone's session |
| Nobody has it open | Whoever opens it first | The other can open another copy |

pi writes the `.jsonl` by appending lines without locking the file, so the other side can read
the new content without opening it for writing. Two writers at once corrupt it: a second pi
process is never opened on a conversation that already has an owner.

## 📋 The five steps

1. **Read-only mirror in the bridge.** When `create_session` asks for a `resumeId` whose
   conversation is open in PiCode (*held*), the bridge returns a **mirror** session
   (`MirrorSession`), without a pi process, which reads the `.jsonl` and shows it live on the phone.
2. **Writing from the phone when the owner is the editor.** The mirror no longer rejects `prompt`:
   it delivers the text to the main computer (`editor_prompt` over IPC) → window → workbench
   (`vscode:picodeMobileEditorPrompt`) → extension (`picode.agent.sendToChatByTranscript`) →
   `picode.chat.sendMessage` command, which opens or finds that transcript's chat and calls
   `widget.acceptInput`, as if it had been typed there. The result comes back through
   `editor_prompt_result`; only if no chat took it does the phone receive the error notice.
3. **Phone conversation opened in the editor.** The bridge learns the `sessionFile` of each
   phone pi session (`get_state` after the first `prompt`, and in any `get_state`), and
   `phone_files` returns the files its live processes write. The editor asks for it
   (`picode.mobile.phoneFiles`) when opening and when writing in a conversation:
   - when opening it from *Sessions*, `sessions-register.ts` loads the `.jsonl`'s history and
     `phone-chat-sync.ts` follows the file (~350 ms); every new user or assistant turn is
     added to the open chat with `picode.chat.phoneUser` / `picode.chat.phoneAssistant`, with its
     reasoning and text;
   - if it's written in that chat, `agent.ts` doesn't create another pi process: it forwards the text over
     `phone_prompt` (`vscode:picodeMobilePhonePrompt`) to the phone's session and shows the
     answer when it appears in the `.jsonl`. The follow-up recognises that forwarded turn and doesn't
     duplicate it.
4. **Tests.** The bridge has tests of the forwarding mirror (accepted and rejected), of transcript
   ownership (`ownedTranscripts` / `findByTranscript`), of the protocol
   (`phone_files`, `phone_prompt`, `editor_prompt_result`) and of the server with the fake pi; the
   Android app has its `owner` tests.
5. **Android app.** Understands `owner: 'editor' | 'phone'` in `sessions`, `session_created`,
   `session_updated` and `attached` (the bridge sends it in `SessionInfo` and in `attached`), marks the
   editor's conversations in the list and now lets you write in them: its messages reach the PiCode
   chat through step 2. The model and reasoning buttons live at the end of the chat,
   above the writing box. Work in `PiCode-mobile`.

## 🔍 Mirror and forwarding details

- **When it's mirrored in the bridge:** `SessionManager.create({ resumeId })` finds the file
  in the *held* list the editor sends (`manager.setHeld(files)`). Instead of launching pi, it creates a
  `MirrorSession` (`mirrorSession.ts`) with the same surface the server uses: `info()`,
  `subscribe()`, `proc.request`/`proc.write`/`proc.stop`, `start()`, `restartIfIdle()`,
  `announceApprovalResolved()` and `onInfoChange`. Its `owner` is `'editor'`; a normal pi session's
  is `'phone'`.
- **History:** when created it reads the whole `.jsonl` and keeps its `message` records in memory
  (without emitting events for them). The app already asks for the history with
  `command { type: 'get_messages' }`; the mirror answers
  `{ type: 'response', command: 'get_messages', success: true, data: { messages: [...] } }`
  with those messages, the same shape pi returns. The name comes from `session_info` (or from the
  first question) and is updated if the editor renames the conversation.
- **Live:** every ~700 ms it checks whether the file grew, reads only what's new and, for every new
  `message` record, emits `{ type: 'message_start', message }` and
  `{ type: 'message_end', message }`. A last half-written line (no line break) is kept
  for the next round. The app already paints user, assistant, tool results
  and errors with that (`stopReason: 'error'`).
- **Writing from the phone in a mirror:** `prompt`, `steer` and `follow_up` are delivered to the
  computer. If a chat accepts it, it answers `success: true` and doesn't add a notice; if there's none
  open or it didn't take it, it answers `success: false` with `MIRROR_READ_ONLY` and adds an
  empty assistant `message_end` with `stopReason: 'error'` and that `errorMessage` (the app ignores
  failed `prompt` responses that don't carry an `id`). The other commands that change something
  (`set_model`, `compact`...) keep being rejected harmlessly.
- **Writing from the editor in a phone conversation:** the PiCode chat doesn't open its own
  pi session (there wouldn't be two writers); `forwardPromptToPhone` sends the text over
  `picode.mobile.promptPhoneSession` and waits for the `.jsonl` to show the finished turn. The
  follow-up consumes that turn for the forwarding (doesn't paint it twice) and the chat shows the
  answer with `stream.markdown`. `picode.agent.heldTranscripts` only counts chats with their own pi
  session, so phone conversations aren't marked *held*.
- **When the editor stops having a conversation open:** the mirror keeps reading in case it's
  reopened or written from somewhere else. A new `create_session` on that conversation
  no longer sees the file as *held* and opens it normally with its pi process; when it does, the old
  mirror for that file is closed so there aren't two bridge sessions on the same conversation.
  `close_session` from the phone stops the mirror without touching the file.
- **Message from the phone to the PiCode chat:** the workbench sends the text to the open chat with
  `widget.acceptInput(text, { noCommandDetection: true, storeToHistory: false })` and answers the
  bridge whether it took it. With several windows open, the bridge waits for the one that has the chat
  to say yes (or for all to say no).

## 🧩 Attachments, Plan mode, Enhance and scheduled messages (2026-12-19)

Everything travels in the `command` / `response` envelopes the app already uses (`command` with an `id`, response with the same `id`):

- **Images in a prompt:** `command { type: 'prompt' | 'steer' | 'follow_up', message, images: [{ type: 'image', data, mimeType }] }`. The bridge validates size (8 MB each, 8 at most, 10 MB in total across images and files so the WebSocket frame fits OkHttp's 16 MiB limit), types (whole PNG, JPEG, WebP or GIF only, checked by their signature) and passes them to pi as `image` blocks. The app paints those blocks in the user's bubble and when reloading the history. If the conversation is the editor's (mirror), the images are saved as files in `<data>/mobile/uploads/...` and their path is passed in the text.
- **Files:** `command { type: ..., message, attachments: [{ name, mime, data }] }` (4 at most, 10 MB each, 10 MB in total together with the images). The bridge saves them in `<data>/mobile/uploads/<id>/<name>` and adds to the message text, per file, `[File attached: NAME]` and `Path on this computer: PATH`, so pi reads them with its tools. The app removes those lines when showing them and shows a file card.
- **Issues in a prompt:** `command { type: 'prompt', message, issues: [{ source: 'github' | 'jira', key }] }` (3 at most, `prompt` only, the message may be empty). The bridge asks a PiCode window for their text (`issues_request` → `vscode:picodeMobileIssues` → `picodeMobileConnectors.ts`) and adds each one last, between `[Issue attached: KEY] TITLE` and `[End of issue KEY]`, which the phone folds into a chip. It works the same on a chat the editor owns. An issue cannot write those lines itself: they are broken inside its text (`buildAttachedIssue`).
- **Plan mode:** `command { type: 'plan_mode', on: true | false }`. In a phone conversation it writes `on`/`off` to the session file that the `plan-mode-extension.mjs` extension loaded in pi reads (`--extension`, path in `PICODE_MOBILE_PLAN_FILE`): it blocks writing and non-read-only shell tools, and injects the hidden plan mode instruction. In a conversation the editor owns, the same command reaches the window (`vscode:picodeMobileEditorPlan` → `picode.agent.setPlanModeByTranscript`) and turns on that chat's plan mode. The state travels in `SessionInfo.planMode` and in `session_updated`.
- **Enhance draft:** `command { type: 'enhance', draft }` → `data.text`. The bridge launches an ephemeral pi process without tools, extensions, MCP or folder context (`--no-session --no-tools --no-extensions --no-mcp --no-skills --no-context-files`), with the same system prompt as the editor's button, on the model the session uses, and returns the clean text (empty if nothing changes).
- **Schedule message:** `command { type: 'schedule_message', message, at }` (epoch ms), `list_scheduled` (`data.items: [{ id, message, at }]`) and `cancel_scheduled` (`id` → `data.cancelled`). `SessionManager` keeps the list per session in memory while PiCode is open, with a timer; when due it sends the prompt to the session (or to the PiCode chat if it's a mirror). If the session is answering, it queues it as `followUp`. When the session closes its scheduled ones are deleted.

## 🗺️ Where it is

| Piece | File |
| --- | --- |
| Mirror and live reading of the `.jsonl` | `src/vs/code/node/picodeMobile/mirrorSession.ts` |
| Attachments, Enhance and Plan mode extension | `src/vs/code/node/picodeMobile/attachments.ts`, `enhance.ts`, `planModeExtension.ts` |
| Single owner, transcripts and sessions | `src/vs/code/node/picodeMobile/sessionManager.ts` |
| Session with pi process (`owner: 'phone'`) | `src/vs/code/node/picodeMobile/session.ts` |
| Server, protocol (`owner`, `attached`) | `src/vs/code/node/picodeMobile/server.ts`, `protocol.ts` |
| Connectors and issues for the phone | `src/vs/code/node/picodeMobile/connectors.ts`, `src/vs/workbench/contrib/picode/electron-browser/picodeMobileConnectors.ts` |
| Bridge IPC (new calls and messages) | `src/vs/code/node/picodeMobile/childProtocol.ts`, `child.ts`, `supervisor.ts` |
| Main computer: file channels, forwarding and result | `src/vs/code/electron-main/picodeMobile/picodeMobileController.ts` |
| Workbench: IPC, `picode.chat.sendMessage` / `phoneUser` / `phoneAssistant` | `src/vs/workbench/contrib/picode/electron-browser/picodeMobileIpc.ts`, `picodeMobileSync.ts`, `src/vs/workbench/contrib/picode/browser/picodeChatRemote.ts` |
| Extension: follow the conversation and forward | `extensions/picode/src/phone-chat-sync.ts`, `agent.ts`, `sessions-register.ts` |

## ⏳ Pending

- Nothing from the five-step plan. The "working" indicator of the mirror on the phone still doesn't
  move (no `agent_start` or `agent_settled` is emitted from the mirror).
