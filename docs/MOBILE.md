# 📱 Remote Mobile

Use PiCode from your phone: start a chat, continue one from the computer, answer approvals and read what PiCode made, without opening a terminal. The Android app is **PiCode Mobile**; this page is about the computer side. Decision: ADR-058. Full plan, measurements and threat model: [`mobile-remote-control.md`](mobile-remote-control.md).

## What the owner sees

- **Where:** *Settings › Remote Mobile*. It is off until you turn it on. The first time, a short window explains what it does.
- **Turn on:** the switch, or the commands *Turn On Remote Mobile* and *Turn Off Remote Mobile*. A phone icon in the status bar shows how many phones are connected, and turns to a warning when something needs attention. Click it to open the page.
- **In the first setup:** the *Phone* step has the same switch, the QR of the app and the pairing code, so a phone can be paired before opening the editor. It waits up to 30 s for the away-from-home tunnel before giving a code. The code is drawn in the main process and goes only to the setup page.
- **Address and away from home:** you do not choose. PiCode picks one network address by itself (a real local network address first, and this computer alone as a last resort) and opens the away-from-home tunnel by default, so the phone also works on mobile data or another Wi-Fi. Public addresses and "every network" are never used. The first time on a local network, Windows may ask to allow PiCode.
- **Folders:** tick the folders the phone may work in, from the ones open in PiCode, or add one. Drive roots, your user folder, Windows folders and PiCode's own data are refused. With no folder at all (a first run, nothing open yet) a phone can still pair, but it sees and starts nothing until PiCode opens one.
- **Pair a phone:** *Pair a Phone…* opens a window with a QR and a code to type, which works once for 2 minutes. When the away-from-home tunnel is ready the QR carries that public address and the app connects with normal TLS; while it is still getting ready, the QR falls back to the local address and shows the certificate fingerprint. Scan it in the app; there is no link to copy. The window says when the phone is in.
- **Phones:** the list shows each phone, when it was last seen and whether it is connected now. *Revoke* disconnects it at once.

## What the phone can do

- See the home screen: your projects, recent chats and what PiCode made lately.
- Start a chat in an allowed folder, or continue a conversation from the computer's Sessions list. A conversation open in a chat on the computer follows along live on the phone, and messages typed on either side appear in the same conversation (the phone marks those chats in its list; there is still one writer per conversation).
- Follow the answer live, send follow-ups, stop it, and answer approvals.
- Open files PiCode created (up to 4 MB) from the allowed folders, and share any of them with another app from the list or the viewer.
- Attach pictures and documents to a message: pictures show as pictures in the chat and reach the agent as images; files are saved under PiCode's mobile data on the computer and their path is given to the agent. The chat shows file cards for them, including after reopening the conversation.
- Turn on **Plan** while chatting: the agent explores read-only and answers with a plan instead of changing anything. Turn it off when you want the plan carried out. It also works on conversations held open by a PiCode chat.
- **Improve message** rewrites the draft into a clearer request on the chat's model; it only replaces the text in the box and never sends it.
- **Schedule message**: pick quick times or a date and time; pending messages for the chat are listed there and can be cancelled. They are sent while PiCode is open on the computer, or running next to the clock ([ALWAYS-AT-HAND.md](ALWAYS-AT-HAND.md)).
- Dictate instead of typing with the microphone button: what you say stays in the draft, never sends by itself, and uses the phone's speech recognizer.
- Filter the model picker by provider.
- Check how the computer is doing: processor load, memory, how much of it PiCode uses and how long it has been on. The phone asks with `get_performance` and gets `performance` (plain numbers, no process names or paths); a few seconds between asks is plenty, and phones asking together share one reading.
- See what PiCode is running, like the editor's Control panel: each program with a plain name (window, agent, connected tool, language server...), its processor and memory, busiest first. `get_processes` answers `processes`; only programs the editor started are listed, never a path or command line, and the phone cannot stop any of them.
- See the tasks and agents of the conversation it has open, right in the chat above the message box: the same running and finished entries as Status, with their kind, state and clock. The editor reports its open conversations (`picode.tasks.byTranscript`, the agent transcript included) while the bridge runs; a chat started from the phone is followed by the bridge's own pi process instead. The phone asks with `get_tasks { sessionId }` and gets only that session's board. Tapping a task opens its live detail: a job's output file is read on the computer, and an agent's transcript comes from what the editor reported or from gentle-pi's activity push. The phone asks with `get_task_detail { sessionId, taskId }` and receives the text in `task_detail`, never a file path. Read only: the phone cannot stop or change them.
- Read what PiCode remembers from your conversations: how many memories and in which projects, a project's latest ones, a search, and each memory's text. Read only: the phone cannot change or delete anything. It asks with `get_memory`, `list_memories` (`project`, `query`) and `get_memory_item` (`id`); the answers are `memory`, `memories` and `memory_item`. If the memory engine is off, `memory` says `stopped` and `memories` says `available: false`, so the phone can tell "off" from "empty". Questions go only to the engine on this computer.
- See PiCode's connectors and how each one stands (connected, signed out, unavailable), and open the Connectors page on the computer. The phone asks with `get_connectors` and gets `connectors`, sent again without an `id` when something changes. Installing and signing in stay on the computer.
- Attach up to three GitHub or Jira issues to a message (Pro). `list_issues { source, sessionId? }` answers `issues`: at most 50, newest first, without their text; with a `sessionId`, GitHub is narrowed to the repository of that chat's folder (`noRepository` when there is none). The `prompt` carries only `issues: [{ source, key }]`; a PiCode window reads each one again, cleans it and frames it as data written by others, and the bridge adds it after the message. If one cannot be read, nothing is sent. Without a window the answer is `noWindow`.

A chat started on the phone appears in the Sessions list with a 📱 in front, named after its first message.

## What it cannot do

- Work outside the ticked folders, or ask for a file by path.
- Change how much PiCode asks before acting (`/gentle:mode`, `/gentle:yolo`, `/gentle:customize` are refused). It follows the mode PiCode is in.
- Open a second writer on a conversation that another phone is already running as a chat of its own. Close it there, or start a new chat. (Conversations open in PiCode follow the single-writer rule automatically: the phone asks PiCode to write.)
- Use the apps installed from Connectors in a chat started on the phone. PiCode hands those apps to its own chats in memory (`extensions/picode/src/plugins.ts`), and the bridge starts the agent without them, so that chat only gets the MCP servers of the profile. Seen in the code, not tried with a phone.
- Connect without a one-time code, or after being revoked.

## Safety, in short

- Off by default; it never listens on every network at once.
- Always WSS: a direct connection checks the certificate fingerprint from the QR; an away-from-home connection uses the tunnel's public certificate (TLS ends on this computer). Every phone still needs the one-time code and its own token.
- Pairing codes live in memory and work once; tokens are stored only as hashes; nothing secret is written to a log or sent to the cloud.
- `picode://pair` links opened on the computer are ignored.

## Where the code lives

| Piece | Folder |
| --- | --- |
| Bridge (server, pairing, sessions, history, projects and files for the phone) | `src/vs/code/node/picodeMobile/` |
| Start, stop and supervise, settings, window messages | `src/vs/code/electron-main/picodeMobile/` |
| Settings page, status bar item, commands, pairing window, first-use window | `src/vs/workbench/contrib/picode/electron-browser/picodeMobile*.ts` |
| Pure helpers (state, QR encoder, pairing format) | `src/vs/workbench/contrib/picode/common/` |

Phone state (paired phones, certificate) is kept in `<user data>/mobile/`, outside PiCode's agent profile, so cloud sync never reads it.

## Tests

```powershell
node build/checks.mjs test-mobile-bridge
node build/checks.mjs test-workbench-pure
```

## Workspaces and projects

Remote Mobile does not need a hand-kept folder list. The window sends the workspace open in PiCode right now to the bridge: one folder appears as a **project**, several folders as a **workspace** (the same projects the Projects column shows). Its folders become allowed roots automatically (still refused: drive roots, the user folder, system folders and PiCode's own data), and the settings page shows it marked “In use now”; manual extra folders stay under the same list. Older recently-opened folders are not sent.

On the phone, **New session** asks for `list_workspaces` and shows that open workspace/project. Choosing it creates the session with the workspace's first folder as its working directory; “Choose a folder…” still opens the browser inside the allowed roots. The snapshot is kept in `<user data>/mobile/workspaces.json`.

The phone's **Sessions** list mirrors the workspace open in PiCode right now: both the running chats and *Earlier on your PC* history are scoped to its folders. Switching folders or projects in the editor updates the snapshot at once without restarting the bridge, and the bridge pushes the new workspace, sessions and history to every connected phone. Extra manual folders stay allowed for starting sessions and the folder browser; when no workspace is open, everything allowed is listed.

## Voice to text

The phone records a 16 kHz mono WAV (up to 60 s) and sends a `transcribe` frame; the bridge runs the model and answers `transcript { id, text, language? }`. Nothing secret lives on the phone.

- The model is chosen on the computer with `PICODE_TRANSCRIBE_PROVIDER=whisper|openai|deepgram` (or `provider` in `<user data>/mobile/transcription.json`); otherwise auto: OpenAI when `OPENAI_API_KEY` is set, then Deepgram with `DEEPGRAM_API_KEY`, else local whisper.
- Local whisper.cpp needs `whisperModel` in `mobile/transcription.json` (a `ggml-*.bin` file) and `whisperBin` (default `whisper-cli` on PATH); `ffmpeg` converts non-WAV clips. Language is auto-detected and punctuation (including `?`) comes from the model.

## Shared settings

The Remote Mobile page owns a few settings the phone only reflects, stored under `picode.mobile.*` (machine scope):

- **New phone sessions:** `defaultModel` (`provider/model`, chosen from the list of available models in the page; empty means the profile default), `defaultThinking` (`default` or off/minimal/low/medium/high/xhigh/max) and `defaultPlan` (start in plan mode). The bridge passes them to pi as `--model` / `--thinking` and writes the plan flag before a fresh session starts; resumed conversations keep their own settings.
- **Voice from the phone:** `voiceEnabled` (master switch; when off the server refuses `transcribe` and the phone hides the microphone), `voiceLanguage` (for example `es`; empty follows the phone's language) and `voiceInterim` (live interim sketches). The page also shows the read-only transcription backend status (Whisper/OpenAI/Deepgram, model and readiness); API keys stay on the computer.

The bridge delivers them as `mobile_settings` after pair/auth and pushes changes with a `shared_settings` message to the running child, so changing them never restarts the bridge or closes phone sessions.

## Not done yet

- **Full chat sync:** done on both sides — writing from the phone into a conversation open in PiCode, following a phone-owned conversation in the editor and sending it messages, and the Android app marking and writing editor-owned chats (`owner: 'editor' | 'phone'`). Steps and files are in [`MOBILE-SYNC.md`](MOBILE-SYNC.md).
- Rows for phone chats in *Status* and *Tasks*.
- macOS and Linux.
